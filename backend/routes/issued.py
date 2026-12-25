from flask import Blueprint, request, jsonify
import json
from middleware.auth import token_required, admin_required
from models.issue import Issue
from models.issued_unit import IssuedUnit
from models.stock_lot import StockLot
from models.product import Product
from models.student import Student
from models.audit_log import AuditLog
from datetime import date, datetime

issued_bp = Blueprint('issued', __name__, url_prefix='/api/issued')


# ---------- Helpers ----------

def _parse_issue_date(raw_date):
    """Validate optional YYYY-MM-DD issue_date (past or future); returns (iso_str, error_msg)."""
    if raw_date is None or str(raw_date).strip() == '':
        return date.today().isoformat(), None
    raw_str = str(raw_date).strip()
    if 'T' in raw_str:
        raw_str = raw_str.split('T', 1)[0]
    try:
        return datetime.strptime(raw_str, '%Y-%m-%d').date().isoformat(), None
    except ValueError:
        return None, 'Invalid issue_date format; expected YYYY-MM-DD'

def _call_procedure(proc_name, in_params, out_param_count):
    """Call a stored procedure and return (result_sets, out_params)."""
    db = Issue.get_db()
    conn = db.get_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        call_params = list(in_params) + [''] * out_param_count
        res = cursor.callproc(proc_name, call_params)
        conn.commit()
        # fetch result sets
        results = []
        for r in cursor.stored_results():
            results.extend(r.fetchall() or [])
        # fetch OUT params directly from callproc return value
        out_values = []
        if out_param_count and res:
            if isinstance(res, dict):
                out_values = list(res.values())[-out_param_count:]
            elif isinstance(res, (list, tuple)):
                out_values = list(res)[-out_param_count:]
        return results, out_values
    finally:
        try:
            cursor.close()
        except:
            pass
        try:
            conn.close()
        except:
            pass


def _resolve_unit_serial(identifier):
    """If identifier is an issue_id or not found by serial, look up by issue_id."""
    if not identifier:
        return identifier
    unit = IssuedUnit.find_by_serial(identifier)
    if not unit:
        units = IssuedUnit.find_by_issue_id(identifier)
        if units:
            return units[0].unit_serial
    return identifier



# ---------- Read endpoints ----------

@issued_bp.route('/', methods=['GET'])
@token_required
def get_all_issues():
    issues = Issue.find_all()
    return jsonify({'success': True, 'data': [i.to_dict() for i in issues]}), 200


@issued_bp.route('/<issue_id>', methods=['GET'])
@token_required
def get_issue(issue_id):
    obj = Issue.find_by_id(issue_id)
    if not obj:
        return jsonify({'success': False, 'message': 'Issue not found'}), 404
    return jsonify({'success': True, 'data': obj.to_dict()}), 200


@issued_bp.route('/student/<student_id>', methods=['GET'])
@token_required
def get_student_issues(student_id):
    units = IssuedUnit.find_active_by_student(student_id)
    return jsonify({'success': True, 'data': [u.to_dict() for u in units]}), 200


# ---------- Issue fresh stock ----------

def _issue_fresh_units_tx(ref_no, lot_id, student_id, quantity, user_name, issue_date, split_events=False):
    """Atomically issue `quantity` fresh units from `lot_id` with (ref_no, lot_no)-scoped serials."""
    db = Issue.get_db()
    conn = db.get_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        cursor.execute("START TRANSACTION")

        cursor.execute(
            "SELECT lot_id, ref_no, lot_no FROM stock_lots WHERE lot_id = %s",
            (lot_id,)
        )
        lot_meta = cursor.fetchone()
        if not lot_meta:
            conn.rollback()
            return None, 'Lot not found', 404

        lot_ref_no = lot_meta.get('ref_no') or ref_no
        lot_no = lot_meta.get('lot_no')
        if lot_ref_no != ref_no:
            conn.rollback()
            return None, 'Lot does not belong to selected product', 400
        if lot_no is None or str(lot_no).strip() == '':
            conn.rollback()
            return None, 'Lot has no lot_no', 400

        # Lock all lots sharing (ref_no, lot_no) in deterministic order so concurrent
        # issues across split dated lots cannot generate duplicate unit_serials.
        cursor.execute("""
            SELECT lot_id, qty_available, qty_fresh, lot_no, status
            FROM stock_lots
            WHERE ref_no = %s AND lot_no = %s
            ORDER BY lot_id ASC
            FOR UPDATE
        """, (lot_ref_no, lot_no))
        locked_lots = cursor.fetchall() or []
        lot = next((l for l in locked_lots if l['lot_id'] == lot_id), None)
        if not lot:
            conn.rollback()
            return None, 'Lot not found', 404

        if lot['status'] != 'open':
            conn.rollback()
            return None, 'Lot is not open for issuing', 400

        qty_avail = int(lot.get('qty_available') or 0)
        qty_fresh = int(lot.get('qty_fresh') or 0)
        if qty_avail < quantity:
            conn.rollback()
            msg = 'Lot has no available quantity' if quantity == 1 and qty_avail <= 0 else (
                f"Lot has only {qty_avail} available units (requested {quantity})"
            )
            return None, msg, 400
        if qty_fresh < quantity:
            conn.rollback()
            msg = 'No fresh stock in this lot. Use returned-unit issue.' if qty_fresh <= 0 else (
                f"Lot has only {qty_fresh} fresh units available (requested {quantity})"
            )
            return None, msg, 400

        cursor.execute("""
            SELECT pg.product_name, pg.category, pg.is_returnable
            FROM products p
            JOIN product_groups pg ON pg.group_id = p.group_id
            WHERE p.ref_no = %s
        """, (lot_ref_no,))
        prod = cursor.fetchone() or {}
        prod_name = prod.get('product_name') or lot_ref_no
        cat = prod.get('category') or 'other'
        is_implant = 1 if cat in ('implant', 'abutment') else 0

        cursor.execute("SELECT status, name FROM students WHERE campus_id = %s", (student_id,))
        st_row = cursor.fetchone()
        if not st_row:
            conn.rollback()
            return None, 'Student not found', 404
        if st_row['status'] != 'active':
            conn.rollback()
            return None, 'Student is not active', 400
        student_name = st_row['name']

        cursor.execute("""
            SELECT COALESCE(MAX(CAST(SUBSTRING(issue_id, 5) AS UNSIGNED)), 0) AS max_num
            FROM issue_events
            WHERE issue_id REGEXP '^ISS-[0-9]+$'
            FOR UPDATE
        """)
        next_issue_num = int((cursor.fetchone() or {}).get('max_num') or 0) + 1

        serials = IssuedUnit.allocate_unit_serials(cursor, lot_ref_no, lot_no, quantity)
        issued_records = []

        if split_events:
            for idx, unit_serial in enumerate(serials):
                issue_id = f"ISS-{next_issue_num + idx:03d}"
                cursor.execute("""
                    INSERT INTO issue_events (issue_id, student_id, student_name, issue_date, issued_by)
                    VALUES (%s, %s, %s, %s, %s)
                """, (issue_id, student_id, student_name, issue_date, user_name))
                cursor.execute("""
                    INSERT INTO issued_units (
                        unit_serial, lot_id, issue_id, ref_no, lot_no, product_name, category,
                        is_implant_abutment, status, issued_date
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'issued', %s)
                """, (unit_serial, lot_id, issue_id, lot_ref_no, lot_no, prod_name, cat, is_implant, issue_date))
                cursor.execute("""
                    INSERT INTO stock_movements (
                        unit_serial, lot_id, ref_no, movement_type, from_status, to_status,
                        quantity_change, reference_id, moved_by
                    ) VALUES (%s, %s, %s, 'issue', 'in_stock', 'issued', -1, %s, %s)
                """, (unit_serial, lot_id, lot_ref_no, issue_id, user_name))
                issued_records.append({'unitSerial': unit_serial, 'issueId': issue_id})
        else:
            issue_id = f"ISS-{next_issue_num:03d}"
            cursor.execute("""
                INSERT INTO issue_events (issue_id, student_id, student_name, issue_date, issued_by)
                VALUES (%s, %s, %s, %s, %s)
            """, (issue_id, student_id, student_name, issue_date, user_name))
            for unit_serial in serials:
                cursor.execute("""
                    INSERT INTO issued_units (
                        unit_serial, lot_id, issue_id, ref_no, lot_no, product_name, category,
                        is_implant_abutment, status, issued_date
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 'issued', %s)
                """, (unit_serial, lot_id, issue_id, lot_ref_no, lot_no, prod_name, cat, is_implant, issue_date))
                cursor.execute("""
                    INSERT INTO stock_movements (
                        unit_serial, lot_id, ref_no, movement_type, from_status, to_status,
                        quantity_change, reference_id, moved_by
                    ) VALUES (%s, %s, %s, 'issue', 'in_stock', 'issued', -1, %s, %s)
                """, (unit_serial, lot_id, lot_ref_no, issue_id, user_name))
                issued_records.append({'unitSerial': unit_serial, 'issueId': issue_id})

        cursor.execute("""
            UPDATE stock_lots
            SET qty_available    = qty_available - %s,
                qty_fresh        = GREATEST(qty_fresh - %s, 0),
                qty_issued_total = qty_issued_total + %s,
                status           = IF(qty_available <= 0, 'depleted', status),
                version          = version + 1
            WHERE lot_id = %s
        """, (quantity, quantity, quantity, lot_id))

        conn.commit()
        return {
            'issue_id': issued_records[-1]['issueId'],
            'units': issued_records,
            'student_name': student_name,
        }, None, 201
    except Exception as e:
        try:
            conn.rollback()
        except Exception:
            pass
        return None, str(e), 400
    finally:
        try:
            cursor.close()
        except Exception:
            pass
        try:
            conn.close()
        except Exception:
            pass


@issued_bp.route('/', methods=['POST'])
@token_required
def issue_unit():
    data = request.get_json() or {}
    student_id = data.get('student_id')
    ref_no = data.get('ref_no')
    lot_id = data.get('lot_id')
    try:
        quantity = int(data.get('quantity') or data.get('qty') or 1)
    except (ValueError, TypeError):
        quantity = 1

    if not student_id or not ref_no or not lot_id:
        return jsonify({'success': False, 'message': 'student_id, ref_no, lot_id required'}), 400

    if quantity < 1:
        return jsonify({'success': False, 'message': 'Quantity must be at least 1'}), 400

    user = getattr(request, 'current_user', None)
    user_name = user.name if user else 'Admin'
    issue_date, date_err = _parse_issue_date(data.get('issue_date'))
    if date_err:
        return jsonify({'success': False, 'message': date_err}), 400

    result, err_msg, status_code = _issue_fresh_units_tx(
        ref_no=ref_no,
        lot_id=lot_id,
        student_id=student_id,
        quantity=quantity,
        user_name=user_name,
        issue_date=issue_date,
        split_events=False,
    )
    if err_msg:
        return jsonify({'success': False, 'message': err_msg}), status_code

    issue_id = result['issue_id']
    student_name = result['student_name']
    detail = (
        f"Issued {result['units'][0]['unitSerial']} ({ref_no}) to {student_name}"
        if quantity == 1
        else f"Issued {quantity} units of {ref_no} to {student_name}"
    )

    AuditLog.create(
        action='ISSUE',
        entity_type='ISSUED',
        entity_id=issue_id,
        details=detail,
        user_id=user.id if user else None,
        user_name=user_name,
    )

    obj = Issue.find_by_id(issue_id)
    return jsonify({'success': True, 'data': obj.to_dict()}), 201


# ---------- Issue returned stock (reissue) ----------

@issued_bp.route('/returned-unit', methods=['POST'])
@token_required
def issue_returned_unit():
    data = request.get_json() or {}
    unit_serial = data.get('unit_serial')
    student_id = data.get('student_id')

    if not unit_serial or not student_id:
        return jsonify({'success': False, 'message': 'unit_serial and student_id required'}), 400

    unit_serial = _resolve_unit_serial(unit_serial)

    student = Student.find_by_id(student_id)
    if not student:
        return jsonify({'success': False, 'message': 'Student not found'}), 404

    user = getattr(request, 'current_user', None)
    user_name = user.name if user else 'Admin'
    issue_date, date_err = _parse_issue_date(data.get('issue_date'))
    if date_err:
        return jsonify({'success': False, 'message': date_err}), 400

    try:
        _, outs = _call_procedure(
            'sp_issue_returned_unit',
            (unit_serial, student_id, user_name, issue_date),
            1
        )
        issue_id = outs[0]
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 400

    if not issue_id:
        return jsonify({'success': False, 'message': 'Reissue failed.'}), 400

    AuditLog.create(
        action='REISSUE',
        entity_type='ISSUED',
        entity_id=issue_id,
        details=f'Reissued {unit_serial} to {student.name}',
        user_id=user.id if user else None,
        user_name=user_name,
    )

    obj = Issue.find_by_id(issue_id)
    return jsonify({'success': True, 'data': obj.to_dict()}), 201


# ---------- Return a tool ----------

@issued_bp.route('/<unit_serial>/return', methods=['POST'])
@token_required
def return_unit(unit_serial):
    data = request.get_json() or {}
    condition = data.get('condition', 'Good')
    return_date = data.get('return_date') or date.today().isoformat()

    user = getattr(request, 'current_user', None)
    user_name = user.name if user else 'Admin'

    # Check if identifier is an issue_id with active units
    issue_units = IssuedUnit.find_by_issue_id(unit_serial)
    active_issue_units = [u for u in issue_units if u.status == 'issued']
    if active_issue_units:
        qr_json = None
        for u in active_issue_units:
            try:
                _, outs = _call_procedure(
                    'sp_return_unit',
                    (u.unit_serial, return_date, condition, user_name),
                    1
                )
                if not qr_json and outs:
                    qr_json = outs[0]
                    if isinstance(qr_json, str):
                        try:
                            qr_json = json.loads(qr_json)
                        except Exception:
                            pass
            except Exception as e:
                return jsonify({'success': False, 'message': str(e)}), 400

            AuditLog.create(
                action='RETURN',
                entity_type='ISSUED',
                entity_id=u.unit_serial,
                details=f'Returned {u.unit_serial}, condition: {condition}',
                user_id=user.id if user else None,
                user_name=user_name,
            )

        return jsonify({
            'success': True,
            'data': active_issue_units[0].to_dict(),
            'qr_data': qr_json,
        }), 200

    resolved_serial = _resolve_unit_serial(unit_serial)
    try:
        _, outs = _call_procedure(
            'sp_return_unit',
            (resolved_serial, return_date, condition, user_name),
            1
        )
        qr_json = outs[0] if outs else None
        if isinstance(qr_json, str):
            try:
                qr_json = json.loads(qr_json)
            except Exception:
                pass
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 400

    AuditLog.create(
        action='RETURN',
        entity_type='ISSUED',
        entity_id=resolved_serial,
        details=f'Returned {resolved_serial}, condition: {condition}',
        user_id=user.id if user else None,
        user_name=user_name,
    )

    unit = IssuedUnit.find_by_serial(resolved_serial)
    return jsonify({
        'success': True,
        'data': unit.to_dict() if unit else {},
        'qr_data': qr_json,
    }), 200


# ---------- Return unused implant/abutment to fresh stock ----------

@issued_bp.route('/<unit_serial>/return-unused', methods=['POST'])
@token_required
def return_unused_implant_abutment(unit_serial):
    data = request.get_json() or {}
    return_date = data.get('return_date') or date.today().isoformat()
    user = getattr(request, 'current_user', None)
    user_name = user.name if user else 'Admin'

    resolved_serial = _resolve_unit_serial(unit_serial)

    db = IssuedUnit.get_db()
    conn = db.get_connection()
    cursor = conn.cursor(dictionary=True)
    try:
        cursor.execute("START TRANSACTION")

        cursor.execute("""
            SELECT unit_serial, lot_id, ref_no, lot_no, status, is_implant_abutment
            FROM issued_units
            WHERE unit_serial = %s
            FOR UPDATE
        """, (resolved_serial,))
        unit = cursor.fetchone()

        if not unit:
            conn.rollback()
            return jsonify({'success': False, 'message': 'Unit not found'}), 404

        if unit['status'] != 'issued':
            conn.rollback()
            return jsonify({'success': False, 'message': f"Unit is not currently issued (status: {unit['status']})"}), 400

        if not unit['is_implant_abutment']:
            conn.rollback()
            return jsonify({'success': False, 'message': 'Only implants/abutments can be returned via return-unused route'}), 400

        # Update issued_units
        cursor.execute("""
            UPDATE issued_units
            SET status = 'returned_good',
                returned_date = %s,
                return_condition = 'Good',
                returned_by = %s,
                version = version + 1
            WHERE unit_serial = %s
        """, (return_date, user_name, resolved_serial))

        # Update stock_lots: add to fresh stock
        cursor.execute("""
            UPDATE stock_lots
            SET qty_available = qty_available + 1,
                qty_fresh = qty_fresh + 1,
                status = IF(status = 'depleted', 'open', status),
                version = version + 1
            WHERE lot_id = %s
        """, (unit['lot_id'],))

        # Insert movement
        cursor.execute("""
            INSERT INTO stock_movements (
                unit_serial, lot_id, ref_no, movement_type, from_status, to_status,
                quantity_change, moved_by, remarks
            ) VALUES (
                %s, %s, %s, 'return', 'issued', 'returned_good',
                1, %s, 'Unused implant/abutment returned to fresh stock'
            )
        """, (resolved_serial, unit['lot_id'], unit['ref_no'], user_name))

        conn.commit()

        AuditLog.create(
            action='RETURN_UNUSED',
            entity_type='ISSUED',
            entity_id=resolved_serial,
            details=f'Returned unused implant/abutment {resolved_serial} to fresh stock',
            user_id=user.id if user else None,
            user_name=user_name,
        )

        updated_unit = IssuedUnit.find_by_serial(resolved_serial)
        return jsonify({
            'success': True,
            'message': 'Unused implant/abutment returned to fresh stock',
            'data': updated_unit.to_dict() if updated_unit else {}
        }), 200
    except Exception as e:
        conn.rollback()
        return jsonify({'success': False, 'message': str(e)}), 500
    finally:
        try:
            cursor.close()
            conn.close()
        except Exception:
            pass


# ---------- Send failed unit to vendor ----------

@issued_bp.route('/<unit_serial>/exchange', methods=['POST'])
@token_required
def exchange_unit(unit_serial):
    unit_serial = _resolve_unit_serial(unit_serial)
    data = request.get_json() or {}
    return_date = data.get('return_date') or date.today().isoformat()
    reason = data.get('reason') or 'Defective'

    unit = IssuedUnit.find_by_serial(unit_serial)
    if not unit:
        return jsonify({'success': False, 'message': 'Unit not found'}), 404

    product = Product.find_by_ref_no(unit.ref_no)
    if not product:
        return jsonify({'success': False, 'message': 'Product not found'}), 404

    user = getattr(request, 'current_user', None)
    user_name = user.name if user else 'Admin'

    try:
        _, outs = _call_procedure(
            'sp_send_to_vendor',
            (unit_serial, product.vendor_id, 'exchange', return_date, reason, user_name),
            1
        )
        return_id = outs[0]
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 400

    AuditLog.create(
        action='EXCHANGE',
        entity_type='ISSUED',
        entity_id=unit_serial,
        details=f'Sent {unit_serial} to vendor as exchange. Return {return_id}',
        user_id=user.id if user else None,
        user_name=user_name,
    )

    return jsonify({'success': True, 'returnId': return_id}), 200


# ---------- Condemn a tool ----------

@issued_bp.route('/<unit_serial>/condemn', methods=['POST'])
@token_required
@admin_required
def condemn_unit(unit_serial):
    unit_serial = _resolve_unit_serial(unit_serial)
    data = request.get_json() or {}
    reason = data.get('reason') or 'Damaged'

    user = getattr(request, 'current_user', None)
    user_name = user.name if user else 'Admin'

    try:
        _call_procedure(
            'sp_condemn_unit',
            (unit_serial, reason, user_name),
            0
        )
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 400

    AuditLog.create(
        action='CONDEMN',
        entity_type='ISSUED',
        entity_id=unit_serial,
        details=f'Condemned {unit_serial}: {reason}',
        user_id=user.id if user else None,
        user_name=user_name,
    )

    return jsonify({'success': True}), 200


# ---------- Mark implant used in patient ----------

@issued_bp.route('/<unit_serial>/used-in-patient', methods=['POST'])
@token_required
def mark_used_in_patient(unit_serial):
    unit_serial = _resolve_unit_serial(unit_serial)
    user = getattr(request, 'current_user', None)
    user_name = user.name if user else 'Admin'

    try:
        _call_procedure(
            'sp_mark_used_in_patient',
            (unit_serial, user_name),
            0
        )
    except Exception as e:
        return jsonify({'success': False, 'message': str(e)}), 400

    AuditLog.create(
        action='USED_IN_PATIENT',
        entity_type='ISSUED',
        entity_id=unit_serial,
        details=f'Marked {unit_serial} as used in patient',
        user_id=user.id if user else None,
        user_name=user_name,
    )

    return jsonify({'success': True}), 200


# ---------- Bulk Issue (Loop) ----------

@issued_bp.route('/bulk', methods=['POST'])
@token_required
def issue_bulk():
    data = request.get_json() or {}
    student_id = data.get('student_id')
    ref_no = data.get('ref_no')
    lot_id = data.get('lot_id')
    try:
        quantity = int(data.get('quantity') or 0)
    except (ValueError, TypeError):
        quantity = 0
    issue_date, date_err = _parse_issue_date(data.get('issue_date'))
    if date_err:
        return jsonify({'success': False, 'message': date_err}), 400

    if not student_id or not ref_no or not lot_id or quantity < 1:
        return jsonify({'success': False, 'message': 'student_id, ref_no, lot_id, quantity required'}), 400

    user = getattr(request, 'current_user', None)
    user_name = user.name if user else 'Admin'

    result, err_msg, status_code = _issue_fresh_units_tx(
        ref_no=ref_no,
        lot_id=lot_id,
        student_id=student_id,
        quantity=quantity,
        user_name=user_name,
        issue_date=issue_date,
        split_events=True,
    )
    if err_msg:
        return jsonify({'success': False, 'message': err_msg}), status_code

    issued = result['units']
    AuditLog.create(
        action='ISSUE_BULK',
        entity_type='ISSUED',
        entity_id=issued[-1]['issueId'] if issued else '',
        details=f"Issued {len(issued)} x {ref_no} to {result['student_name']}",
        user_id=user.id if user else None,
        user_name=user_name,
    )

    return jsonify({'success': True, 'data': {'count': len(issued), 'units': issued}}), 201
from database.db import Database


class IssuedUnit:
    def __init__(self, data):
        self.unit_serial = data.get('unit_serial')
        self.lot_id = data.get('lot_id')
        self.issue_id = data.get('issue_id')
        self.ref_no = data.get('ref_no')
        self.lot_no = data.get('lot_no')
        self.product_name = data.get('product_name')
        self.category = data.get('category')
        self.size = data.get('size')
        self.is_implant_abutment = data.get('is_implant_abutment', 0)
        self.status = data.get('status')
        self.issued_date = data.get('issued_date')
        self.returned_date = data.get('returned_date')
        self.return_condition = data.get('return_condition')
        self.returned_by = data.get('returned_by')
        self.qr_code = data.get('qr_code')
        self.qr_generated_at = data.get('qr_generated_at')
        self.qr_print_count = data.get('qr_print_count', 0)
        self.version = data.get('version', 0)
        self.student_id = data.get('student_id')
        self.student_name = data.get('student_name')
        self.created_at = data.get('created_at')
        self.updated_at = data.get('updated_at')

    @staticmethod
    def get_db():
        return Database()

    @classmethod
    def find_by_serial(cls, unit_serial):
        if not unit_serial:
            return None
        db = cls.get_db()
        rows = db.execute_query(
            """SELECT u.*, pg.size
               FROM issued_units u
               LEFT JOIN products p ON p.ref_no = u.ref_no
               LEFT JOIN product_groups pg ON pg.group_id = p.group_id
               WHERE u.unit_serial = %s""",
            (unit_serial,)
        )
        return cls(rows[0]) if rows else None

    @classmethod
    def find_by_ref_no(cls, ref_no):
        if not ref_no:
            return []
        db = cls.get_db()
        rows = db.execute_query(
            """SELECT u.*, pg.size
               FROM issued_units u
               LEFT JOIN products p ON p.ref_no = u.ref_no
               LEFT JOIN product_groups pg ON pg.group_id = p.group_id
               WHERE u.ref_no = %s
               ORDER BY u.created_at ASC""",
            (ref_no,)
        )
        return [cls(r) for r in rows]

    @classmethod
    def find_by_issue_id(cls, issue_id):
        if not issue_id:
            return []
        db = cls.get_db()
        rows = db.execute_query(
            """SELECT u.*, pg.size
               FROM issued_units u
               LEFT JOIN products p ON p.ref_no = u.ref_no
               LEFT JOIN product_groups pg ON pg.group_id = p.group_id
               WHERE u.issue_id = %s
               ORDER BY u.created_at ASC""",
            (issue_id,)
        )
        return [cls(r) for r in rows]

    @classmethod
    def find_historical_by_issue_id(cls, issue_id):
        """Reconstruct historical units for an issue whose units were detached by re-issue."""
        if not issue_id:
            return []
        db = cls.get_db()
        rows = db.execute_query(
            """SELECT m.id AS movement_id,
                      m.unit_serial,
                      COALESCE(m.lot_id, u.lot_id) AS lot_id,
                      m.reference_id AS issue_id,
                      COALESCE(m.ref_no, u.ref_no) AS ref_no,
                      COALESCE(sl.lot_no, u.lot_no) AS lot_no,
                      COALESCE(pg.product_name, u.product_name) AS product_name,
                      COALESCE(pg.category, u.category) AS category,
                      pg.size AS size,
                      COALESCE(u.is_implant_abutment, 0) AS is_implant_abutment,
                      COALESCE(e.issue_date, m.moved_at) AS issued_date,
                      e.student_id,
                      e.student_name,
                      u.qr_code,
                      u.qr_generated_at,
                      COALESCE(u.qr_print_count, 0) AS qr_print_count,
                      u.issue_id AS current_unit_issue_id,
                      u.status AS current_unit_status,
                      u.returned_date AS current_unit_returned_date,
                      u.return_condition AS current_unit_return_condition,
                      u.returned_by AS current_unit_returned_by
               FROM stock_movements m
               LEFT JOIN issued_units u ON u.unit_serial = m.unit_serial
               LEFT JOIN stock_lots sl ON sl.lot_id = COALESCE(m.lot_id, u.lot_id)
               LEFT JOIN products p ON p.ref_no = COALESCE(m.ref_no, u.ref_no)
               LEFT JOIN product_groups pg ON pg.group_id = p.group_id
               LEFT JOIN issue_events e ON e.issue_id = m.reference_id
               WHERE m.reference_id = %s
                 AND m.movement_type = 'issue'
               ORDER BY m.moved_at ASC, m.id ASC""",
            (issue_id,)
        )
        if not rows:
            return []

        units = []
        for r in rows:
            unit_data = dict(r)
            status = 'returned_good'
            return_condition = 'Good'
            returned_date = None
            returned_by = None

            if r.get('unit_serial'):
                next_moves = db.execute_query(
                    """SELECT movement_type, to_status, moved_at, moved_by
                       FROM stock_movements
                       WHERE unit_serial = %s
                         AND id > %s
                         AND movement_type IN ('return', 'condemn')
                       ORDER BY id ASC
                       LIMIT 1""",
                    (r['unit_serial'], r['movement_id'])
                )
                if next_moves:
                    nm = next_moves[0]
                    m_type = (nm.get('movement_type') or '').lower()
                    to_stat = (nm.get('to_status') or '').lower()
                    returned_date = nm.get('moved_at')
                    returned_by = nm.get('moved_by')
                    if m_type == 'condemn' or 'condemn' in to_stat:
                        status = 'condemned'
                        return_condition = 'Damaged'
                    elif 'damage' in to_stat:
                        status = 'returned_damaged'
                        return_condition = 'Damaged'
                    else:
                        status = 'returned_good'
                        return_condition = 'Good'
                elif not r.get('current_unit_issue_id') or r.get('current_unit_issue_id') == issue_id:
                    status = r.get('current_unit_status') or 'returned_good'
                    return_condition = r.get('current_unit_return_condition') or (
                        'Damaged' if 'damage' in str(status).lower() or status == 'condemned' else 'Good'
                    )
                    returned_date = r.get('current_unit_returned_date')
                    returned_by = r.get('current_unit_returned_by')

            unit_data['status'] = status
            unit_data['return_condition'] = return_condition
            unit_data['returned_date'] = returned_date
            unit_data['returned_by'] = returned_by
            units.append(cls(unit_data))

        return units

    @staticmethod
    def allocate_unit_serials(cursor, ref_no, lot_no, count=1):
        """Return `count` collision-free unit_serial strings across all lots sharing (ref_no, lot_no)."""
        serial_prefix = f"{ref_no}-L{lot_no}-"
        escaped_prefix = (
            serial_prefix.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        )
        cursor.execute(
            """SELECT unit_serial
               FROM issued_units
               WHERE (ref_no = %s AND lot_no = %s)
                  OR unit_serial LIKE %s""",
            (ref_no, lot_no, f"{escaped_prefix}%")
        )
        rows = cursor.fetchall() or []
        existing_lower = set()
        max_seq = 0
        for row in rows:
            serial = row['unit_serial'] if isinstance(row, dict) else row[0]
            if not serial:
                continue
            existing_lower.add(serial.lower())
            tail = serial.rsplit('-', 1)[-1]
            if tail.isdigit():
                max_seq = max(max_seq, int(tail))

        allocated = []
        seq = max_seq + 1
        for _ in range(count):
            candidate = f"{serial_prefix}{seq:02d}"
            while candidate.lower() in existing_lower:
                seq += 1
                candidate = f"{serial_prefix}{seq:02d}"
            existing_lower.add(candidate.lower())
            allocated.append(candidate)
            seq += 1
        return allocated

    @classmethod
    def find_active_by_student(cls, student_id):
        if not student_id:
            return []
        db = cls.get_db()
        rows = db.execute_query(
            """SELECT u.*, pg.size FROM issued_units u
               JOIN issue_events e ON e.issue_id = u.issue_id
               LEFT JOIN products p ON p.ref_no = u.ref_no
               LEFT JOIN product_groups pg ON pg.group_id = p.group_id
               WHERE e.student_id = %s
                 AND u.status IN ('issued', 'awaiting_vendor')
               ORDER BY u.issued_date DESC""",
            (student_id,)
        )
        return [cls(r) for r in rows]

    @classmethod
    def find_returned_by_ref_no(cls, ref_no):
        if not ref_no:
            return []
        db = cls.get_db()
        rows = db.execute_query(
            """SELECT u.*, e.student_id, e.student_name, e.issue_date, pg.size
               FROM issued_units u
               LEFT JOIN issue_events e ON e.issue_id = u.issue_id
               LEFT JOIN products p ON p.ref_no = u.ref_no
               LEFT JOIN product_groups pg ON pg.group_id = p.group_id
               WHERE u.ref_no = %s AND u.status = 'returned_good'
               ORDER BY u.returned_date DESC, u.created_at DESC""",
            (ref_no,)
        )
        return [cls(r) for r in rows]

    def to_dict(self):
        def fmt(v):
            if v is None:
                return None
            if hasattr(v, 'isoformat'):
                return v.isoformat()
            return str(v)

        return {
            'unitId': self.unit_serial,
            'unitSerial': self.unit_serial,
            'lotId': self.lot_id,
            'issueId': self.issue_id,
            'refNo': self.ref_no,
            'lotNo': self.lot_no,
            'productName': self.product_name,
            'category': self.category,
            'size': self.size,
            'isImplantAbutment': bool(self.is_implant_abutment),
            'status': self.status,
            'issuedDate': fmt(self.issued_date),
            'returnedDate': fmt(self.returned_date),
            'returnCondition': self.return_condition,
            'returnedBy': self.returned_by,
            'studentId': self.student_id,
            'studentName': self.student_name,
            'qrCode': self.qr_code,
            'qrPrintCount': self.qr_print_count,
            'createdAt': fmt(self.created_at),
            'updatedAt': fmt(self.updated_at),
        }
import { useState } from "react";
import { Package, ChevronDown, ChevronUp, Receipt, Plus } from "lucide-react";
import Modal from "./Modal.jsx";
import FinancialInputs from "../FinancialInputs";
import { calculateTotals } from "../../utils/calculateTotals";
import { useInventory } from "../../context/InventoryContext.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { toast } from "sonner";
import "./ItemDetailsModal.css";

function formatDisplayDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
}

function formatBillMoney(val) {
  const num = Number(val);
  if (Number.isNaN(num)) return "₹0.00";
  return `₹${num.toFixed(2)}`;
}

function UnitHistoryPreview({ unitId }) {
  const { issuedItems } = useInventory();
  const [expanded, setExpanded] = useState(false);

  const history = (issuedItems || [])
    .filter(i => i.unitId === unitId)
    .sort((a, b) => new Date(b.issueDate) - new Date(a.issueDate));

  if (history.length === 0) {
    return <span className="unit-history-empty">No history</span>;
  }

  const latest = history[0];

  return (
    <div className="unit-history-preview">
      <div className="unit-history-summary" onClick={() => setExpanded(!expanded)}>
        <span>
          Last: <strong>{latest.student}</strong> ({formatDisplayDate(latest.issueDate)})
          {latest.status === 'Returned' && ' ✅ Returned'}
          {latest.status === 'Active' && ' 🔄 Current'}
          {latest.status === 'Condemned' && ' ❌ Condemned'}
        </span>
        <button className="unit-history-toggle">
          {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
      </div>
      {expanded && (
        <div className="unit-history-list">
          {history.map((h, idx) => (
            <div key={h.issueId} className="unit-history-item">
              <span className="unit-history-cycle">#{history.length - idx}</span>
              <span className="unit-history-student">{h.student}</span>
              <span className="unit-history-date">{formatDisplayDate(h.issueDate)}</span>
              <span className={`unit-history-status status-${h.status.toLowerCase()}`}>
                {h.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function ItemDetailsModal({ item, onClose }) {
  const { stock = [], moveStockToInUse, getLotReceipts, addLotReceipt } = useInventory();
  const { user } = useAuth();
  const canWrite = user?.role !== "readonly";
  const [moveTarget, setMoveTarget] = useState(null);
  const [moveQty, setMoveQty] = useState(1);
  const [isMoving, setIsMoving] = useState(false);
  const [billTarget, setBillTarget] = useState(null);
  const [billReceipts, setBillReceipts] = useState([]);
  const [billLoading, setBillLoading] = useState(false);
  const [billError, setBillError] = useState("");
  const [showAddReceipt, setShowAddReceipt] = useState(false);
  const [savingReceipt, setSavingReceipt] = useState(false);
  const [receiptForm, setReceiptForm] = useState({
    invoiceNo: "",
    quantity: 1,
    unitPrice: 0,
    gstPercent: 5,
    discountValue: 0,
    discountType: "flat",
  });
  if (!item) return null;

  const handleOpenBill = async (unit) => {
    const lotId = unit.lotId || unit.id;
    setBillTarget(unit);
    setBillReceipts([]);
    setBillError("");
    setShowAddReceipt(false);
    setReceiptForm({
      invoiceNo: unit.invoiceNo && unit.invoiceNo !== "-" ? unit.invoiceNo : "",
      quantity: Number(unit.quantity ?? unit.qty ?? 1) || 1,
      unitPrice: 0,
      gstPercent: 5,
      discountValue: 0,
      discountType: "flat",
    });
    setBillLoading(true);
    const res = await getLotReceipts(lotId);
    setBillLoading(false);
    if (res.success) {
      setBillReceipts(res.data || []);
    } else {
      const errMsg = res.message || "Failed to load invoice / billing details";
      setBillError(errMsg);
      toast.error(errMsg);
    }
  };

  const handleSaveReceipt = async () => {
    if (!billTarget || savingReceipt) return;
    const qty = Number(receiptForm.quantity);
    if (!Number.isFinite(qty) || qty < 1) {
      toast.error("Quantity must be at least 1");
      return;
    }
    const lotId = billTarget.lotId || billTarget.id;
    const totals = calculateTotals(
      qty,
      receiptForm.unitPrice,
      receiptForm.gstPercent,
      receiptForm.discountValue,
      receiptForm.discountType
    );
    setSavingReceipt(true);
    const res = await addLotReceipt(lotId, {
      invoice_no: receiptForm.invoiceNo.trim() || null,
      quantity: qty,
      unit_price: Math.abs(Number(receiptForm.unitPrice)) || 0,
      gst_percent: receiptForm.gstPercent === "" || receiptForm.gstPercent === undefined ? 5 : Math.abs(Number(receiptForm.gstPercent)),
      discount_amount: Number(totals.discountAmount) || 0,
      total_value: Number(totals.totalValue) || 0,
    });
    setSavingReceipt(false);
    if (res.success) {
      toast.success("Price details saved");
      setShowAddReceipt(false);
      setBillLoading(true);
      const refreshed = await getLotReceipts(lotId);
      setBillLoading(false);
      if (refreshed.success) {
        setBillReceipts(refreshed.data || []);
      }
    } else {
      toast.error(res.message || "Failed to save price details");
    }
  };

  // Find all units for this product
  const productUnits = stock.filter(s => {
    const rawRef = s.refNo || s.id || "";
    const baseRef = /^[A-Z0-9]+-[0-9]+[A-Z]$/i.test(rawRef) ? rawRef.slice(0, -1) : rawRef;
    return baseRef === item.refNo || s.refNo === item.refNo;
  });
  const totalQuantity = productUnits.length > 0
    ? productUnits.reduce((sum, row) => sum + Number(row.quantity ?? row.qty ?? 0), 0)
    : Number(item.quantity ?? item.qty ?? 0);
  const freshCount = productUnits.length > 0
    ? productUnits.reduce((sum, row) => sum + Number(row.freshStock ?? 0), 0)
    : Number(item.freshStock ?? 0);
  const returnedCount = productUnits.length > 0
    ? productUnits.reduce((sum, row) => sum + Number(row.returnedStock ?? 0), 0)
    : Number(item.returnedStock ?? 0);

  const invoice =
    item.invoiceNo ||
    item.invoiceNumber ||
    item.documentNumber ||
    item.document_number ||
    item.creditNoteNo ||
    "—";

  const createdDate = item.created || item.createdAt || item.created_at;

  return (
    <Modal title="Item Details" onClose={onClose} width={780}>
      <div className="item-details">
        <div className="item-details__banner">
          <span className="item-details__icon">
            <Package size={18} strokeWidth={2.2} />
          </span>
          <div className="item-details__product">
            <strong>{item.product || item.productName || "—"}</strong>
            <span>{item.refNo || item.id || "—"}</span>
          </div>
          <div className="item-details__total">
            <span>Total quantity</span>
            <strong>{totalQuantity}</strong>
          </div>
        </div>

        <div className="item-details__grid">
          <div>
            <span>Category</span>
            <p>{item.category || "—"}</p>
          </div>
          <div>
            <span>Company</span>
            <p>{item.company || item.companyName || "—"}</p>
          </div>
          <div>
            <span>Size</span>
            <p>{item.size || "—"}</p>
          </div>
          <div>
            <span>Lot No</span>
            <p>{item.lotNo || item.lot_no || "—"}</p>
          </div>
          <div>
            <span>Invoice No</span>
            <p>{invoice}</p>
          </div>
          <div>
            <span>{item.lots && item.lots.length > 1 ? "Total Quantity" : "Quantity"}</span>
            <p>{totalQuantity ?? item.quantity ?? item.qty ?? "—"}</p>
          </div>
          <div>
            <span>Expiry Date</span>
            <p>{formatDisplayDate(item.expiry || item.expiryDate || item.expiry_date)}</p>
          </div>
          <div>
            <span>Created</span>
            <p>{formatDisplayDate(createdDate)}</p>
          </div>
        </div>

        {productUnits.length > 0 && (
          <div className="item-details__units">
            <h4>📦 Stock Lots ({productUnits.length})</h4>
            <div className="units-table">
              <table>
                <thead>
                  <tr>
                    <th>Lot ID</th>
                    <th>Status</th>
                    <th>Fresh / Returned</th>
                    <th>History</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {productUnits.map((unit) => (
                    <tr key={unit.lotId || unit.id}>
                      <td className="unit-id">
                        <div>{unit.lotNo || unit.lotId || unit.id}</div>
                        {(unit.createdAt || (unit.invoiceNo && unit.invoiceNo !== "-")) && (
                          <div style={{ fontSize: "11px", color: "var(--ink-soft)", fontWeight: 400, marginTop: "2px" }}>
                            {unit.createdAt ? `Recd ${formatDisplayDate(unit.createdAt)}` : ""}
                            {unit.createdAt && unit.invoiceNo && unit.invoiceNo !== "-" ? " · " : ""}
                            {unit.invoiceNo && unit.invoiceNo !== "-" ? `Inv ${unit.invoiceNo}` : ""}
                          </div>
                        )}
                      </td>
                      <td>
                        {(() => {
                          const lotStatus = String(unit.lotStatus || unit.status || "open").toLowerCase();
                          return (
                            <span className={`unit-status-badge ${lotStatus}`}>
                              {lotStatus}
                            </span>
                          );
                        })()}
                      </td>
                      <td>
                        <span>{Number(unit.freshStock ?? Math.max(0, Number(unit.quantity ?? unit.qty ?? 0) - Number(unit.returnedStock ?? unit.qtyReturned ?? unit.returnedCount ?? (unit.isReturned ? (unit.quantity ?? unit.qty ?? 1) : 0))))} fresh</span>
                        <span> · {Number(unit.returnedStock ?? unit.qtyReturned ?? unit.returnedCount ?? (unit.isReturned ? (unit.quantity ?? unit.qty ?? 1) : 0))} returned</span>
                      </td>
                      <td>
                        <UnitHistoryPreview unitId={unit.unitId || unit.id} />
                      </td>
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                          <button
                            type="button"
                            onClick={() => handleOpenBill(unit)}
                            title="View invoice & billing details"
                            aria-label={`View bill details for lot ${unit.lotNo || unit.lotId}`}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              padding: "5px 7px",
                              color: "var(--ink, #334155)",
                              background: "var(--surface, #ffffff)",
                              border: "1px solid var(--line, #cbd5e1)",
                              borderRadius: "6px",
                              cursor: "pointer",
                            }}
                          >
                            <Receipt size={14} strokeWidth={2} />
                          </button>
                          {Number(unit.freshStock ?? unit.qtyFresh ?? 0) > 0 && (
                            <button
                              type="button"
                              className="unit-action-btn"
                              onClick={() => {
                                setMoveTarget(unit);
                                setMoveQty(1);
                              }}
                              style={{
                                padding: "4px 8px",
                                fontSize: "11px",
                                fontWeight: 600,
                                color: "var(--accent, #0284c7)",
                                background: "rgba(2, 132, 199, 0.08)",
                                border: "1px solid rgba(2, 132, 199, 0.2)",
                                borderRadius: "6px",
                                cursor: "pointer",
                                whiteSpace: "nowrap"
                              }}
                              title="Move units from fresh to in-use"
                            >
                              Move to In-Use
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <div className="item-details__stock-counts">
          <div><span>Fresh stock</span><strong>{freshCount}</strong></div>
          <div><span>In Use stock</span><strong>{returnedCount}</strong></div>
        </div>
      </div>

      {moveTarget && (
        <Modal title="Move Fresh Stock to In-Use" onClose={() => setMoveTarget(null)} width={420}>
          <div style={{ padding: "8px 0 16px" }}>
            <p style={{ margin: "0 0 12px", fontSize: "14px", color: "var(--ink)" }}>
              Move units from <strong>Lot #{moveTarget.lotNo || moveTarget.lotId}</strong> to in-use stock.
            </p>
            <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "12px" }}>
              <label style={{ fontSize: "13px", fontWeight: 600, color: "var(--ink-soft)" }}>Quantity:</label>
              <input
                type="number"
                min="1"
                max={Number(moveTarget.freshStock ?? moveTarget.qtyFresh ?? 1)}
                value={moveQty}
                onChange={(e) => setMoveQty(Math.max(1, Math.min(Number(e.target.value), Number(moveTarget.freshStock ?? moveTarget.qtyFresh ?? 1))))}
                style={{
                  width: "80px",
                  padding: "6px 10px",
                  borderRadius: "6px",
                  border: "1px solid var(--line, #cbd5e1)",
                  fontSize: "14px",
                  fontWeight: 600
                }}
              />
              <span style={{ fontSize: "12px", color: "var(--ink-soft)" }}>
                (Max fresh: {Number(moveTarget.freshStock ?? moveTarget.qtyFresh ?? 0)})
              </span>
            </div>
          </div>
          <div className="modal__actions">
            <button className="modal__btn" onClick={() => setMoveTarget(null)} disabled={isMoving}>Cancel</button>
            <button
              className="modal__btn modal__btn--primary"
              disabled={isMoving || moveQty < 1}
              onClick={async () => {
                setIsMoving(true);
                const lotId = moveTarget.lotId || moveTarget.id;
                const res = await moveStockToInUse(lotId, moveQty);
                setIsMoving(false);
                if (res.success) {
                  toast.success(res.message || `Moved ${moveQty} unit(s) to in-use stock`);
                  setMoveTarget(null);
                } else {
                  toast.error(res.message || "Failed to move stock");
                }
              }}
            >
              {isMoving ? "Moving..." : "Confirm Move"}
            </button>
          </div>
        </Modal>
      )}

      {billTarget && (
        <Modal
          title={`Invoice & Billing Details — Lot ${billTarget.lotNo || billTarget.lotId}`}
          onClose={() => setBillTarget(null)}
          width={780}
        >
          <div style={{ padding: "4px 0 8px" }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "12px",
                padding: "12px 14px",
                background: "var(--bg, #f8fafc)",
                border: "1px solid var(--line, #e2e8f0)",
                borderRadius: "8px",
                marginBottom: "14px",
                fontSize: "13px",
              }}
            >
              <div>
                <div style={{ fontWeight: 700, color: "var(--ink, #0f172a)" }}>
                  {item.product || item.productName || "—"}
                </div>
                <div style={{ color: "var(--ink-soft, #64748b)", fontSize: "12px" }}>
                  Ref No: {item.refNo || "—"} · Lot No: {billTarget.lotNo || billTarget.lotId || "—"}
                </div>
              </div>
              {billReceipts.length > 0 && (
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: "11px", color: "var(--ink-soft, #64748b)", textTransform: "uppercase" }}>
                    Total Billed ({billReceipts.length} {billReceipts.length === 1 ? "receipt" : "receipts"})
                  </div>
                  <div style={{ fontSize: "16px", fontWeight: 700, color: "var(--ink, #0f172a)" }}>
                    {formatBillMoney(billReceipts.reduce((sum, r) => sum + Number(r.totalValue || 0), 0))}
                  </div>
                </div>
              )}
            </div>

            {billLoading ? (
              <div style={{ padding: "24px", textAlign: "center", color: "var(--ink-soft, #64748b)", fontSize: "13px" }}>
                Loading receipt details...
              </div>
            ) : billError ? (
              <div
                style={{
                  padding: "20px",
                  textAlign: "center",
                  color: "#b91c1c",
                  background: "#fef2f2",
                  borderRadius: "8px",
                  border: "1px solid #fecaca",
                  fontSize: "13px",
                }}
              >
                <p style={{ margin: "0 0 10px", fontWeight: 600 }}>{billError}</p>
                <button
                  type="button"
                  className="modal__btn"
                  onClick={() => handleOpenBill(billTarget)}
                >
                  Retry
                </button>
              </div>
            ) : showAddReceipt ? (
              <div
                style={{
                  padding: "14px",
                  background: "var(--bg, #f8fafc)",
                  border: "1px solid var(--line, #e2e8f0)",
                  borderRadius: "8px",
                }}
              >
                <div style={{ display: "grid", gridTemplateColumns: "1fr 140px", gap: "12px", marginBottom: "8px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "4px" }}>
                      Invoice No
                    </label>
                    <input
                      type="text"
                      value={receiptForm.invoiceNo}
                      onChange={(e) => setReceiptForm((prev) => ({ ...prev, invoiceNo: e.target.value }))}
                      placeholder="INV-2026-XXX"
                      style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid var(--line, #D1D5DB)" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "13px", fontWeight: 600, marginBottom: "4px" }}>
                      Quantity *
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={receiptForm.quantity}
                      onChange={(e) => setReceiptForm((prev) => ({ ...prev, quantity: e.target.value }))}
                      style={{ width: "100%", padding: "8px 10px", borderRadius: "8px", border: "1px solid var(--line, #D1D5DB)" }}
                    />
                  </div>
                </div>
                <FinancialInputs formData={receiptForm} setFormData={setReceiptForm} />
                <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", marginTop: "14px" }}>
                  <button
                    type="button"
                    className="modal__btn"
                    onClick={() => setShowAddReceipt(false)}
                    disabled={savingReceipt}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="modal__btn modal__btn--primary"
                    onClick={handleSaveReceipt}
                    disabled={savingReceipt || Number(receiptForm.quantity) < 1}
                  >
                    {savingReceipt ? "Saving..." : "Save Price Details"}
                  </button>
                </div>
              </div>
            ) : billReceipts.length === 0 ? (
              <div
                style={{
                  padding: "24px",
                  textAlign: "center",
                  color: "var(--ink-soft, #64748b)",
                  background: "var(--bg, #f8fafc)",
                  borderRadius: "8px",
                  border: "1px dashed var(--line, #cbd5e1)",
                  fontSize: "13px",
                }}
              >
                <p style={{ margin: "0 0 12px" }}>
                  No purchase receipt details recorded for this lot yet.
                </p>
                {canWrite && (
                  <button
                    type="button"
                    className="modal__btn modal__btn--primary"
                    onClick={() => setShowAddReceipt(true)}
                    style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                  >
                    <Plus size={14} strokeWidth={2.4} />
                    Add Price Details
                  </button>
                )}
              </div>
            ) : (
              <div className="units-table">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Invoice No</th>
                      <th style={{ textAlign: "center" }}>Qty</th>
                      <th style={{ textAlign: "right" }}>Unit Price</th>
                      <th style={{ textAlign: "right" }}>Subtotal</th>
                      <th style={{ textAlign: "right" }}>GST %</th>
                      <th style={{ textAlign: "right" }}>GST ₹</th>
                      <th style={{ textAlign: "right" }}>Discount</th>
                      <th style={{ textAlign: "right" }}>Total Value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {billReceipts.map((r) => {
                      const subtotal = Number(r.qtyReceived || 0) * Number(r.unitPrice || 0);
                      const discount = Number(r.discountAmount || 0);
                      const gstAmt = subtotal * (Number(r.gstPercent || 0) / 100);
                      return (
                        <tr key={r.id}>
                          <td style={{ whiteSpace: "nowrap" }}>{formatDisplayDate(r.createdAt)}</td>
                          <td style={{ whiteSpace: "nowrap", fontFamily: "monospace", fontSize: "12px" }}>
                            {r.invoiceNo || "—"}
                          </td>
                          <td style={{ textAlign: "center" }}>{r.qtyReceived}</td>
                          <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{formatBillMoney(r.unitPrice)}</td>
                          <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{formatBillMoney(subtotal)}</td>
                          <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{Number(r.gstPercent || 0).toFixed(2)}%</td>
                          <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>{formatBillMoney(gstAmt)}</td>
                          <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                            {discount > 0 ? `-${formatBillMoney(discount)}` : "—"}
                          </td>
                          <td style={{ textAlign: "right", whiteSpace: "nowrap", fontWeight: 700 }}>
                            {formatBillMoney(r.totalValue)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <div className="modal__actions">
            <button type="button" className="modal__btn" onClick={() => setBillTarget(null)}>
              Close
            </button>
          </div>
        </Modal>
      )}
    </Modal>
  );
}

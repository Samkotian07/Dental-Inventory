import { useState } from "react";
import { Plus, Minus, ArrowUpRight, ArrowDownRight, Trash2 } from "lucide-react";
import Modal from "./Modal.jsx";
import FinancialInputs from "../FinancialInputs";
import "./EditItemModal.css";

const PRESET_REASONS = [
  "Physical count correction",
  "Damaged in storage",
  "Audit reconciliation",
  "Shipment adjustment",
];

function formatLotDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
}

export default function EditItemModal({ item, onClose, onSave, onDelete, onAddLots }) {
  const lots = item?.lots && item.lots.length > 0 ? item.lots : [item];
  const [selectedLotId, setSelectedLotId] = useState(lots[0]?.lotId || lots[0]?.id || "");
  const selectedLot = lots.find((l) => (l.lotId || l.id) === selectedLotId) || lots[0] || item;
  const currentQty = Number(selectedLot?.qty || selectedLot?.quantity || 0);
  const [qty, setQty] = useState(currentQty);
  const [reason, setReason] = useState("");
  const [newLots, setNewLots] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  if (!item) return null;

  const numQty = Number(qty);
  const unchanged = numQty === currentQty;
  const hasLots = newLots.length > 0;
  const hasValidLots = newLots.length > 0 && newLots.every((lot) =>
    lot.lotNo.trim() && Number.isFinite(Number(lot.quantity)) && Number(lot.quantity) >= 1
  );
  const canAdjust = numQty >= 0 && Number.isFinite(numQty) && reason.trim().length > 0 && !unchanged;
  const canSave = !submitting && (!hasLots || hasValidLots) && (canAdjust || hasValidLots);
  const delta = numQty - currentQty;

  const handleSelectLot = (lotId) => {
    setSelectedLotId(lotId);
    const chosen = lots.find((l) => (l.lotId || l.id) === lotId);
    if (chosen) {
      setQty(Number(chosen.qty || chosen.quantity || 0));
    }
  };

  const handleStep = (step) => {
    setQty((prev) => Math.max(0, (Number(prev) || 0) + step));
  };

  const addLotRow = () => {
    setNewLots((lots) => [...lots, {
      lotNo: "",
      quantity: "",
      invoiceNo: "",
      creditNoteNo: "",
      expiryDate: "",
      stockType: "fresh",
      unitPrice: 0,
      gstPercent: 5,
      discountValue: 0,
      discountType: "flat",
    }]);
  };

  const updateLot = (index, key, value) => {
    setNewLots((lots) => lots.map((lot, i) => i === index ? { ...lot, [key]: value } : lot));
  };

  const handleSave = async () => {
    if (!canSave) return;
    setSubmitting(true);
    let success = true;
    if (canAdjust) success = await onSave(selectedLot, { qty: numQty, reason: reason.trim() });
    if (success && hasValidLots) success = await onAddLots?.(item, newLots);
    setSubmitting(false);
    if (success) onClose();
  };

  return (
    <Modal title="Edit Inventory Item" onClose={onClose} width={780}>
      <div className="edit-stock">
        {lots.length > 1 && (
          <div className="edit-stock__lot-selector-group">
            <label className="edit-stock__section-label">Select Lot to Adjust Quantity</label>
            <select
              className="edit-stock__lot-select"
              value={selectedLotId}
              onChange={(e) => handleSelectLot(e.target.value)}
            >
              {lots.map((lot) => {
                const recd = lot.createdAt ? ` · Recd ${formatLotDate(lot.createdAt)}` : "";
                const inv = lot.invoiceNo && lot.invoiceNo !== "-" ? ` · Inv ${lot.invoiceNo}` : "";
                return (
                  <option key={lot.lotId || lot.id} value={lot.lotId || lot.id}>
                    Lot: {lot.lotNo || "Standard"}{recd}{inv} — ({Number(lot.quantity ?? lot.qty ?? 0)} units available)
                  </option>
                );
              })}
            </select>
          </div>
        )}
        <div className="edit-stock__lot-summary">
          <span>Lot Number</span>
          <strong>{selectedLot?.lotNo || item.lotNo || "Standard"}</strong>
          <span className="edit-stock__lot-total">
            Current lot: {currentQty} units
            {lots.length > 1 && ` · Product total: ${item.quantity ?? item.qty ?? 0} units`}
          </span>
        </div>
        {/* Quantity Stepper & Delta Card */}
        <div className="edit-stock__qty-card">
          <div className="edit-stock__qty-header">
            <label className="edit-stock__section-label">
              New Quantity *
            </label>
            {unchanged ? (
              <span className="edit-stock__delta-badge edit-stock__delta-badge--none">
                No Change
              </span>
            ) : delta > 0 ? (
              <span className="edit-stock__delta-badge edit-stock__delta-badge--inc">
                <ArrowUpRight size={12} strokeWidth={2.5} />
                +{delta} ({currentQty} → {numQty})
              </span>
            ) : (
              <span className="edit-stock__delta-badge edit-stock__delta-badge--dec">
                <ArrowDownRight size={12} strokeWidth={2.5} />
                {delta} ({currentQty} → {numQty})
              </span>
            )}
          </div>

          <div className="edit-stock__stepper-row">
            <div className="edit-stock__stepper">
              <button
                type="button"
                className="edit-stock__stepper-btn"
                onClick={() => handleStep(-1)}
                disabled={numQty <= 0}
                aria-label="Decrease quantity"
              >
                <Minus size={15} strokeWidth={2.5} />
              </button>
              <input
                type="number"
                min="0"
                className="edit-stock__stepper-input"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
              <button
                type="button"
                className="edit-stock__stepper-btn"
                onClick={() => handleStep(1)}
                aria-label="Increase quantity"
              >
                <Plus size={15} strokeWidth={2.5} />
              </button>
            </div>
            <span className="edit-stock__current-note">
              Currently available in stock: <strong>{currentQty}</strong>
            </span>
          </div>

          {unchanged && (
            <span className="modal__field-hint">
              Change the quantity to enable save
            </span>
          )}
        </div>

        {/* Reason Card */}
        <div className="edit-stock__reason-card">
          <label className="edit-stock__section-label">
            Reason for Adjustment *
          </label>
          <div className="edit-stock__chips">
            {PRESET_REASONS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`edit-stock__chip ${reason === preset ? "edit-stock__chip--active" : ""}`}
                onClick={() => setReason(preset)}
              >
                {preset}
              </button>
            ))}
          </div>

          <textarea
            className="edit-stock__textarea"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Physical count correction or reason for stock adjustment..."
            rows={3}
          />

          {!reason.trim() && (
            <span className="modal__field-hint">
              Reason is required
            </span>
          )}
        </div>

        {newLots.length > 0 && (
          <div className="edit-stock__new-lots">
            <div className="edit-stock__new-lots-header">
              <label className="edit-stock__section-label">New Items</label>
              <span>{newLots.length} lot{newLots.length === 1 ? "" : "s"}</span>
            </div>
            <div className="edit-stock__new-lots-scroll">
              {newLots.map((lot, index) => (
                <div className="edit-stock__lot-card" key={index}>
                  <div className="edit-stock__lot-fields">
                    <select
                      value={lot.stockType || "fresh"}
                      onChange={(e) => updateLot(index, "stockType", e.target.value)}
                      style={{
                        border: (lot.stockType || "fresh") === "returned" ? "1.5px solid #D97706" : "1.5px solid #2563EB",
                        background: (lot.stockType || "fresh") === "returned" ? "#FEF3C7" : "#EFF6FF",
                        color: (lot.stockType || "fresh") === "returned" ? "#92400E" : "#1E40AF",
                      }}
                    >
                      <option value="fresh">📦 Fresh</option>
                      <option value="returned">🔄 In Use</option>
                    </select>
                    <input value={lot.lotNo} onChange={(e) => updateLot(index, "lotNo", e.target.value)} placeholder="Lot no *" />
                    <input type="text" min="1" value={lot.quantity} onChange={(e) => updateLot(index, "quantity", e.target.value)} placeholder="Quantity *" />
                    <input value={lot.invoiceNo} onChange={(e) => updateLot(index, "invoiceNo", e.target.value)} placeholder="Invoice no" />
                    <input value={lot.creditNoteNo} onChange={(e) => updateLot(index, "creditNoteNo", e.target.value)} placeholder="Credit no" />
                    <input type="date" value={lot.expiryDate} onChange={(e) => updateLot(index, "expiryDate", e.target.value)} />
                    <button type="button" onClick={() => setNewLots((lots) => lots.filter((_, i) => i !== index))} aria-label="Remove item">×</button>
                  </div>
                  {(lot.stockType || "fresh") === "fresh" && (
                    <FinancialInputs
                      formData={lot}
                      setFormData={(updatedLot) =>
                        setNewLots((lots) => lots.map((l, i) => (i === index ? updatedLot : l)))
                      }
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="modal__actions">
          {onDelete && (
            <button
              type="button"
              className="modal__btn modal__btn--danger edit-stock__delete-btn"
              onClick={onDelete}
            >
              <Trash2 size={15} strokeWidth={2.2} />
              Move to Failed
            </button>
          )}
          {onAddLots && (
            <button
              type="button"
              className="modal__btn edit-stock__add-btn"
              onClick={addLotRow}
            >
              <Plus size={15} strokeWidth={2.2} />
              Add Item
            </button>
          )}
          <button type="button" className="modal__btn" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="modal__btn modal__btn--primary"
            onClick={handleSave}
            disabled={!canSave}
          >
            {submitting ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

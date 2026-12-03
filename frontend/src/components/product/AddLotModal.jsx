import { useState } from "react";
import Modal from "../common/Modal";
import { Package, RotateCcw } from "lucide-react";
import Input from "../common/Input";
import Button from "../common/Button";
import FinancialInputs from "../FinancialInputs";
import { calculateTotals } from "../../utils/calculateTotals";
import { toast } from "sonner";
import { useInventory } from "../../context/InventoryContext.jsx";

export default function AddLotModal({ product, onClose, onSaved }) {
  const { receiveStock, receiveReturnedStock } = useInventory();
  const [submitting, setSubmitting] = useState(false);
  const [stockType, setStockType] = useState("fresh"); // "fresh" | "returned"
  const [form, setForm] = useState({
    lotNo: "",
    quantity: "",
    invoiceNo: "",
    creditNoteNo: "",
    expiryDate: "",
    unitPrice: 0,
    gstPercent: 5,
    discountValue: 0,
    discountType: "flat",
  });

  const update = (k, v) => setForm((prev) => ({ ...prev, [k]: v }));

  const canSubmit =
    form.lotNo.trim() && Number(form.quantity) >= 1 && !submitting;

  const handleSave = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
      const totals = calculateTotals(
      form.quantity,
      form.unitPrice,
      form.gstPercent,
      form.discountValue,
      form.discountType
    );
    const fn = stockType === "returned" ? receiveReturnedStock : receiveStock;
    const result = await fn({
      ref_no: product.refNo,
      lot_no: form.lotNo.trim(),
      quantity: Number(form.quantity),
      invoice_no: form.invoiceNo.trim() || null,
      credit_note_no: form.creditNoteNo.trim() || null,
      expiry_date: form.expiryDate || null,
      unit_price: Number(form.unitPrice) || 0,
      gst_percent: form.gstPercent === "" || form.gstPercent === undefined ? 5 : Number(form.gstPercent),
      discount_amount: Number(totals.discountAmount) || 0,
      total_value: Number(totals.totalValue) || 0,
      product_name: product.productName,
      category: product.category,
      size: product.size,
      company_name: product.companyName,
    });
    setSubmitting(false);
    if (result.success) {
      toast.success(`Added ${form.quantity} unit(s) to ${product.refNo}`);
      onSaved?.();
      onClose?.();
    } else {
      toast.error(result.message || "Failed to add stock");
    }
  };

  return (
    <Modal isOpen={true} onClose={onClose} title={`Add Stock — ${product.refNo}`} width={520}>
      <div style={{ marginBottom: 12, color: "#64748B", fontSize: 13 }}>
        {product.productName}
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          marginBottom: 14,
        }}
      >
        <label
          style={{
            margin: 0,
            fontWeight: 600,
            fontSize: 12.5,
            color: "var(--ink-soft, #64748b)",
            whiteSpace: "nowrap",
            flexShrink: 0,
          }}
        >
          Stock Type
        </label>
        <div className="stock-type-selector" style={{ flex: 1, maxWidth: "none" }}>
          <button
            type="button"
            onClick={() => setStockType("fresh")}
            className={`stock-type-option stock-type-option--fresh ${stockType === "fresh" ? "active" : ""}`}
          >
            <Package size={16} strokeWidth={2.2} />
            <span>Fresh Stock</span>
          </button>
          <button
            type="button"
            onClick={() => setStockType("returned")}
            className={`stock-type-option stock-type-option--returned ${stockType === "returned" ? "active" : ""}`}
          >
            <RotateCcw size={16} strokeWidth={2.2} />
            <span>In Use</span>
          </button>
        </div>
      </div>

      <div className="modal__field">
        <label>Lot No *</label>
        <Input value={form.lotNo} onChange={(e) => update("lotNo", e.target.value)} placeholder="e.g. 12265916" />
      </div>

      <div className="modal__field">
        <label>Quantity *</label>
        <Input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={form.quantity}
          onChange={(e) => {
            if (/^\d*$/.test(e.target.value)) {
              update("quantity", e.target.value);
            }
          }}
        />
      </div>

      <div className="modal__field">
        <label>Invoice No</label>
        <Input value={form.invoiceNo} onChange={(e) => update("invoiceNo", e.target.value)} placeholder="INV-2026-XXX" />
      </div>

      <div className="modal__field">
        <label>Credit Note No</label>
        <Input value={form.creditNoteNo} onChange={(e) => update("creditNoteNo", e.target.value)} />
      </div>

      <div className="modal__field">
        <label>Expiry Date</label>
        <Input type="date" value={form.expiryDate} onChange={(e) => update("expiryDate", e.target.value)} />
      </div>

      {stockType === "fresh" && (
        <div className="modal__field">
          <FinancialInputs
            formData={form}
            setFormData={setForm}
          />
        </div>
      )}

      <div className="modal__actions">
        <Button variant="secondary" onClick={onClose} disabled={submitting}>Cancel</Button>
        <Button onClick={handleSave} disabled={!canSubmit}>
          {submitting ? "Adding..." : "Add Stock"}
        </Button>
      </div>
    </Modal>
  );
}

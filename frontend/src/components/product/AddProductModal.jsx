import { useState } from "react";
import Modal from "../common/Modal";
import Input from "../common/Input";
import Button from "../common/Button";
import FinancialInputs from "../FinancialInputs";
import { calculateTotals } from "../../utils/calculateTotals";
import { toast } from "sonner";
import { useInventory } from "../../context/InventoryContext.jsx";
import "./AddProductModal.css";
import { CATEGORIES as RAW_CATEGORIES } from "../utils/constants.js";


export default function AddProductModal({ onClose, onSaved }) {
  const { createProduct } = useInventory();
  const [submitting, setSubmitting] = useState(false);

  const [form, setForm] = useState({
    refNo: "",
    groupCode: "",
    productName: "",
    category: "implant",
    companyName: "",
    size: "",
    description: "",
    freshLocation: "",
    returnedLocation: "",
    lowStockThreshold: 10,
    lotNo: "",
    quantity: "",
    invoiceNo: "",
    creditNoteNo: "",
    expiryDate: "",
    unitPrice: 0,
    gstPercent: 5,
    discountValue: 0,
    discountType: "flat",
    isActive: true,
  });

  const update = (k, v) => setForm((prev) => ({ ...prev, [k]: v }));

  const handleCategoryChange = (cat) => {
    setForm((prev) => ({
      ...prev,
      category: cat,
    }));
  };

  const canSubmit =
    form.refNo.trim() &&
    form.productName.trim() &&
    form.category &&
    form.companyName.trim() &&
    !submitting;

  const handleSave = async () => {
    if (!canSubmit) return;
    const hasAnyLotValue = [form.lotNo, form.quantity, form.invoiceNo, form.creditNoteNo, form.expiryDate]
      .some((value) => String(value).trim() !== "");
    if (hasAnyLotValue && (!form.lotNo.trim() || Number(form.quantity) < 1)) {
      toast.error("Lot number and quantity are required when adding stock details");
      return;
    }
    setSubmitting(true);
    const totals = calculateTotals(
      form.quantity,
      form.unitPrice,
      form.gstPercent,
      form.discountValue,
      form.discountType
    );
    const payload = {
      ref_no: form.refNo.trim(),
      group_code: form.groupCode.trim() || undefined,
      product_name: form.productName.trim(),
      category: form.category,
      company_name: form.companyName.trim(),
      size: form.size.trim(),
      description: form.description.trim(),
      fresh_location: form.freshLocation.trim(),
      returned_location: form.returnedLocation.trim(),
      low_stock_threshold: Number(form.lowStockThreshold) || 10,
      is_active: form.isActive,
    };
    if (hasAnyLotValue) {
      payload.lot_no = form.lotNo.trim();
      payload.quantity = Number(form.quantity);
      payload.invoice_no = form.invoiceNo.trim() || null;
      payload.credit_note_no = form.creditNoteNo.trim() || null;
      payload.expiry_date = form.expiryDate || null;
      payload.unit_price = Number(form.unitPrice) || 0;
      payload.gst_percent = form.gstPercent === "" || form.gstPercent === undefined ? 5 : Number(form.gstPercent);
      payload.discount_amount = Number(totals.discountAmount) || 0;
      payload.total_value = Number(totals.totalValue) || 0;
    }
    const result = await createProduct(payload);
    setSubmitting(false);

    if (result.success) {
      toast.success(`Product ${form.refNo} created`);
      onSaved?.();
      onClose?.();
    } else {
      toast.error(result.message || "Failed to create product");
    }
  };

  return (
    <Modal isOpen={true} onClose={onClose} title="Add New Product" size="xl">
      <div className="add-product-form">
        <div className="modal__field">
          <label>Invoice No</label>
          <Input value={form.invoiceNo} onChange={(e) => update("invoiceNo", e.target.value)} placeholder="e.g. INV-2026-001" />
        </div>

        <div className="modal__field">
          <label>Credit Note No</label>
          <Input value={form.creditNoteNo} onChange={(e) => update("creditNoteNo", e.target.value)} placeholder="Optional credit note" />
        </div>

        <div className="modal__field">
          <label style={{ display: "block", marginBottom: 4, fontSize: 13, fontWeight: 600 }}>Ref No *</label>
          <Input
            value={form.refNo}
            onChange={(e) => update("refNo", e.target.value)}
            placeholder="e.g. 36704"
          />
        </div>

        <div className="modal__field">
          <label style={{ display: "block", marginBottom: 4, fontSize: 13, fontWeight: 600 }}>Group Code</label>
          <Input
            value={form.groupCode}
            onChange={(e) => update("groupCode", e.target.value)}
            placeholder="Auto-generated if blank (e.g. IMP-36704)"
          />
        </div>

        <div className="modal__field modal__field--product">
          <label style={{ display: "block", marginBottom: 4, fontSize: 13, fontWeight: 600 }}>Product Name *</label>
          <Input
            value={form.productName}
            onChange={(e) => update("productName", e.target.value)}
            placeholder="e.g. RP Implants CC RP 4.3 x 8mm"
          />
        </div>

        <div className="modal__field">
          <label style={{ display: "block", marginBottom: 4, fontSize: 13, fontWeight: 600 }}>Category *</label>
          <select
            value={form.category}
            onChange={(e) => handleCategoryChange(e.target.value)}
            style={{
              width: "100%",
              padding: "10px 12px",
              borderRadius: "8px",
              border: "1px solid var(--line)",
              background: "var(--surface)",
              color: "var(--ink)",
              fontSize: "13.5px",
              textTransform: "capitalize",
            }}
          >
            {RAW_CATEGORIES.filter(c => c !== "All Categories").map((c) => (
              <option key={c} value={c.toLowerCase()}>{c}</option>
            ))}
          </select>
        </div>

        <div className="modal__field">
          <label style={{ display: "block", marginBottom: 4, fontSize: 13, fontWeight: 600 }}>Company / Vendor *</label>
          <Input
            value={form.companyName}
            onChange={(e) => update("companyName", e.target.value)}
            placeholder="e.g. Nobel Replace"
          />
        </div>

        <div className="modal__field">
          <label style={{ display: "block", marginBottom: 4, fontSize: 13, fontWeight: 600 }}>Size</label>
          <Input
            value={form.size}
            onChange={(e) => update("size", e.target.value)}
            placeholder="e.g. 4.3 x 8mm"
          />
        </div>

        <div className="modal__field">
          <label style={{ display: "block", marginBottom: 4, fontSize: 13, fontWeight: 600 }}>Low Stock Threshold</label>
          <Input
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            value={form.lowStockThreshold}
            onChange={(e) => {
              if (/^\d*$/.test(e.target.value)) {
                update("lowStockThreshold", e.target.value);
              }
            }}
          />
        </div>

        <div className="modal__field">
          <label>Lot No</label>
          <Input value={form.lotNo} onChange={(e) => update("lotNo", e.target.value)} placeholder="e.g. 194032" />
        </div>

        <div className="modal__field">
          <label>Quantity</label>
          <Input type="number" min="1" value={form.quantity} onChange={(e) => update("quantity", e.target.value)} placeholder="Opening quantity" />
        </div>

        <div className="modal__field">
          <label>Expiry Date</label>
          <Input type="date" value={form.expiryDate} onChange={(e) => update("expiryDate", e.target.value)} />
        </div>

        <div className="modal__field">
          <label style={{ display: "block", marginBottom: 4, fontSize: 13, fontWeight: 600 }}>Fresh Location</label>
          <Input
            value={form.freshLocation}
            onChange={(e) => update("freshLocation", e.target.value)}
            placeholder="e.g. Shelf-A1"
          />
        </div>

        <div className="modal__field">
          <label style={{ display: "block", marginBottom: 4, fontSize: 13, fontWeight: 600 }}>Returned Location</label>
          <Input
            value={form.returnedLocation}
            onChange={(e) => update("returnedLocation", e.target.value)}
            placeholder="e.g. Shelf-B2"
          />
        </div>

        <div className="modal__field modal__field--wide">
          <label style={{ display: "block", marginBottom: 4, fontSize: 13, fontWeight: 600 }}>Description</label>
          <Input
            value={form.description}
            onChange={(e) => update("description", e.target.value)}
            placeholder="Optional product notes or description"
          />
        </div>

        <div className="modal__field modal__field--wide">
          <FinancialInputs
            formData={form}
            setFormData={setForm}
          />
        </div>

        <div className="modal__field modal__field--toggle">
          <input
            type="checkbox"
            id="addActive"
            checked={form.isActive}
            onChange={(e) => update("isActive", e.target.checked)}
          />
          <label htmlFor="addActive">Is Active</label>
        </div>
      </div>

      <div className="modal__actions" style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 20 }}>
        <Button variant="secondary" onClick={onClose} disabled={submitting}>
          Cancel
        </Button>
        <Button onClick={handleSave} disabled={!canSubmit}>
          {submitting ? "Saving..." : "Create Product"}
        </Button>
      </div>
    </Modal>
  );
}

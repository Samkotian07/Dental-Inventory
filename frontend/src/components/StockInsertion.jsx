import { useState, useRef, useEffect } from "react";
import { PlusCircle, Upload, Check, Download, FileText, FileCheck, MapPin, ChevronDown, XCircle, Package, RotateCcw } from "lucide-react";
import * as XLSX from "xlsx";
import { useInventory } from "../context/InventoryContext.jsx";
import Button from "./common/Button";
import Input from "./common/Input";
import Badge from "./common/Badge";
import Modal from "./common/Modal";
import DashboardHeader from "./dashboard/DashboardHeader.jsx";
import FinancialInputs from "./FinancialInputs";
import { calculateTotals } from "../utils/calculateTotals";
import { CATEGORIES } from "./utils/constants";
import { toast } from "sonner";
import { useMenuClick } from "./Layout.jsx";
import "./StockInsertion.css";

// ---------- Credit Note Dropdown ----------
function BeautifiedCreditNoteDropdown({ value, onChange, onSelect, availableReturns }) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filtered = availableReturns.filter((r) => {
    if (!value) return true;
    const q = value.toLowerCase();
    return (
      (r.creditNote || "").toLowerCase().includes(q) ||
      (r.productName || r.product || "").toLowerCase().includes(q) ||
      (r.oldBatchNo || r.batchNo || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="si-cn-dropdown-wrapper" ref={containerRef} style={{ position: "relative" }}>
      <div className="si-cn-input-box" style={{ display: "flex", alignItems: "center", position: "relative" }}>
        <input
          type="text"
          className="si-new-input"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          placeholder="Select or enter Credit Note number..."
          style={{ paddingRight: "36px" }}
        />
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          tabIndex={-1}
          style={{
            position: "absolute",
            right: "8px",
            background: "none",
            border: "none",
            cursor: "pointer",
            color: "#6B7280",
            padding: "4px",
            display: "flex",
            alignItems: "center"
          }}
        >
          <ChevronDown size={16} style={{ transform: isOpen ? "rotate(180deg)" : "none", transition: "transform 0.2s" }} />
        </button>
      </div>

      {isOpen && (
        <div
          className="si-cn-menu"
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            right: 0,
            zIndex: 100,
            background: "#FFFFFF",
            border: "1px solid #E5E7EB",
            borderRadius: "10px",
            boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.05)",
            maxHeight: "260px",
            overflowY: "auto",
            padding: "6px"
          }}
        >
          <div style={{ padding: "6px 10px", fontSize: "11px", fontWeight: "700", color: "#6B7280", textTransform: "uppercase", letterSpacing: "0.5px", borderBottom: "1px solid #F3F4F6", marginBottom: "4px" }}>
            Available Credit Notes ({availableReturns.length})
          </div>

          {filtered.length === 0 ? (
            <div style={{ padding: "12px", textAlign: "center", color: "#9CA3AF", fontSize: "13px" }}>
              No matching credit notes. Type to enter a custom credit note number.
            </div>
          ) : (
            filtered.map((item) => {
              const isSelected = value === item.creditNote;
              const prodName = item.productName || item.product || "Product";
              const batch = item.oldBatchNo || item.batchNo;
              return (
                <div
                  key={item.returnId || item.id || item.creditNote}
                  onClick={() => {
                    onSelect(item.creditNote);
                    setIsOpen(false);
                  }}
                  className={`si-cn-item ${isSelected ? "si-cn-item--selected" : ""}`}
                  style={{
                    padding: "10px 12px",
                    borderRadius: "6px",
                    cursor: "pointer",
                    marginBottom: "4px",
                    transition: "background 0.15s ease",
                    background: isSelected ? "#EFF6FF" : "#FFFFFF",
                    border: isSelected ? "1px solid #BFDBFE" : "1px solid transparent",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between"
                  }}
                  onMouseEnter={(e) => { if (!isSelected) e.currentTarget.style.background = "#F9FAFB"; }}
                  onMouseLeave={(e) => { if (!isSelected) e.currentTarget.style.background = "#FFFFFF"; }}
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: "3px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span style={{ fontFamily: "monospace", fontWeight: "700", fontSize: "13px", color: "#2563EB", background: "#DBEAFE", padding: "2px 8px", borderRadius: "4px" }}>
                        {item.creditNote}
                      </span>
                      <span style={{ fontWeight: "600", fontSize: "13px", color: "#1F2937" }}>
                        {prodName}
                      </span>
                    </div>
                    <div style={{ fontSize: "12px", color: "#6B7280", display: "flex", gap: "10px" }}>
                      {batch && <span>Batch: <strong>{batch}</strong></span>}
                      {item.quantity && <span>Qty: <strong>{item.quantity}</strong></span>}
                      {item.reason && <span>Reason: {item.reason}</span>}
                    </div>
                  </div>
                  {isSelected && <Check size={16} color="#2563EB" />}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

// ---------- Main Component ----------
export default function StockInsertion() {
  const onMenuClick = useMenuClick();
  const { receiveStock, receiveReturnedStock, bulkReceiveStock, returns } = useInventory();
  const [stockType, setStockType] = useState("fresh");
  const [bulkStockType, setBulkStockType] = useState("fresh");
  const [csvPreview, setCsvPreview] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showCreditNoteField, setShowCreditNoteField] = useState(false);
  const fileInputRef = useRef(null);

  // Available credit notes: return rows with a creditNote value
  const availableReturns = (returns || []).filter(
    (r) => r.creditNote || r.credit_note || r.creditNoteNumber
  );

  const emptyForm = {
    invoiceNumber: "",
    creditNoteNumber: "",
    refNo: "",
    category: "",
    companyName: "",
    productName: "",
    size: "",
    lotNo: "",
    quantity: "",
    expiryDate: "",
    freshLocation: "",
    returnedLocation: "",
    unitPrice: 0,
    gstPercent: 5,
    discountValue: 0,
    discountType: "flat",
  };

  const [form, setForm] = useState(emptyForm);

  const handleCreditNoteSelect = (creditNoteNumber) => {
    const matching = availableReturns.find(
      (r) => (r.creditNote || r.credit_note || r.creditNoteNumber) === creditNoteNumber
    );
    if (matching) {
      setForm((prev) => ({
        ...prev,
        creditNoteNumber,
        productName: matching.productName || matching.product || prev.productName,
        companyName: matching.companyName || matching.company || prev.companyName,
        category: matching.category || prev.category,
        lotNo: matching.oldBatchNo || matching.batchNo || prev.lotNo,
      }));
      toast.info(`Auto-filled from credit note: ${matching.productName || matching.product || ""}`);
    } else {
      setForm((prev) => ({ ...prev, creditNoteNumber }));
    }
  };

  // ---------- Single Add ----------
  const handleNewSubmit = async () => {
    const required = ["refNo", "companyName", "productName", "lotNo", "quantity"];
    const missing = required.filter((k) => !form[k]);
    if (missing.length > 0) {
      toast.error(`Missing required: ${missing.join(", ")}`);
      return;
    }

    setIsSubmitting(true);
    const fn = stockType === "returned" ? receiveReturnedStock : receiveStock;
    const totals = calculateTotals(
      form.quantity,
      form.unitPrice,
      form.gstPercent,
      form.discountValue,
      form.discountType
    );
    const payload = {
      ref_no: form.refNo,
      lot_no: form.lotNo,
      quantity: Number(form.quantity),
      invoice_no: form.invoiceNumber || null,
      credit_note_no: form.creditNoteNumber || null,
      expiry_date: form.expiryDate || null,
      product_name: form.productName,
      category: form.category,
      size: form.size,
      company_name: form.companyName,
      fresh_location: form.freshLocation || null,
      returned_location: form.returnedLocation || null,
    };
    if (stockType === "fresh") {
      payload.unit_price = Number(form.unitPrice) || 0;
      payload.gst_percent = form.gstPercent === "" || form.gstPercent === undefined ? 5 : Number(form.gstPercent);
      payload.discount_amount = Number(totals.discountAmount) || 0;
      payload.total_value = Number(totals.totalValue) || 0;
    }
    const result = await fn(payload);
    setIsSubmitting(false);

    if (result.success) {
      toast.success(`Added ${form.quantity} unit(s) of ${form.productName} as ${stockType === "returned" ? "in use" : "fresh"} stock`);
      setForm(emptyForm);
      setShowCreditNoteField(false);
    } else {
      toast.error(result.message || "Failed to add stock");
    }
  };

  // ---------- File Handling ----------
  const handleFile = (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: "array" });
        const firstSheet = workbook.SheetNames[0] ? workbook.Sheets[workbook.SheetNames[0]] : null;
        if (!firstSheet) {
          toast.error("Excel sheet is empty");
          return;
        }
        const jsonData = XLSX.utils.sheet_to_json(firstSheet, { defval: "" });

        const validated = jsonData.map((rawRow) => {
          const r = {};
          Object.keys(rawRow).forEach((k) => {
            r[String(k).trim()] = rawRow[k];
          });

          const rawExpiry = r["Expiry"] ?? r["expiryDate"] ?? r["expiry_date"] ?? r["expiry"] ?? "";
          let expiryDate = "";
          if (typeof rawExpiry === "number" && rawExpiry > 0 && XLSX.SSF?.parse_date_code) {
            const parsed = XLSX.SSF.parse_date_code(rawExpiry);
            if (parsed && parsed.y && parsed.m && parsed.d) {
              expiryDate = `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}`;
            }
          } else {
            expiryDate = String(rawExpiry || "").trim();
          }

          const rawGst = r["GST %"] ?? r["gstPercent"] ?? r["gst_percent"];
          const rawDiscountType = String(
            r["Discount Type (flat/percent)"] ?? r["Discount Type"] ?? r["discountType"] ?? r["discount_type"] ?? "flat"
          ).trim().toLowerCase();

          const normalized = {
            refNo: String(r["Ref No"] ?? r["refNo"] ?? r["ref_no"] ?? "").trim(),
            lotNo: String(r["Lot No"] ?? r["lotNo"] ?? r["lot_no"] ?? "").trim(),
            quantity: r["Qty"] ?? r["quantity"] ?? r["qty"] ?? "",
            expiryDate,
            invoiceNumber: String(r["Invoice No"] ?? r["invoiceNumber"] ?? r["invoiceNo"] ?? r["invoice_no"] ?? "").trim(),
            creditNoteNumber: String(r["Credit Note No"] ?? r["creditNoteNumber"] ?? r["creditNoteNo"] ?? r["credit_note_no"] ?? "").trim(),
            productName: String(r["Product Name"] ?? r["productName"] ?? r["product_name"] ?? "").trim(),
            category: String(r["Category"] ?? r["category"] ?? "").trim(),
            companyName: String(r["Company Name"] ?? r["companyName"] ?? r["company_name"] ?? "").trim(),
            size: String(r["Size"] ?? r["size"] ?? "").trim(),
            freshLocation: String(r["Fresh Location"] ?? r["freshLocation"] ?? r["fresh_location"] ?? "").trim(),
            returnedLocation: String(r["Returned Location"] ?? r["returnedLocation"] ?? r["returned_location"] ?? "").trim(),
            unitPrice: Number(r["Unit Price"] ?? r["unitPrice"] ?? r["unit_price"]) || 0,
            gstPercent: rawGst === "" || rawGst === undefined ? 5 : Number(rawGst),
            discountAmount: Number(r["Discount"] ?? r["discountAmount"] ?? r["discount_amount"] ?? r["discount"]) || 0,
            discountType: rawDiscountType === "percent" || rawDiscountType === "%" ? "percent" : "flat",
          };
          if (Number.isNaN(normalized.gstPercent)) normalized.gstPercent = 5;

          const errors = [];
          if (!normalized.refNo) errors.push("Missing Ref No");
          if (!normalized.lotNo) errors.push("Missing Lot No");
          if (!normalized.quantity || Number(normalized.quantity) < 1) errors.push("Missing/invalid Qty");
          return { ...normalized, _errors: errors };
        });

        setCsvPreview(validated);
        const valid = validated.filter((r) => r._errors.length === 0).length;
        toast.success(`Loaded ${valid} valid rows (of ${validated.length})`);
      } catch (err) {
        console.error(err);
        toast.error("Failed to parse Excel file");
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragging(false);
    handleFile(e.dataTransfer.files[0]);
  };

  // ---------- Bulk Import ----------
  const handleBulkImport = async () => {
    const valid = csvPreview.filter((r) => r._errors.length === 0);
    if (valid.length === 0) {
      toast.error("No valid rows to import");
      return;
    }

    const rows = valid.map((r) => ({
      ref_no: r.refNo,
      lot_no: r.lotNo,
      quantity: Number(r.quantity),
      invoice_no: r.invoiceNumber || null,
      credit_note_no: r.creditNoteNumber || null,
      expiry_date: r.expiryDate || null,
      product_name: r.productName,
      category: r.category,
      size: r.size,
      company_name: r.companyName,
      fresh_location: r.freshLocation || null,
      returned_location: r.returnedLocation || null,
      unitPrice: Number(r.unitPrice) || 0,
      gstPercent: r.gstPercent === "" || r.gstPercent === undefined ? 5 : Number(r.gstPercent),
      discountAmount: Number(r.discountAmount) || 0,
      discountType: r.discountType || "flat",
    }));

    setIsSubmitting(true);
    let result;
    if (bulkStockType === "returned") {
      let imported = 0;
      const errors = [];
      for (let i = 0; i < rows.length; i++) {
        const res = await receiveReturnedStock(rows[i]);
        if (res.success) {
          imported++;
        } else {
          errors.push({ row: i + 1, error: res.message });
        }
      }
      result = {
        success: errors.length === 0,
        imported,
        failed: errors.length,
        errors,
        message: errors.length > 0 ? "Some rows failed" : undefined,
      };
    } else {
      result = await bulkReceiveStock(rows);
    }
    setIsSubmitting(false);

    if (result.success) {
      if (result.failed === 0) {
        toast.success(`Imported ${result.imported} row(s) successfully`);
      } else {
        toast.warning(`Imported ${result.imported}, failed ${result.failed}`);
        console.warn("Bulk import errors:", result.errors);
      }
      setCsvPreview(null);
    } else {
      toast.error(result.message || "Bulk import failed");
    }
  };

  // ---------- Template ----------
  const downloadTemplate = () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet([{
      "Ref No": "",
      "Lot No": "",
      "Qty": "",
      "Expiry": "",
      "Invoice No": "",
      "Unit Price": "",
      "GST %": 5,
      "Discount": 0,
      "Discount Type (flat/percent)": "flat",
      "Credit Note No": "",
      "Product Name": "",
      "Category": "",
      "Company Name": "",
      "Size": "",
      "Fresh Location": "",
      "Returned Location": "",
    }]);
    ws["!cols"] = [
      { wch: 14 }, { wch: 16 }, { wch: 10 }, { wch: 14 },
      { wch: 18 }, { wch: 14 }, { wch: 10 }, { wch: 12 },
      { wch: 28 }, { wch: 18 }, { wch: 24 }, { wch: 16 },
      { wch: 20 }, { wch: 12 }, { wch: 18 }, { wch: 18 },
    ];
    XLSX.utils.book_append_sheet(wb, ws, "Inventory");
    const wbout = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    const blob = new Blob([wbout], { type: "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "inventory_template.xlsx";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success("Template downloaded");
  };

  const validCount = csvPreview ? csvPreview.filter((r) => r._errors.length === 0).length : 0;
  const invalidCount = csvPreview ? csvPreview.filter((r) => r._errors.length > 0).length : 0;

  return (
    <>
      <DashboardHeader title="Stock Insertion" onMenuClick={onMenuClick} />

      <main className="stock-insertion">
        <div className="si-container">
          {/* ---------- Single Add ---------- */}
          <div className="si-new-section">
            <div className="si-header-row">
              <h3 className="si-section-title">Add New Inventory Item</h3>
              <div className="si-header-actions" style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <button
                  type="button"
                  className={`si-credit-toggle-btn ${showCreditNoteField ? "si-credit-toggle-btn--active" : ""}`}
                  onClick={() => {
                    if (showCreditNoteField) {
                      setForm((prev) => ({ ...prev, creditNoteNumber: "" }));
                    }
                    setShowCreditNoteField(!showCreditNoteField);
                  }}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "6px 12px",
                    borderRadius: "6px",
                    fontSize: "13px",
                    fontWeight: "600",
                    border: showCreditNoteField ? "1px solid #F59E0B" : "1px dashed #D1D5DB",
                    background: showCreditNoteField ? "#FEF3C7" : "#FFFFFF",
                    color: showCreditNoteField ? "#B45309" : "#4B5563",
                    cursor: "pointer",
                    transition: "all 0.2s ease"
                  }}
                >
                  <FileCheck size={14} />
                  {showCreditNoteField ? "Remove Credit Note" : "+ Attach Credit Note"}
                </button>
                <div className="si-doc-badge">
                  {form.creditNoteNumber ? (
                    <span className="si-badge si-badge-credit">
                      <FileCheck size={14} /> Credit Note: {form.creditNoteNumber}
                    </span>
                  ) : form.invoiceNumber ? (
                    <span className="si-badge si-badge-invoice">
                      <FileText size={14} /> Invoice: {form.invoiceNumber}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="si-stock-type-toggle" style={{ marginBottom: 18 }}>
              <label style={{ display: "block", marginBottom: 8, fontWeight: 600, fontSize: 13, color: "#374151" }}>Stock Type</label>
              <div className="stock-type-selector">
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

            <div className="si-new-grid">
              <div className="si-new-field">
                <label className="si-new-label">Ref No *</label>
                <Input value={form.refNo} onChange={(e) => setForm({ ...form, refNo: e.target.value })} placeholder="e.g. 36704" className="si-new-input" />
              </div>

              <div className="si-new-field">
                <label className="si-new-label">Invoice Number</label>
                <Input value={form.invoiceNumber} onChange={(e) => setForm({ ...form, invoiceNumber: e.target.value })} placeholder="INV-2024-XXX" className="si-new-input" />
              </div>

              {showCreditNoteField && (
                <div className="si-new-field">
                  <label className="si-new-label">Credit Note Number</label>
                  <BeautifiedCreditNoteDropdown
                    value={form.creditNoteNumber}
                    onChange={(val) => setForm((prev) => ({ ...prev, creditNoteNumber: val }))}
                    onSelect={handleCreditNoteSelect}
                    availableReturns={availableReturns}
                  />
                </div>
              )}

              <div className="si-new-field">
                <label className="si-new-label">Category *</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="si-new-input"
                >
                  <option value="">-- Select Category --</option>
                  {CATEGORIES.filter(c => c !== "All Categories").map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <Input label="Company Name *" value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} className="si-new-input" />
              <Input label="Product Name *" value={form.productName} onChange={(e) => setForm({ ...form, productName: e.target.value })} className="si-new-input" />
              <Input label="Size" value={form.size} onChange={(e) => setForm({ ...form, size: e.target.value })} className="si-new-input" />
              <Input label="Lot No *" value={form.lotNo} onChange={(e) => setForm({ ...form, lotNo: e.target.value })} className="si-new-input" />
              <Input
                label="Quantity *"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={form.quantity}
                onChange={(e) => {
                  if (/^\d*$/.test(e.target.value)) {
                    setForm({ ...form, quantity: e.target.value });
                  }
                }}
                className="si-new-input"
              />
              <Input label="Expiry Date" type="date" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} className="si-new-input" />

              <div className="si-new-field">
                <label className="si-new-label">Fresh Location</label>
                <div className="si-location-input">
                  <MapPin size={16} className="si-location-icon" />
                  <input type="text" value={form.freshLocation} onChange={(e) => setForm({ ...form, freshLocation: e.target.value })} placeholder="Shelf-A1" className="si-new-input" />
                </div>
              </div>

              <div className="si-new-field">
                <label className="si-new-label">Returned Location</label>
                <div className="si-location-input">
                  <MapPin size={16} className="si-location-icon" />
                  <input type="text" value={form.returnedLocation} onChange={(e) => setForm({ ...form, returnedLocation: e.target.value })} placeholder="Shelf-B2" className="si-new-input" />
                </div>
              </div>
            </div>

            {stockType === "fresh" && (
              <div style={{ marginTop: 16 }}>
                <FinancialInputs formData={form} setFormData={setForm} />
              </div>
            )}

            <div className="si-new-actions">
              <Button onClick={handleNewSubmit} className="si-add-btn" disabled={isSubmitting}>
                <PlusCircle size={16} /> {isSubmitting ? "Adding..." : `Add ${form.quantity ? `${form.quantity} Unit(s)` : "Item"}`}
              </Button>
            </div>
          </div>

          {/* ---------- Bulk Import ---------- */}
          <div className="si-bulk-section-wrapper">
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: "block", marginBottom: 8, fontWeight: 600, fontSize: 13, color: "#374151" }}>Bulk Stock Type</label>
              <div className="stock-type-selector">
                <button
                  type="button"
                  onClick={() => setBulkStockType("fresh")}
                  className={`stock-type-option stock-type-option--fresh ${bulkStockType === "fresh" ? "active" : ""}`}
                >
                  <Package size={16} strokeWidth={2.2} />
                  <span>Fresh Stock</span>
                </button>
                <button
                  type="button"
                  onClick={() => setBulkStockType("returned")}
                  className={`stock-type-option stock-type-option--returned ${bulkStockType === "returned" ? "active" : ""}`}
                >
                  <RotateCcw size={16} strokeWidth={2.2} />
                  <span>In Use</span>
                </button>
              </div>
            </div>

            <div className="si-bulk-header">
              <h3 className="si-section-title">Bulk Import Inventory</h3>
              <Button variant="secondary" onClick={downloadTemplate} className="si-download-btn">
                <Download size={16} /> Download Template
              </Button>
            </div>

            <div
              className={`si-bulk-section ${isDragging ? "si-bulk-dragging" : ""}`}
              onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
            >
              <div className="si-bulk-content">
                <div className="si-bulk-left">
                  <div className="si-bulk-icon"><Upload size={22} /></div>
                  <div>
                    <p className="si-bulk-title">Upload Excel File</p>
                    <p className="si-bulk-desc">Drag & drop an Excel file (.xlsx) or click Browse.</p>
                  </div>
                </div>
                <Button variant="secondary" onClick={() => fileInputRef.current?.click()} className="si-browse-btn">
                  Browse Files
                </Button>
                <input ref={fileInputRef} type="file" accept=".xlsx,.xls" className="si-hidden-input" onChange={(e) => handleFile(e.target.files[0])} />
              </div>
            </div>
          </div>

          {/* ---------- Preview Modal ---------- */}
          <Modal
            isOpen={!!csvPreview}
            onClose={() => setCsvPreview(null)}
            title={`Import Preview — ${validCount} valid, ${invalidCount} invalid`}
            size="lg"
            footer={
              <>
                <Button variant="secondary" onClick={() => setCsvPreview(null)} className="si-modal-cancel">Cancel</Button>
                <Button onClick={handleBulkImport} className="si-modal-import" disabled={isSubmitting || validCount === 0}>
                  <Check size={16} /> {isSubmitting ? "Importing..." : `Import ${validCount} Row(s)`}
                </Button>
              </>
            }
          >
            {csvPreview && (
              <div className="si-preview-wrapper">
                <table className="si-preview-table">
                  <thead>
                    <tr className="si-preview-header">
                      {["Status", "Ref No", "Invoice #", "Credit Note", "Product", "Category", "Company", "Size", "Lot No", "Qty", "Expiry", "Unit Price", "GST %", "Discount", "Fresh Loc", "Returned Loc"].map((h) => (
                        <th key={h} className="si-preview-th">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {csvPreview.map((row, i) => (
                      <tr key={i} className="si-preview-row">
                        <td className="si-preview-td">
                          {row._errors.length === 0
                            ? <Check size={16} color="#059669" />
                            : <XCircle size={16} color="#DC2626" title={row._errors.join(", ")} />}
                        </td>
                        <td className="si-preview-td si-preview-lot">{row.refNo}</td>
                        <td className="si-preview-td">{row.invoiceNumber || "—"}</td>
                        <td className="si-preview-td">{row.creditNoteNumber || "—"}</td>
                        <td className="si-preview-td">{row.productName || "—"}</td>
                        <td className="si-preview-td"><Badge variant="primary">{row.category || "—"}</Badge></td>
                        <td className="si-preview-td">{row.companyName || "—"}</td>
                        <td className="si-preview-td">{row.size || "—"}</td>
                        <td className="si-preview-td si-preview-lot">{row.lotNo}</td>
                        <td className="si-preview-td">{row.quantity}</td>
                        <td className="si-preview-td">{row.expiryDate || "—"}</td>
                        <td className="si-preview-td">{row.unitPrice ?? 0}</td>
                        <td className="si-preview-td">{row.gstPercent ?? 5}%</td>
                        <td className="si-preview-td">
                          {row.discountAmount || 0}{row.discountType === "percent" ? "%" : " ₹"}
                        </td>
                        <td className="si-preview-td">{row.freshLocation || "—"}</td>
                        <td className="si-preview-td">{row.returnedLocation || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Modal>
        </div>
      </main>
    </>
  );
}

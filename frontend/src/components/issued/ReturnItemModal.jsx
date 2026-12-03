import { useState, useMemo } from "react";
import Modal from "./Modal.jsx";
import QRCode from "react-qr-code";
import { useInventory } from "../../context/InventoryContext.jsx";
import { toast } from "sonner";

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

export default function ReturnItemModal({ 
  item, 
  onClose, 
  onConfirm, 
  onCondemn, 
  onExchange 
}) {
  const { stock = [], issuedItems = [], returnUnusedUnit } = useInventory();
  
  const [returnDate, setReturnDate] = useState(todayISO());
  const [returnCondition, setReturnCondition] = useState("Good");
  const [step, setStep] = useState("confirm");
  const [actionType, setActionType] = useState(() => {
    const flag = item?.isImplantAbutment || item?.is_implant_abutment || false;
    const cat = (item?.category || "").toLowerCase();
    const isImp = flag || cat === "implant" || cat === "abutment";
    return isImp ? "return_unused" : "return";
  });
  const [condemnReason, setCondemnReason] = useState("");
  const [exchangeReason, setExchangeReason] = useState("Damaged");
  const [isProcessing, setIsProcessing] = useState(false);

  // ⭐ Detect if this is an implant/abutment
  const isImplantAbutment = useMemo(() => {
    const flag = item?.isImplantAbutment || item?.is_implant_abutment || false;
    const category = item?.category || "";
    const isImplantCategory = category.toLowerCase() === 'implant';
    const isAbutmentCategory = category.toLowerCase() === 'abutment';
    return flag || isImplantCategory || isAbutmentCategory;
  }, [item]);

  // Match item in stock to get location and metadata
  const stockMatch = useMemo(() => {
    if (!item) return null;
    const serial = item.unitSerial || item.unitId || item.inventoryId || "";
    const extractedRef = serial.includes("-") ? serial.split("-")[0].trim() : "";
    const targetRef = item.refNo || extractedRef;
    return stock.find((s) => 
      (targetRef && s.refNo === targetRef) || 
      (item.inventoryId && s.id === item.inventoryId) || 
      (serial && s.unitId === serial)
    ) || null;
  }, [stock, item]);

  // Multi-tier fallback for Ref No:
  // item.refNo -> extract prefix from unitSerial/unitId -> stockMatch.refNo -> "—"
  const resolvedRefNo = useMemo(() => {
    if (item?.refNo) return item.refNo;
    const serial = item?.unitSerial || item?.unitId || item?.inventoryId || "";
    if (serial && serial.includes("-")) {
      const prefix = serial.split("-")[0].trim();
      if (prefix) return prefix;
    }
    if (stockMatch?.refNo) return stockMatch.refNo;
    return "—";
  }, [item, stockMatch]);

  // Multi-tier fallback for Size:
  // item.size -> stockMatch.size -> "—"
  const resolvedSize = useMemo(() => {
    return item?.size || item?.product_size || stockMatch?.size || "—";
  }, [item, stockMatch]);

  const location = useMemo(() => {
    return stockMatch?.freshLocation || stockMatch?.location || "—";
  }, [stockMatch]);

  const expiryDate = useMemo(() => {
    return item?.expiry || item?.expiryDate || stockMatch?.expiry || stockMatch?.expiryDate || "—";
  }, [item, stockMatch]);

  // ⭐ Generate QR URL - Use unit_id if available, fallback to ref_no
  const unitId = item?.unitId || item?.inventoryId || "";
  const qrUnitId = unitId || resolvedRefNo !== "—" ? resolvedRefNo : (item?.refNo || "");
  const scanUrl = `${window.location.origin}/unit-history/${encodeURIComponent(qrUnitId || resolvedRefNo)}`;

  const unitHistory = useMemo(() => {
    const list = (issuedItems || [])
      .filter(i => (qrUnitId && i.unitId === qrUnitId) || (item?.unitId && i.unitId === item?.unitId) || (item?.issueId && i.issueId === item?.issueId))
      .sort((a, b) => new Date(a.issueDate || a.date || 0) - new Date(b.issueDate || b.date || 0));
    if (list.length === 0 && item) {
      return [{
        issueId: item.issueId || item.id,
        student: item.student || item.studentName,
        issueDate: item.date || item.issuedDate,
        returnDate: null,
      }];
    }
    return list;
  }, [issuedItems, qrUnitId, item]);

  // PRINT STICKER FUNCTION
  const handlePrint = () => {
    const size = resolvedSize;
    const refNo = resolvedRefNo;
    const productName = item.product || item.productName || stockMatch?.product || stockMatch?.productName || "Product";
    const lastStudent = item.student || item.studentName || "—";
    const cycleCount = unitHistory.length;

    let qrSvgHtml = "";
    const qrContainerEl = document.getElementById("modal-qr-container");
    if (qrContainerEl) {
      const svgEl = qrContainerEl.querySelector("svg");
      if (svgEl) {
        qrSvgHtml = new XMLSerializer().serializeToString(svgEl);
      }
    }

    const printWindow = window.open("", "_blank", "width=520,height=680");
    if (!printWindow) {
      alert("Pop-up blocked! Please allow pop-ups for this site to print.");
      return;
    }

    const stickerHtml = `
      <div class="sticker">
        <div class="qr-box">${qrSvgHtml}</div>
        <div class="info">
          <div class="info-line"><b>Ref:</b> ${refNo || "—"}</div>
          <div class="info-line"><b>Size:</b> ${size}</div>
          <div class="info-line"><b>Returned:</b> ${returnDate}</div>
          <div class="info-line"><b>Last:</b> ${lastStudent}</div>
          <div class="info-line"><b>Cycle:</b> ${cycleCount}</div>
        </div>
      </div>
    `;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>PRINT STICKER - ${productName}</title>
          <style>
            @page {
              size: 102mm 25mm;
              margin: 0;
            }
            * { box-sizing: border-box; }
            html, body {
              margin: 0;
              padding: 0;
              width: 102mm;
              height: 25mm;
              font-family: Arial, sans-serif;
              color: #000;
              overflow: hidden;
            }
            .sticker-row {
              width: 102mm;
              height: 25mm;
              display: flex;
              align-items: center;
              gap: 2mm;
              background: white;
            }
            .sticker {
              width: 50mm;
              height: 25mm;
              flex-shrink: 0;
              display: flex;
              align-items: center;
              gap: 2mm;
              padding: 1.5mm;
              background: white;
              border: none;
              overflow: hidden;
            }
            .qr-box {
              width: 20mm;
              height: 20mm;
              flex-shrink: 0;
              display: flex;
              align-items: center;
              justify-content: center;
            }
            .qr-box svg {
              width: 100% !important;
              height: 100% !important;
              display: block;
            }
            .info {
              flex: 1;
              font-size: 7pt;
              line-height: 1.2;
              overflow: hidden;
            }
            .info-line {
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            }
            .info-line b {
              font-weight: 600;
            }
          </style>
        </head>
        <body>
          <div class="sticker-row">
            ${stickerHtml}
            ${stickerHtml}
          </div>
          <script>
            window.onload = function() {
              window.print();
              setTimeout(function() { window.close(); }, 500);
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  // ============================================================
  // ⭐ STEP 1: CONFIRM ACTION
  // ============================================================
  if (step === "confirm") {
    return (
      <Modal title={isImplantAbutment ? "Exchange with Vendor" : "Return / Condemn Item"} onClose={onClose} width={500}>
        <p className="modal__lead">
          Processing <strong>{item.product || item.productName}</strong> 
          {item.unitId && ` (Unit: ${item.unitId})`} from{" "}
          <strong>{item.student || item.studentName}</strong>.
        </p>

        {isImplantAbutment && (
          <div style={{
            padding: "12px 16px",
            background: "#FEF3C7",
            border: "1px solid #F59E0B",
            borderRadius: "8px",
            marginBottom: "16px",
          }}>
            <p style={{ margin: 0, color: "#92400E", fontSize: "14px", fontWeight: "600" }}>
              ⚠️ This is an <strong>Implant or Abutment</strong>
            </p>
            <p style={{ margin: "4px 0 0", color: "#92400E", fontSize: "13px" }}>
              If completely unused, return directly to <strong>Fresh Stock</strong>. If opened or defective, use <strong>Exchange with Vendor</strong>.
            </p>
          </div>
        )}

        <div className="modal__field">
          <label>Select Action</label>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "6px" }}>

            {!isImplantAbutment && (
              <button
                type="button"
                onClick={() => setActionType("return")}
                style={{
                  width: "100%",
                  padding: "10px 14px",
                  borderRadius: "8px",
                  textAlign: "left",
                  border: actionType === "return" ? "2px solid #059669" : "1px solid #D1D5DB",
                  background: actionType === "return" ? "#D1FAE5" : "white",
                  fontWeight: actionType === "return" ? "600" : "400",
                  cursor: "pointer",
                  fontSize: "14px",
                  color: actionType === "return" ? "#059669" : "#374151",
                }}
              >
                ✅ Return to Stock
              </button>
            )}

            {isImplantAbutment && (
              <>
                <button
                  type="button"
                  onClick={() => setActionType("return_unused")}
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: "8px",
                    textAlign: "left",
                    border: actionType === "return_unused" ? "2px solid #059669" : "1px solid #D1D5DB",
                    background: actionType === "return_unused" ? "#D1FAE5" : "white",
                    fontWeight: actionType === "return_unused" ? "600" : "400",
                    cursor: "pointer",
                    fontSize: "14px",
                    color: actionType === "return_unused" ? "#059669" : "#374151",
                  }}
                >
                  🌿 Return Unused to Fresh Stock
                </button>
                <button
                  type="button"
                  onClick={() => setActionType("exchange")}
                  style={{
                    width: "100%",
                    padding: "10px 14px",
                    borderRadius: "8px",
                    textAlign: "left",
                    border: actionType === "exchange" ? "2px solid #D97706" : "1px solid #D1D5DB",
                    background: actionType === "exchange" ? "#FEF3C7" : "white",
                    fontWeight: actionType === "exchange" ? "600" : "400",
                    cursor: "pointer",
                    fontSize: "14px",
                    color: actionType === "exchange" ? "#D97706" : "#374151",
                  }}
                >
                  🔄 Exchange with Vendor
                </button>
              </>
            )}

            {!isImplantAbutment && (
              <button
                type="button"
                onClick={() => setActionType("condemn")}
                style={{
                  width: "100%",
                  padding: "10px 14px",
                  borderRadius: "8px",
                  textAlign: "left",
                  border: actionType === "condemn" ? "2px solid #DC2626" : "1px solid #D1D5DB",
                  background: actionType === "condemn" ? "#FEE2E2" : "white",
                  fontWeight: actionType === "condemn" ? "600" : "400",
                  cursor: "pointer",
                  fontSize: "14px",
                  color: actionType === "condemn" ? "#DC2626" : "#374151",
                }}
              >
                🗑️ Condemn (Discard)
              </button>
            )}
          </div>
        </div>

        <div className="modal__field">
          <label htmlFor="return-date">
            {actionType === "condemn" ? "Condemn Date" : actionType === "exchange" ? "Exchange Date" : "Return Date"}
          </label>
          <input
            id="return-date"
            type="date"
            value={returnDate}
            onChange={(e) => setReturnDate(e.target.value)}
          />
        </div>

        {actionType === "return" && !isImplantAbutment && (
          <div className="modal__field">
            <label htmlFor="return-condition">Condition</label>
            <select
              id="return-condition"
              value={returnCondition}
              onChange={(e) => setReturnCondition(e.target.value)}
              style={{
                width: "100%",
                padding: "10px 12px",
                borderRadius: "8px",
                border: "1px solid #D1D5DB",
                fontSize: "14px",
                background: "white",
              }}
            >
              <option value="Good">Good (Restock to inventory)</option>
              <option value="Damaged">Damaged (Returned damaged)</option>
            </select>
          </div>
        )}

        {actionType === "exchange" && isImplantAbutment && (
          <div className="modal__field">
            <label htmlFor="exchange-reason">Exchange Reason *</label>
            <select
              id="exchange-reason"
              value={exchangeReason}
              onChange={(e) => setExchangeReason(e.target.value)}
              required
              style={{
                width: "100%",
                padding: "10px 12px",
                borderRadius: "8px",
                border: "1px solid #D1D5DB",
                fontSize: "14px",
                background: "white",
              }}
            >
              <option value="Defective">Defective</option>
              <option value="Damaged">Damaged</option>
              <option value="Expired">Expired</option>
              <option value="Failed in Patient">Failed in Patient</option>
              <option value="Other">Other</option>
            </select>
            {exchangeReason === "Other" && (
              <input
                type="text"
                placeholder="Please specify reason..."
                value={exchangeReason}
                onChange={(e) => setExchangeReason(e.target.value)}
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  borderRadius: "8px",
                  border: "1px solid #D1D5DB",
                  fontSize: "14px",
                  marginTop: "8px",
                }}
              />
            )}
          </div>
        )}

        {actionType === "condemn" && (
          <div className="modal__field">
            <label htmlFor="condemn-reason">Condemn Reason *</label>
            <select
              id="condemn-reason"
              value={condemnReason}
              onChange={(e) => setCondemnReason(e.target.value)}
              required
              style={{
                width: "100%",
                padding: "10px 12px",
                borderRadius: "8px",
                border: "1px solid #D1D5DB",
                fontSize: "14px",
                background: "white",
              }}
            >
              <option value="">Select a reason...</option>
              <option value="Damaged">Damaged</option>
              <option value="Expired">Expired</option>
              <option value="Quality Failed">Quality Failed</option>
              <option value="Other">Other</option>
            </select>
            {condemnReason === "Other" && (
              <input
                type="text"
                placeholder="Please specify reason..."
                value={condemnReason}
                onChange={(e) => setCondemnReason(e.target.value)}
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  borderRadius: "8px",
                  border: "1px solid #D1D5DB",
                  fontSize: "14px",
                  marginTop: "8px",
                }}
              />
            )}
          </div>
        )}

        {actionType === "return" && !isImplantAbutment && (
          <p style={{ fontSize: "13px", color: "#059669", marginTop: "8px" }}>
            ✅ This will generate a QR code and add the item back to inventory.
          </p>
        )}
        {actionType === "return_unused" && isImplantAbutment && (
          <p style={{ fontSize: "13px", color: "#059669", marginTop: "8px" }}>
            🌿 This item was never used on a patient. It will be added back directly to fresh stock.
          </p>
        )}
        {actionType === "exchange" && isImplantAbutment && (
          <p style={{ fontSize: "13px", color: "#D97706", marginTop: "8px" }}>
            🔄 This will mark the implant/abutment as exchanged with vendor.
          </p>
        )}
        {actionType === "condemn" && !isImplantAbutment && (
          <p style={{ fontSize: "13px", color: "#DC2626", marginTop: "8px" }}>
            ⚠️ This will remove the item from inventory. This cannot be undone.
          </p>
        )}

        <div className="modal__actions">
          <button className="modal__btn" onClick={onClose}>Cancel</button>
          <button
            className="modal__btn modal__btn--primary"
            onClick={async () => {
              if (actionType === "return") {
                setStep("qr");
              } else if (actionType === "return_unused" && isImplantAbutment) {
                setIsProcessing(true);
                const targetSerial = item.unitId || item.unitSerial || item.issueId;
                const res = await returnUnusedUnit(targetSerial, returnDate);
                setIsProcessing(false);
                if (res.success) {
                  toast.success("Unused implant/abutment returned to fresh stock");
                  onClose();
                } else {
                  toast.error(res.message || "Failed to return unused item");
                }
              } else if (actionType === "exchange" && isImplantAbutment) {
                setIsProcessing(true);
                onExchange?.(item.issueId, returnDate, exchangeReason);
                setIsProcessing(false);
                onClose();
              } else if (actionType === "condemn") {
                if (!condemnReason) {
                  alert("Please select a condemn reason");
                  return;
                }
                onCondemn?.(item.issueId, returnDate, condemnReason);
                onClose();
              }
            }}
            disabled={
              (actionType === "condemn" && !condemnReason) ||
              (actionType === "return" && isImplantAbutment) ||
              isProcessing
            }
          >
            {isProcessing 
              ? "Processing..." 
              : actionType === "condemn" 
                ? "Confirm Condemn" 
                : actionType === "exchange" 
                  ? "Send to Vendor" 
                  : actionType === "return_unused"
                    ? "Return to Fresh Stock"
                    : "Generate QR & Confirm Return"}
          </button>
        </div>
      </Modal>
    );
  }

  // ============================================================
  // ⭐ STEP 2: QR DISPLAY
  // ============================================================
  if (step === "qr") {
    const productName = item.product || item.productName || stockMatch?.product || stockMatch?.productName || "Product";
    const size = resolvedSize;
    const batchVal = item.lotNo || item.batchNo || stockMatch?.lotNo || stockMatch?.batchNo || "—";

    return (
      <Modal title="QR Code Generated - Print Sticker" onClose={onClose} width={640}>
        <div style={{ padding: "10px 0" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "20px",
              background: "linear-gradient(135deg, #F8FAFC 0%, #F1F5F9 100%)",
              padding: "18px 22px",
              borderRadius: "12px",
              border: "1px solid #E2E8F0",
              marginBottom: "20px",
            }}
          >
            <div
              id="modal-qr-container"
              style={{
                background: "white",
                padding: "12px",
                borderRadius: "10px",
                boxShadow: "0 4px 12px rgba(0,0,0,0.06)",
                border: "1px solid #E2E8F0",
                display: "inline-block",
              }}
            >
              <QRCode value={scanUrl} size={140} />
            </div>

            <div style={{ flex: 1 }}>
              <div
                style={{
                  display: "inline-block",
                  padding: "4px 14px",
                  borderRadius: "20px",
                  fontSize: "12.5px",
                  fontWeight: "bold",
                  marginBottom: "8px",
                  background: "#D1FAE5",
                  color: "#059669",
                }}
              >
                ✅ READY TO RETURN
              </div>
              <h4 style={{ margin: "4px 0", fontSize: "16px", color: "#0F172A", fontWeight: "700" }}>
                Product: {productName} (Unit: {qrUnitId})
              </h4>
              <p style={{ margin: "4px 0", fontSize: "13.5px", color: "#475569" }}>
                <strong>Batch:</strong> {batchVal} | <strong>Expiry Date:</strong> {expiryDate}
              </p>
              <p style={{ margin: "4px 0", fontSize: "13px", color: "#64748B" }}>
                Last Student: {item.student || item.studentName} | Returned: {returnDate}
              </p>
              <p style={{ margin: "4px 0", fontSize: "13px", color: "#64748B" }}>
                <strong>Restock Location:</strong> {location}
              </p>
            </div>
          </div>

          <div>
            <h4 style={{ margin: "0 0 10px", fontSize: "14px", color: "#1E293B", fontWeight: "700" }}>
              📋 Unit History
            </h4>
            <div style={{ overflowX: "auto", border: "1px solid #E2E8F0", borderRadius: "8px" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                <thead>
                  <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0" }}>
                    <th style={{ padding: "9px 12px", textAlign: "center", width: "55px" }}>Cycle</th>
                    <th style={{ padding: "9px 12px", textAlign: "left" }}>Student</th>
                    <th style={{ padding: "9px 12px", textAlign: "left" }}>Issued</th>
                    <th style={{ padding: "9px 12px", textAlign: "left" }}>Returned</th>
                    <th style={{ padding: "9px 12px", textAlign: "center" }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {unitHistory.map((h, index) => {
                    const isReturned = h.status === "Returned" || Boolean(h.returnDate);
                    return (
                      <tr key={h.issueId || index} style={{ borderBottom: "1px solid #F1F5F9" }}>
                        <td style={{ padding: "9px 12px", textAlign: "center", fontWeight: "600", fontFamily: "monospace" }}>
                          {index + 1}
                        </td>
                        <td style={{ padding: "9px 12px", fontWeight: "500", color: "#1E293B" }}>
                          {h.student || h.studentName}
                        </td>
                        <td style={{ padding: "9px 12px", color: "#475569" }}>
                          {h.issueDate || h.date || "—"}
                        </td>
                        <td style={{ padding: "9px 12px", color: "#475569" }}>
                          {h.returnDate || (h.issueId === item?.issueId ? `${returnDate} (Will be updated)` : "—")}
                        </td>
                        <td style={{ padding: "9px 12px", textAlign: "center" }}>
                          <span
                            style={{
                              padding: "3px 10px",
                              borderRadius: "12px",
                              fontSize: "12px",
                              fontWeight: "600",
                              background: isReturned ? "#D1FAE5" : "#FEF3C7",
                              color: isReturned ? "#059669" : "#D97706",
                              display: "inline-block",
                            }}
                          >
                            {isReturned ? "✅ Returned" : "🔄 Returning"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div
              style={{
                marginTop: "12px",
                padding: "10px 14px",
                background: "#F8FAFC",
                border: "1px solid #E2E8F0",
                borderRadius: "6px",
                fontSize: "13px",
                fontWeight: "600",
                color: "#334155",
                textAlign: "center",
              }}
            >
              Summary: {unitHistory.length} {unitHistory.length === 1 ? "cycle" : "cycles"}
            </div>
          </div>
        </div>

        <div className="modal__actions" style={{ display: "flex", gap: "10px", marginTop: "20px" }}>
          <button className="modal__btn" onClick={() => setStep("confirm")}>
            Back
          </button>
          <button className="modal__btn modal__btn--primary" onClick={handlePrint}>
            🖨️ Print Sticker
          </button>
          <button 
            className="modal__btn" 
            style={{ background: "#059669", color: "white", fontWeight: "600" }}
            onClick={async () => {
              setIsProcessing(true);
              try {
                const targetIssueId = item?.issueId || item?.id;
                const result = await onConfirm(targetIssueId, returnDate, returnCondition || "Good");
                if (result.success) {
                  setStep("complete");
                } else {
                  toast.error(result.message || "Failed to return item");
                }
              } catch (err) {
                toast.error("Failed to return item");
              } finally {
                setIsProcessing(false);
              }
            }}
          >
            ✅ Confirm Return
          </button>
        </div>
      </Modal>
    );
  }

  // ============================================================
  // ⭐ STEP 3: RETURN COMPLETE
  // ============================================================
  if (step === "complete") {
    const productName = item.product || item.productName || "Product";

    return (
      <Modal title="Return Complete" onClose={onClose} width={500}>
        <div style={{ textAlign: "center", padding: "20px 0" }}>
          <div style={{ fontSize: "64px", marginBottom: "16px" }}>✅</div>
          <div
            style={{
              display: "inline-block",
              padding: "6px 20px",
              borderRadius: "20px",
              fontSize: "16px",
              fontWeight: "bold",
              marginBottom: "16px",
              background: "#D1FAE5",
              color: "#059669",
            }}
          >
            RETURNED SUCCESSFULLY
          </div>
          <p style={{ fontSize: "18px", fontWeight: "600", margin: "8px 0" }}>
            {productName}
          </p>
          <p style={{ margin: "4px 0", color: "#666", fontSize: "14px" }}>
            Unit: {qrUnitId}
          </p>
          <p style={{ margin: "4px 0", color: "#666", fontSize: "14px" }}>
            Student: {item.student || item.studentName}
          </p>
          <p style={{ margin: "4px 0", color: "#666", fontSize: "14px" }}>
            Returned on: {returnDate}
          </p>
          <p style={{ margin: "4px 0", color: "#666", fontSize: "14px" }}>
            Restock Location: {location || "—"}
          </p>
          <div
            style={{
              marginTop: "16px",
              padding: "12px",
              background: "#EFF6FF",
              borderRadius: "8px",
              border: "1px solid #BFDBFE",
            }}
          >
            <p style={{ margin: 0, color: "#1E40AF", fontSize: "13px" }}>
              📱 QR Code has been generated and saved in the database.
            </p>
          </div>
        </div>

        <div className="modal__actions" style={{ display: "flex", gap: "10px" }}>
          <button className="modal__btn modal__btn--primary" onClick={handlePrint}>
            🖨️ Print Sticker
          </button>
          <button className="modal__btn" onClick={onClose}>
            Done
          </button>
        </div>
      </Modal>
    );
  }

  return null;
}
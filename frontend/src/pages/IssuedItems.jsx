import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Download,
  Plus,
  Eye,
  RotateCcw,
  ArrowUpDown,
} from "lucide-react";
import DashboardHeader from "../components/dashboard/DashboardHeader.jsx";
import Pagination from "../components/Pagination.jsx";
import IssueDetailsModal from "../components/issued/IssueDetailsModal.jsx";
import ReturnItemModal from "../components/issued/ReturnItemModal.jsx";
import IssueItemModal from "../components/issued/IssueItemModal.jsx";
import QRCodeDisplayModal from "../components/issued/QRCodeDisplayModal.jsx";
import { exportToCsv } from "../utils/csv.js";
import { useMenuClick } from "../components/Layout.jsx";
import { useSearchParams, Link, useNavigate } from "react-router-dom";
import { useInventory } from "../context/InventoryContext.jsx";
import { useData } from "../context/DataContext.jsx";
import { toast } from "sonner";
import { useAuth } from "../context/AuthContext.jsx";
import "./css/IssuedItems.css";

const PAGE_SIZE = 10 ;

const CSV_COLUMNS = [
  { key: "issueId", label: "Issue ID" },
  { key: "studentId", label: "Student ID" },
  { key: "student", label: "Student" },
  { key: "product", label: "Product" },
  { key: "lotNo", label: "Lot No" },
  { key: "refNo", label: "Ref No" },
  { key: "unitId", label: "Unit ID" },
  { key: "stockType", label: "Stock Type" },
  { key: "qty", label: "Qty" },
  { key: "date", label: "Issue Date" },
  { key: "returnDate", label: "Return Date" },
  { key: "status", label: "Status" },
];

function formatDate(isoOrDate) {
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

export default function IssuedItems() {
  const navigate = useNavigate();
  const onMenuClick = useMenuClick();
  const { user } = useAuth();
  const canWrite = user?.role !== 'readonly';
  const { issues: issuedItems, issueFreshUnit, issueBulkUnits, issueReturnedUnit, returnUnit, condemnUnit, exchangeWithVendor, stock, getUnitHistory } = useInventory();
  const { students } = useData();

  const [query, setQuery] = useState("");
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState("Active");
  const [sort, setSort] = useState({ key: null, dir: 1 });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [detailItem, setDetailItem] = useState(null);
  const [returnItem, setReturnItem] = useState(null);
  const [issueModalOpen, setIssueModalOpen] = useState(false);
  
  // ⭐ QR Modal state
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrData, setQrData] = useState(null);

  useEffect(() => {
    setQuery(searchParams.get("search") || "");
    setPage(1);
  }, [searchParams]);

  const inventoryOptions = useMemo(
    () =>
      (stock || []).map((s) => ({
        id: s.refNo || s.id,
        product: s.product || s.productName,
        lotNo: s.lotNo,
        qty: s.qty,
      })),
    [stock]
  );

  const filtered = useMemo(() => {
    let q = query.trim().toLowerCase();
    if (q.includes("/unit-history/")) {
      q = q.split("/unit-history/").pop().split("?")[0].split("#")[0];
    } else if (q.includes("/scan/")) {
      q = q.split("/scan/").pop().split("?")[0].split("#")[0];
    }

    let list = (issuedItems || []).filter((r) => {
      const matchesStatus =
        status === "All Status" ||
        r.status === status ||
        (status === "Active" && (r.status === "Active" || r.overallStatus === "issued")) ||
        (status === "Returned" && (r.status === "Returned" || r.overallStatus === "returned")) ||
        (status === "Condemned" && (r.status === "Condemned" || r.overallStatus === "condemned")) ||
        (status === "Vendor Exchange" && (r.status === "Vendor Exchange" || r.overallStatus === "vendor_return"));
      const matchesQuery =
        !q ||
        (r.student || "").toLowerCase().includes(q) ||
        (r.studentId || "").toLowerCase().includes(q) ||
        (r.product || r.productName || "").toLowerCase().includes(q) ||
        (r.issueId || "").toLowerCase().includes(q) ||
        (r.refNo || "").toLowerCase().includes(q) ||
        (r.unitId || "").toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });

    if (sort.key) {
      list = [...list].sort((a, b) => {
        const va = a[sort.key] ?? "";
        const vb = b[sort.key] ?? "";
        if (typeof va === "number" && typeof vb === "number")
          return (va - vb) * sort.dir;
        return String(va).localeCompare(String(vb)) * sort.dir;
      });
    }

    return list;
  }, [issuedItems, query, status, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  const toggleSort = (key) => {
    setSort((prev) =>
      prev.key === key ? { key, dir: -prev.dir } : { key, dir: 1 }
    );
  };

  const handleExport = () => {
    exportToCsv(
      `issued-items-${new Date().toISOString().slice(0, 10)}`,
      CSV_COLUMNS,
      filtered
    );
  };

  const handleConfirmReturn = async (issueId, returnDateISO, condition = "Good") => {
    const result = await returnUnit(issueId, condition, returnDateISO);
    if (result.success) {
      toast.success("Item returned to inventory successfully");
      
      // ⭐ Check if QR data was returned
      if (result.qr_data) {
        let qr = result.qr_data;
        if (typeof qr === "string") {
          try {
            qr = JSON.parse(qr);
          } catch {
            // keep as-is
          }
        }
        // Find the unit details to show in QR modal
        const unit = stock.find(s => s.refNo === qr?.ref_no || s.id === qr?.ref_no);
        const unitId = qr?.unit_id || unit?.id;

        let cycleCount = 1;
        if (getUnitHistory && unitId) {
          try {
            const historyData = await getUnitHistory(unitId);
            cycleCount = historyData?.history?.length || 1;
          } catch (e) {
            console.error("Failed to fetch unit history for cycle count", e);
          }
        }

        setQrData({
          unitId: unitId,
          refNo: qr?.ref_no || unit?.refNo,
          productName: unit?.product || unit?.productName || "Product",
          location: unit?.freshLocation || unit?.location || "—",
          returnDate: returnDateISO ? formatDate(returnDateISO) : formatDate(new Date()),
          qrCode: qr,
          lotNo: returnItem?.lotNo || qr?.lot_no || "—",
          lastStudent: returnItem?.student || returnItem?.studentName || "—",
          cycleCount: cycleCount,
        });
        setQrModalOpen(true);
      }
      
      // Close return modal
      setReturnItem(null);
      setPage(1);
      return result;
    } else {
      toast.error(result.message || "Failed to return item");
      return result;
    }
  };

  const handleCondemn = async (issueId, returnDate, reason) => {
    const result = await condemnUnit(issueId, reason || "Damaged");
    if (result.success) {
      toast.success(`Item condemned: ${reason || "Discarded"}`);
      setReturnItem(null);
      setPage(1);
    } else {
      toast.error(result.message || "Failed to condemn item");
    }
  };

  const handleExchange = async (issueId, returnDate, newBatchNo) => {
    const result = await exchangeWithVendor(issueId, returnDate, newBatchNo);
    if (result.success) {
      toast.success(`Item exchanged with vendor. New batch: ${newBatchNo}`);
      setReturnItem(null);
      setPage(1);
    } else {
      toast.error(result.message || "Failed to exchange item with vendor");
    }
  };

  const handleIssueNew = async ({ studentId, refNo, lotId, qty, quantity, unitIds, stockType, issueDate }) => {
    const student = students.find((s) => s.id === studentId);
    if (!student) {
      toast.error("Student not found");
      return;
    }

    const issueQty = Math.max(1, parseInt(quantity ?? qty ?? 1, 10) || 1);
    const effectiveIssueDate = issueDate || new Date().toLocaleDateString("en-CA");

    let result;
    if (stockType === "returned" || (!lotId && unitIds?.length > 0)) {
      result = await issueReturnedUnit({
        studentId,
        unitSerial: unitIds[0],
        issueDate: effectiveIssueDate,
      });
    } else {
      if (!lotId) {
        toast.error("Please select a lot to issue from");
        return;
      }
      if (issueQty > 1) {
        result = await issueBulkUnits({
          studentId,
          refNo,
          lotId,
          quantity: issueQty,
          issueDate: effectiveIssueDate,
        });
      } else {
        result = await issueFreshUnit({
          studentId,
          refNo,
          lotId,
          quantity: 1,
          issueDate: effectiveIssueDate,
        });
      }
    }

    if (result.success) {
      toast.success(
        issueQty > 1
          ? `Issued ${issueQty} units to ${student?.name || studentId}`
          : `Issued to ${student?.name || studentId}`
      );
      setIssueModalOpen(false);
      setPage(1);
    } else {
      toast.error(result.message || "Failed to issue item");
    }
  };

  const openIssueModal = () => {
    console.log("🔍 Opening Issue Modal");
    setIssueModalOpen(true);
  };

  const columns = [
    { key: "issueId", label: "Issue ID", align: "left" },
    { key: "student", label: "Student", align: "left" },
    { key: "studentId", label: "Student ID", align: "left" },
    { key: "product", label: "Product", align: "left" },
    { key: "lotNo", label: "Lot No", align: "left" },
    { key: "refNo", label: "Ref No", align: "left" },
    { key: "qty", label: "Qty", align: "center" },
    { key: "date", label: "Date", align: "left" },
    { key: "status", label: "Status", align: "center" },
  ];

  return (
    <>
      <DashboardHeader title="Issued Items" onMenuClick={onMenuClick} />

      <main className="issued">
        <div className="issued__toolbar">
          <div className="issued__filters">
            <div className="issued__search">
              <Search size={14} strokeWidth={2.2} />
              <input
                type="text"
                placeholder="Search by student, product, or ID..."
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && query.trim()) {
                    let val = query.trim();
                    if (val.includes("/unit-history/")) {
                      val = val.split("/unit-history/").pop().split("?")[0].split("#")[0];
                    } else if (val.includes("/scan/")) {
                      val = val.split("/scan/").pop().split("?")[0].split("#")[0];
                    }
                    if (val) {
                      navigate(`/unit-history/${encodeURIComponent(val)}`);
                    }
                  }
                }}
              />
            </div>

            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="Active">Active</option>
              <option value="Vendor Exchange">Vendor Exchange</option>
              <option value="Returned">Returned</option>
              <option value="Condemned">Condemned</option>
              <option value="All Status">All Status</option>
            </select>
          </div>

          <div className="issued__actions">
            <button className="issued__btn" onClick={handleExport}>
              <Download size={15} strokeWidth={2.2} />
              Export
            </button>
            {canWrite && (
              <button
                className="issued__btn issued__btn--primary"
                onClick={openIssueModal}
              >
                <Plus size={15} strokeWidth={2.4} />
                Issue Item
              </button>
            )}
          </div>
        </div>

        <section className="card issued__card">
          <div className="issued__scroll">
            <table className="issued__table">
              <thead>
                <tr>
                  {columns.map((c) => (
                    <th
                      key={c.key}
                      className={c.align === "center" ? "issued__th--center" : c.align === "right" ? "issued__th--right" : ""}
                    >
                      <button
                        className={`issued__sort ${c.align === "center" ? "issued__sort--center" : c.align === "right" ? "issued__sort--right" : ""}`}
                        onClick={() => toggleSort(c.key)}
                      >
                        {c.label}
                        <ArrowUpDown size={11} strokeWidth={2.5} />
                      </button>
                    </th>
                  ))}
                  <th className="issued__actions-head">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.length === 0 && (
                  <tr>
                    <td colSpan={columns.length + 1} className="issued__empty">
                      No issued items match your search or filter.
                    </td>
                  </tr>
                )}

                {pageRows.map((row) => (
                  <tr key={row.issueId || row.id}>
                    <td className="issued__mono">{row.issueId || row.id}</td>
                    <td className="issued__strong">{row.student || row.studentName}</td>
                    <td className="issued__mono">{row.studentId}</td>
                    <td>{row.product || row.productName}</td>
                    <td className="issued__mono">{row.lotNo}</td>
                    <td className="issued__mono">
                      <Link to={`/unit-history/${encodeURIComponent(row.unitId || row.inventoryId || row.refNo)}`} 
                            style={{ color: "#2563EB", textDecoration: "none" }}
                            title="View Unit History">
                        {row.refNo}
                      </Link>
                    </td>
                    <td className="issued__td--center stock__qty">{row.qty ?? row.quantity}</td>
                    <td>{formatDate(row.date || row.issuedDate || row.issueDate)}</td>
                    <td className="issued__td--center">
                      {row.status?.toLowerCase() === "vendor exchange" ? (
                        <span className="status-pill" style={{ background: "rgba(139, 92, 246, 0.18)", color: "#A78BFA", fontWeight: "600" }}>
                          🔄 Vendor Exchange
                        </span>
                      ) : row.status?.toLowerCase() === "returned" ? (
                        <span className="status-pill status-pill--returned">✅ Returned</span>
                      ) : row.status?.toLowerCase() === "condemned" ? (
                        <span className="status-pill status-pill--condemned">🗑️ Condemned</span>
                      ) : (
                        <span className="status-pill status-pill--active">Active</span>
                      )}
                    </td>
                    <td className="issued__td--actions">
                      <div className="issued__row-actions">
                        <button
                          className="issued__icon-btn"
                          onClick={() => setDetailItem(row)}
                          aria-label={`View ${row.issueId}`}
                          title="View details"
                        >
                          <Eye size={16} strokeWidth={2} />
                        </button>
                        {canWrite && (row.status?.toLowerCase() === "active" || row.status?.toLowerCase() === "issued" || !row.status) && (
                          <button
                            className="issued__icon-btn"
                            onClick={() => setReturnItem(row)}
                            aria-label={`Return ${row.issueId}`}
                            title="Return item"
                          >
                            <RotateCcw size={15} strokeWidth={2} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination
            page={currentPage}
            totalPages={totalPages}
            totalItems={filtered.length}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(newSize) => {
              setPageSize(newSize);
              setPage(1);
            }}
          />
        </section>
      </main>

      {detailItem && (
        <IssueDetailsModal
          item={detailItem}
          onClose={() => setDetailItem(null)}
        />
      )}

      {returnItem && (
        <ReturnItemModal
          item={returnItem}
          onClose={() => setReturnItem(null)}
          onConfirm={handleConfirmReturn}
          onCondemn={handleCondemn}
          onExchange={handleExchange}
          isReturning={qrModalOpen}
        />
      )}

      {issueModalOpen && (
        <IssueItemModal
          onClose={() => setIssueModalOpen(false)}
          onConfirm={handleIssueNew}
        />
      )}

      {/* ⭐ QR Code Display Modal */}
      {qrModalOpen && qrData && (
        <QRCodeDisplayModal
          isOpen={qrModalOpen}
          onClose={() => {
            setQrModalOpen(false);
            setQrData(null);
            setReturnItem(null);
            setPage(1);
          }}
          unitId={qrData.unitId}
          refNo={qrData.refNo}
          productName={qrData.productName}
          location={qrData.location}
          returnDate={qrData.returnDate}
          lotNo={qrData.lotNo}
          lastStudent={qrData.lastStudent}
          cycleCount={qrData.cycleCount}
        />
      )}
    </>
  );
}
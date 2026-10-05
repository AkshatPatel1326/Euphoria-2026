import React, { useState, useEffect, useRef, useCallback } from "react";
import * as XLSX from "xlsx";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Building2,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RefreshCw,
  Download,
  Check,
  Copy,
  Search,
  Loader2,
  FileDown,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Info,
  Eye,
  QrCode,
} from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import { toast } from "sonner";

interface AdminSponsoredPassesTabProps {
  isAdmin: boolean;
}

interface ExcelRowItem {
  rowNumber: number;
  name: string;
  email: string;
  contactNumber: string;
  cleanPhone: string;
  status: "VALID" | "INVALID" | "DUPLICATE";
  errors: string[];
  existingPass?: {
    orderId: string;
    ticketNumber?: string | null;
    orderSource: string;
  };
}

interface ExcelValidationResult {
  success: boolean;
  totalRows: number;
  validCount: number;
  invalidCount: number;
  duplicateCount: number;
  canIssue: boolean;
  columnsDetected: {
    nameColumn: string | null;
    emailColumn: string | null;
    contactNumberColumn: string | null;
  };
  missingColumns?: string[];
  rows: ExcelRowItem[];
  rowErrors: Array<{
    rowNumber: number;
    name?: string;
    reason: string;
  }>;
}

interface SponsoredIssuanceResult {
  totalRows: number;
  successfullyIssued: number;
  failed: number;
  duplicates: number;
  issuedPasses: Array<{
    rowNumber: number;
    name: string;
    email: string;
    phone: string;
    orderId: string;
    ticketNumber: string;
    qrStatus: "READY";
    deliveryStatus: "SIMULATED" | "SENT" | "FAILED";
  }>;
  failedRows: Array<{
    rowNumber: number;
    name: string;
    reason: string;
  }>;
  duplicateRows: Array<{
    rowNumber: number;
    name: string;
    reason: string;
    existingOrderId?: string;
    existingTicketNumber?: string | null;
  }>;
}

export function AdminSponsoredPassesTab({ isAdmin }: AdminSponsoredPassesTabProps) {
  if (!isAdmin) {
    return (
      <div className="p-8 text-center text-sm text-white/60">
        Access Denied: Sponsored / Barter pass issuance is strictly reserved for administrators.
      </div>
    );
  }

  // Active view: "upload" | "results" | "history"
  const [activeSubView, setActiveSubView] = useState<"upload" | "results" | "history">("upload");

  // File & Validation state
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileBase64, setFileBase64] = useState<string | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<ExcelValidationResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Issuance state
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isIssuing, setIsIssuing] = useState(false);
  const [issuanceResult, setIssuanceResult] = useState<SponsoredIssuanceResult | null>(null);

  // History & Search state
  const [historySearch, setHistorySearch] = useState("");
  const [historyPage, setHistoryPage] = useState(1);
  const [historyData, setHistoryData] = useState<{
    items: any[];
    total: number;
    totalPages: number;
  }>({ items: [], total: 0, totalPages: 1 });
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  // Copy helper
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    toast.success("Copied to clipboard");
    setTimeout(() => setCopiedId(null), 2000);
  };

  // QR View state
  const [viewingQrHolder, setViewingQrHolder] = useState<{
    id: string;
    fullName: string;
    ticketNumber: string | null;
    orderId: string;
  } | null>(null);
  const [viewQrDataUrl, setViewQrDataUrl] = useState<string | null>(null);
  const [isLoadingViewQr, setIsLoadingViewQr] = useState(false);

  // Download Sample Excel Template
  const handleDownloadSampleTemplate = () => {
    const wsData = [
      ["Name", "Email", "Contact Number"],
      ["Acme Sponsor Rep", "acme.rep@example.com", "9876543210"],
      ["Barter Partner Lead", "partner.lead@example.com", "9876543211"],
    ];
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(wsData);
    XLSX.utils.book_append_sheet(wb, ws, "Sponsored Passes");
    XLSX.writeFile(wb, "Euphoria_Sponsored_Pass_Template.xlsx");
    toast.success("Downloaded sample template: Euphoria_Sponsored_Pass_Template.xlsx");
  };

  // Handle File Selection
  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setValidationResult(null);
    setIssuanceResult(null);
    setIsValidating(true);

    try {
      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const base64 = (evt.target?.result as string) || "";
          setFileBase64(base64);

          // Submit to backend validation
          const res = await apiPost<{ status: string; data: ExcelValidationResult }>(
            "/api/admin/sponsored-passes/validate",
            { fileBase64: base64 }
          );

          if (res.data) {
            setValidationResult(res.data);
            if (res.data.missingColumns && res.data.missingColumns.length > 0) {
              toast.error(
                `Missing required columns: ${res.data.missingColumns.join(", ")}`
              );
            } else if (res.data.invalidCount > 0) {
              toast.warning(
                `Validation complete: ${res.data.validCount} valid, ${res.data.invalidCount} invalid, ${res.data.duplicateCount} duplicate`
              );
            } else if (res.data.duplicateCount > 0) {
              toast.info(
                `Validation complete: ${res.data.validCount} valid, ${res.data.duplicateCount} duplicate`
              );
            } else {
              toast.success(`Excel file valid: All ${res.data.validCount} rows are ready for issuance`);
            }
          }
        } catch (err: any) {
          toast.error(err.message || "Failed to validate Excel file");
        } finally {
          setIsValidating(false);
        }
      };
      reader.readAsDataURL(file);
    } catch (err: any) {
      toast.error(err.message || "Failed to read Excel file");
      setIsValidating(false);
    }
  };

  // Reset uploaded file
  const handleResetFile = () => {
    setFileName(null);
    setFileBase64(null);
    setValidationResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  // Confirm and Execute Issuance
  const handleConfirmIssuance = async () => {
    if (!validationResult) return;

    // Filter to valid rows that are not duplicates
    const rowsToIssue = validationResult.rows
      .filter((r) => r.status === "VALID")
      .map((r) => ({
        name: r.name,
        email: r.email,
        contactNumber: r.contactNumber,
        rowNumber: r.rowNumber,
      }));

    if (rowsToIssue.length === 0) {
      toast.error("No valid non-duplicate rows available to issue.");
      setIsConfirmOpen(false);
      return;
    }

    setIsIssuing(true);
    try {
      const res = await apiPost<{ status: string; data: SponsoredIssuanceResult }>(
        "/api/admin/sponsored-passes/issue",
        { rows: rowsToIssue }
      );

      if (res.data) {
        setIssuanceResult(res.data);
        setIsConfirmOpen(false);
        setActiveSubView("results");
        toast.success(
          `Successfully issued ${res.data.successfullyIssued} sponsored pass(es)!`
        );
        fetchHistory(); // Refresh history table
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to issue sponsored passes");
    } finally {
      setIsIssuing(false);
    }
  };

  // Fetch History of Issued Passes
  const fetchHistory = useCallback(async () => {
    setIsLoadingHistory(true);
    try {
      const queryParams = new URLSearchParams();
      queryParams.set("page", String(historyPage));
      queryParams.set("limit", "15");
      if (historySearch.trim()) {
        queryParams.set("search", historySearch.trim());
      }

      const res = await apiGet<{ status: string; data: any }>(
        `/api/admin/sponsored-passes?${queryParams.toString()}`
      );

      if (res.data) {
        setHistoryData(res.data);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to load issued sponsored passes");
    } finally {
      setIsLoadingHistory(false);
    }
  }, [historyPage, historySearch]);

  // View QR for a sponsored pass holder
  const handleViewQr = async (holder: {
    id: string;
    fullName: string;
    ticketNumber: string | null;
    orderId: string;
  }) => {
    setViewingQrHolder(holder);
    setViewQrDataUrl(null);
    setIsLoadingViewQr(true);
    try {
      const res = await apiGet<{
        status: string;
        data: { qrDataUrl: string; ticketNumber: string };
      }>(`/admin/pass-holders/${holder.id}/qr`);
      setViewQrDataUrl(res.data.qrDataUrl);
    } catch (err: any) {
      toast.error(err.message || "Failed to load QR for this pass holder");
    } finally {
      setIsLoadingViewQr(false);
    }
  };

  // Download QR as PNG
  const handleDownloadQr = (dataUrl: string, ticketNumber: string | null, orderId: string) => {
    const filename = ticketNumber
      ? `${ticketNumber}-QR.png`
      : `${orderId}-QR.png`;
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = filename;
    link.click();
  };

  useEffect(() => {
    if (activeSubView === "history") {
      fetchHistory();
    }
  }, [activeSubView, fetchHistory]);

  // Export Results to CSV
  const handleExportResultsCsv = () => {
    if (!issuanceResult) return;

    const headers = ["Row", "Name", "Email", "Phone", "Order ID", "Ticket Number", "QR Status", "Delivery Status"];
    const rows = issuanceResult.issuedPasses.map((p) => [
      p.rowNumber,
      `"${p.name.replace(/"/g, '""')}"`,
      `"${p.email.replace(/"/g, '""')}"`,
      `"${p.phone}"`,
      p.orderId,
      p.ticketNumber,
      p.qrStatus,
      p.deliveryStatus,
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Euphoria_Sponsored_Passes_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("Exported results to CSV");
  };

  return (
    <div className="space-y-6">
      {/* Top Header Card */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border border-amber-500/20 backdrop-blur-md">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <div className="p-2 rounded-lg bg-amber-500/20 text-amber-400">
              <Building2 className="size-5" />
            </div>
            <h2 className="text-xl font-bold tracking-tight text-white">
              Sponsored & Barter Passes
            </h2>
          </div>
          <p className="text-sm text-white/60 max-w-2xl">
            Issue official Festival Passes to sponsors, partners, and barter companies using Excel. Unique Order IDs (
            <code className="text-amber-300 font-mono text-xs">EUPH-2026-BTR-XXXXXX</code>), ticket numbers, and secure QR identities are generated internally.
          </p>
        </div>

        {/* View Switcher Buttons */}
        <div className="flex items-center gap-2">
          <Button
            variant={activeSubView === "upload" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveSubView("upload")}
            className={activeSubView === "upload" ? "bg-amber-500 text-black font-semibold hover:bg-amber-400" : "border-white/10 text-white/70"}
          >
            <Upload className="size-3.5 mr-1.5" />
            Issue Passes
          </Button>

          {issuanceResult && (
            <Button
              variant={activeSubView === "results" ? "default" : "outline"}
              size="sm"
              onClick={() => setActiveSubView("results")}
              className={activeSubView === "results" ? "bg-emerald-500 text-black font-semibold hover:bg-emerald-400" : "border-white/10 text-white/70"}
            >
              <CheckCircle2 className="size-3.5 mr-1.5" />
              Latest Results
            </Button>
          )}

          <Button
            variant={activeSubView === "history" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveSubView("history")}
            className={activeSubView === "history" ? "bg-white/20 text-white font-semibold" : "border-white/10 text-white/70"}
          >
            <ShieldCheck className="size-3.5 mr-1.5" />
            Issued Passes
          </Button>
        </div>
      </div>

      {/* SUBVIEW 1: UPLOAD & VALIDATE */}
      {activeSubView === "upload" && (
        <div className="space-y-6">
          {/* Upload Dropzone Card */}
          <Card className="border-white/10 bg-black/40 backdrop-blur-md">
            <CardContent className="p-6">
              <div className="flex flex-col md:flex-row items-center justify-between gap-4 pb-6 border-b border-white/10">
                <div>
                  <h3 className="text-base font-semibold text-white">Upload Sponsor Excel Spreadsheet</h3>
                  <p className="text-xs text-white/50 mt-1">
                    Accepted columns: <span className="text-amber-300 font-medium">Name</span>,{" "}
                    <span className="text-amber-300 font-medium">Email</span>,{" "}
                    <span className="text-amber-300 font-medium">Contact Number</span> (.xlsx, .xls, or .csv)
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleDownloadSampleTemplate}
                  className="border-amber-500/30 text-amber-300 hover:bg-amber-500/10 text-xs"
                >
                  <FileDown className="size-3.5 mr-1.5" />
                  Download Sample Template
                </Button>
              </div>

              {/* Drag & Drop Area */}
              <div className="mt-6 flex flex-col items-center justify-center p-8 border-2 border-dashed border-white/20 rounded-xl bg-white/[0.02] hover:bg-white/[0.04] transition-colors cursor-pointer text-center relative">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx, .xls, .csv"
                  onChange={handleFileChange}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  disabled={isValidating}
                />
                <div className="p-4 rounded-full bg-amber-500/10 text-amber-400 mb-3">
                  <FileSpreadsheet className="size-8" />
                </div>
                <h4 className="text-sm font-medium text-white mb-1">
                  {fileName ? fileName : "Choose or drag and drop your Excel file here"}
                </h4>
                <p className="text-xs text-white/50 max-w-sm mb-4">
                  File will be strictly validated for formatting, contact numbers, and duplicates before any pass is created.
                </p>

                {fileName ? (
                  <div className="flex items-center gap-3">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleResetFile();
                      }}
                      className="border-white/10 text-white/70 hover:text-white text-xs"
                    >
                      Clear File
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    className="bg-amber-500 text-black font-semibold hover:bg-amber-400 text-xs"
                  >
                    Select File
                  </Button>
                )}
              </div>

              {isValidating && (
                <div className="flex items-center justify-center gap-2 mt-4 text-xs text-amber-400">
                  <Loader2 className="size-4 animate-spin" />
                  Validating spreadsheet rows and checking database duplicate protection...
                </div>
              )}
            </CardContent>
          </Card>

          {/* Validation Preview Card */}
          {validationResult && (
            <Card className="border-white/10 bg-black/40 backdrop-blur-md">
              <CardContent className="p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h3 className="text-base font-semibold text-white">Pre-Issuance Validation Summary</h3>
                    <p className="text-xs text-white/50 mt-1">
                      Detected Columns: Name ({validationResult.columnsDetected.nameColumn || "Missing"}), Email ({validationResult.columnsDetected.emailColumn || "Missing"}), Contact ({validationResult.columnsDetected.contactNumberColumn || "Missing"})
                    </p>
                  </div>

                  {/* Issuance Action Button */}
                  <Button
                    onClick={() => setIsConfirmOpen(true)}
                    disabled={validationResult.validCount === 0 || isIssuing}
                    className="bg-emerald-500 hover:bg-emerald-400 text-black font-bold shadow-lg shadow-emerald-500/20 text-xs px-4"
                  >
                    <CheckCircle2 className="size-4 mr-1.5" />
                    Confirm & Issue {validationResult.validCount} Pass{validationResult.validCount !== 1 ? "es" : ""}
                  </Button>
                </div>

                {/* Counters Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10">
                    <span className="text-xs text-white/50 block font-medium">Total Rows</span>
                    <span className="text-2xl font-bold text-white mt-1 block">
                      {validationResult.totalRows}
                    </span>
                  </div>

                  <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                    <span className="text-xs text-emerald-400 block font-medium">Valid for Issuance</span>
                    <span className="text-2xl font-bold text-emerald-300 mt-1 block">
                      {validationResult.validCount}
                    </span>
                  </div>

                  <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20">
                    <span className="text-xs text-rose-400 block font-medium">Invalid Rows</span>
                    <span className="text-2xl font-bold text-rose-300 mt-1 block">
                      {validationResult.invalidCount}
                    </span>
                  </div>

                  <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20">
                    <span className="text-xs text-amber-400 block font-medium">Duplicates Detected</span>
                    <span className="text-2xl font-bold text-amber-300 mt-1 block">
                      {validationResult.duplicateCount}
                    </span>
                  </div>
                </div>

                {/* Notice on Invalid / Duplicate rows */}
                {validationResult.invalidCount > 0 && (
                  <div className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-start gap-2.5 text-xs text-rose-300">
                    <AlertTriangle className="size-4 shrink-0 text-rose-400 mt-0.5" />
                    <div>
                      <span className="font-semibold block">Attention: Invalid rows detected</span>
                      <span>
                        The system will NOT issue passes for invalid rows. You can correct the Excel file and re-upload, or proceed to issue only the {validationResult.validCount} valid recipient(s).
                      </span>
                    </div>
                  </div>
                )}

                {validationResult.duplicateCount > 0 && (
                  <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-start gap-2.5 text-xs text-amber-300">
                    <Info className="size-4 shrink-0 text-amber-400 mt-0.5" />
                    <div>
                      <span className="font-semibold block">Duplicate Protection Active</span>
                      <span>
                        {validationResult.duplicateCount} row(s) match existing confirmed passes or appear multiple times in the file. Existing passes will remain untouched.
                      </span>
                    </div>
                  </div>
                )}

                {/* Row-Level Preview Table */}
                <div className="rounded-xl border border-white/10 overflow-hidden">
                  <div className="max-h-[380px] overflow-y-auto">
                    <Table>
                      <TableHeader className="bg-white/[0.02] sticky top-0 backdrop-blur-md">
                        <TableRow className="border-white/10 hover:bg-transparent">
                          <TableHead className="text-white/60 text-xs w-16">Row</TableHead>
                          <TableHead className="text-white/60 text-xs">Name</TableHead>
                          <TableHead className="text-white/60 text-xs">Email</TableHead>
                          <TableHead className="text-white/60 text-xs">Contact Number</TableHead>
                          <TableHead className="text-white/60 text-xs w-28">Status</TableHead>
                          <TableHead className="text-white/60 text-xs">Validation Notes / Errors</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {validationResult.rows.map((row) => (
                          <TableRow
                            key={row.rowNumber}
                            className={`border-white/5 text-xs ${
                              row.status === "INVALID"
                                ? "bg-rose-500/[0.04] hover:bg-rose-500/[0.08]"
                                : row.status === "DUPLICATE"
                                ? "bg-amber-500/[0.04] hover:bg-amber-500/[0.08]"
                                : "hover:bg-white/[0.02]"
                            }`}
                          >
                            <TableCell className="font-mono text-white/50">
                              #{row.rowNumber}
                            </TableCell>
                            <TableCell className="font-medium text-white">
                              {row.name || <span className="text-rose-400 italic">Missing Name</span>}
                            </TableCell>
                            <TableCell className="text-white/80">
                              {row.email || <span className="text-rose-400 italic">Missing Email</span>}
                            </TableCell>
                            <TableCell className="font-mono text-white/80">
                              {row.contactNumber || <span className="text-rose-400 italic">Missing Contact</span>}
                            </TableCell>
                            <TableCell>
                              {row.status === "VALID" && (
                                <Badge variant="outline" className="bg-emerald-500/10 border-emerald-500/30 text-emerald-400">
                                  Valid
                                </Badge>
                              )}
                              {row.status === "INVALID" && (
                                <Badge variant="outline" className="bg-rose-500/10 border-rose-500/30 text-rose-400">
                                  Invalid
                                </Badge>
                              )}
                              {row.status === "DUPLICATE" && (
                                <Badge variant="outline" className="bg-amber-500/10 border-amber-500/30 text-amber-400">
                                  Duplicate
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-xs">
                              {row.errors.length > 0 ? (
                                <span className={row.status === "INVALID" ? "text-rose-400" : "text-amber-400"}>
                                  {row.errors.join("; ")}
                                </span>
                              ) : (
                                <span className="text-emerald-400">Ready for issuance</span>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* SUBVIEW 2: LATEST ISSUANCE RESULTS */}
      {activeSubView === "results" && issuanceResult && (
        <Card className="border-white/10 bg-black/40 backdrop-blur-md">
          <CardContent className="p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-white">Sponsored Pass Issuance Results</h3>
                <p className="text-xs text-white/50 mt-1">
                  Passes have been created with confirmed status and unique QR credentials.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  onClick={handleExportResultsCsv}
                  size="sm"
                  className="bg-amber-500 hover:bg-amber-400 text-black font-semibold text-xs"
                >
                  <Download className="size-3.5 mr-1.5" />
                  Download Results CSV
                </Button>
                <Button
                  onClick={() => {
                    handleResetFile();
                    setActiveSubView("upload");
                  }}
                  variant="outline"
                  size="sm"
                  className="border-white/10 text-white/70 hover:text-white text-xs"
                >
                  Issue More Passes
                </Button>
              </div>
            </div>

            {/* Results Counters */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10">
                <span className="text-xs text-white/50 block font-medium">Total Processed</span>
                <span className="text-2xl font-bold text-white mt-1 block">
                  {issuanceResult.totalRows}
                </span>
              </div>

              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                <span className="text-xs text-emerald-400 block font-medium">Successfully Issued</span>
                <span className="text-2xl font-bold text-emerald-300 mt-1 block">
                  {issuanceResult.successfullyIssued}
                </span>
              </div>

              <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/20">
                <span className="text-xs text-rose-400 block font-medium">Failed</span>
                <span className="text-2xl font-bold text-rose-300 mt-1 block">
                  {issuanceResult.failed}
                </span>
              </div>

              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20">
                <span className="text-xs text-amber-400 block font-medium">Duplicates Skipped</span>
                <span className="text-2xl font-bold text-amber-300 mt-1 block">
                  {issuanceResult.duplicates}
                </span>
              </div>
            </div>

            {/* Table of Issued Passes */}
            <div className="space-y-3">
              <h4 className="text-sm font-semibold text-white">Issued Passes ({issuanceResult.issuedPasses.length})</h4>
              <div className="rounded-xl border border-white/10 overflow-hidden">
                <div className="max-h-[350px] overflow-y-auto">
                  <Table>
                    <TableHeader className="bg-white/[0.02] sticky top-0 backdrop-blur-md">
                      <TableRow className="border-white/10">
                        <TableHead className="text-white/60 text-xs">Name</TableHead>
                        <TableHead className="text-white/60 text-xs">Email</TableHead>
                        <TableHead className="text-white/60 text-xs">Order ID</TableHead>
                        <TableHead className="text-white/60 text-xs">Ticket Number</TableHead>
                        <TableHead className="text-white/60 text-xs">QR Status</TableHead>
                        <TableHead className="text-white/60 text-xs">Email Delivery</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {issuanceResult.issuedPasses.map((p) => (
                        <TableRow key={p.orderId} className="border-white/5 hover:bg-white/[0.02] text-xs">
                          <TableCell className="font-medium text-white">{p.name}</TableCell>
                          <TableCell className="text-white/70">{p.email}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1.5 font-mono text-amber-300">
                              <span>{p.orderId}</span>
                              <button
                                onClick={() => copyToClipboard(p.orderId, p.orderId)}
                                className="text-white/30 hover:text-white transition-colors"
                              >
                                {copiedId === p.orderId ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />}
                              </button>
                            </div>
                          </TableCell>
                          <TableCell className="font-mono text-white/80">{p.ticketNumber}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className="bg-emerald-500/10 border-emerald-500/30 text-emerald-400">
                              READY
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              className={
                                p.deliveryStatus === "SENT"
                                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                                  : "bg-purple-500/10 border-purple-500/30 text-purple-300"
                              }
                            >
                              {p.deliveryStatus === "SIMULATED" ? "SIMULATED (DEV)" : p.deliveryStatus}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </div>

            {/* Skipped / Duplicate Rows if any */}
            {issuanceResult.duplicateRows.length > 0 && (
              <div className="space-y-3">
                <h4 className="text-sm font-semibold text-amber-300">Skipped Duplicates ({issuanceResult.duplicateRows.length})</h4>
                <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.02] p-4 text-xs space-y-2">
                  {issuanceResult.duplicateRows.map((d, i) => (
                    <div key={i} className="flex items-center justify-between text-white/70">
                      <span>Row #{d.rowNumber}: <strong className="text-white">{d.name}</strong></span>
                      <span className="text-amber-400 font-mono">{d.reason}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* SUBVIEW 3: HISTORICAL ISSUED PASSES */}
      {activeSubView === "history" && (
        <Card className="border-white/10 bg-black/40 backdrop-blur-md">
          <CardContent className="p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-white">All Issued Sponsored & Barter Passes</h3>
                <p className="text-xs text-white/50 mt-1">
                  Total of {historyData.total} sponsored passes confirmed in database.
                </p>
              </div>

              {/* Search Bar */}
              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-white/40" />
                <Input
                  value={historySearch}
                  onChange={(e) => {
                    setHistorySearch(e.target.value);
                    setHistoryPage(1);
                  }}
                  placeholder="Search Order ID, Name, Ticket..."
                  className="pl-9 bg-white/[0.03] border-white/10 text-xs text-white"
                />
              </div>
            </div>

            {/* Table */}
            <div className="rounded-xl border border-white/10 overflow-hidden">
              <Table>
                <TableHeader className="bg-white/[0.02]">
                  <TableRow className="border-white/10">
                    <TableHead className="text-white/60 text-xs">Order ID</TableHead>
                    <TableHead className="text-white/60 text-xs">Recipient Name</TableHead>
                    <TableHead className="text-white/60 text-xs">Email</TableHead>
                    <TableHead className="text-white/60 text-xs">Contact Number</TableHead>
                    <TableHead className="text-white/60 text-xs">Ticket Number</TableHead>
                    <TableHead className="text-white/60 text-xs">Gate Entries</TableHead>
                    <TableHead className="text-white/60 text-xs">Created At</TableHead>
                    <TableHead className="text-white/60 text-xs text-right pr-3">QR</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoadingHistory ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-8 text-white/50 text-xs">
                        <Loader2 className="size-4 animate-spin inline-block mr-2" />
                        Loading sponsored passes...
                      </TableCell>
                    </TableRow>
                  ) : historyData.items.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} className="text-center py-8 text-white/50 text-xs">
                        No sponsored passes found.
                      </TableCell>
                    </TableRow>
                  ) : (
                    historyData.items.map((purchase) => {
                      const holder = purchase.holders?.[0];
                      const entriesCount = holder?.entries?.length || 0;
                      return (
                        <TableRow key={purchase.id} className="border-white/5 hover:bg-white/[0.02] text-xs">
                          <TableCell className="font-mono text-amber-300 font-semibold">
                            {purchase.passNumber}
                          </TableCell>
                          <TableCell className="font-medium text-white">{purchase.fullName}</TableCell>
                          <TableCell className="text-white/70">{purchase.email}</TableCell>
                          <TableCell className="font-mono text-white/70">{purchase.phone}</TableCell>
                          <TableCell className="font-mono text-white/80">
                            {holder?.ticketNumber || "—"}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className={entriesCount > 0 ? "bg-cyan-500/10 border-cyan-500/30 text-cyan-300" : "bg-white/[0.05] border-white/10 text-white/50"}>
                              {entriesCount} Day{entriesCount !== 1 ? "s" : ""}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-white/50">
                            {new Date(purchase.createdAt).toLocaleDateString()}
                          </TableCell>
                          <TableCell className="text-right pr-3">
                            {holder?.id ? (
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() =>
                                    handleViewQr({
                                      id: holder.id,
                                      fullName: purchase.fullName,
                                      ticketNumber: holder.ticketNumber,
                                      orderId: purchase.passNumber,
                                    })
                                  }
                                  className="h-7 px-2 text-[11px] font-semibold text-white/60 hover:text-white hover:bg-white/10 gap-1 cursor-pointer"
                                  title="View QR code"
                                >
                                  <Eye className="size-3 text-cyan-400" />
                                  View
                                </Button>
                              </div>
                            ) : (
                              <span className="text-white/20 text-[11px]">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Pagination Controls */}
            {historyData.totalPages > 1 && (
              <div className="flex items-center justify-between pt-2">
                <span className="text-xs text-white/50">
                  Page {historyPage} of {historyData.totalPages} ({historyData.total} total)
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={historyPage <= 1}
                    onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                    className="border-white/10 text-white/70 text-xs h-8"
                  >
                    <ChevronLeft className="size-3.5" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={historyPage >= historyData.totalPages}
                    onClick={() => setHistoryPage((p) => p + 1)}
                    className="border-white/10 text-white/70 text-xs h-8"
                  >
                    <ChevronRight className="size-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* View QR Dialog */}
      <Dialog open={!!viewingQrHolder} onOpenChange={(open) => !open && setViewingQrHolder(null)}>
        <DialogContent className="sm:max-w-sm bg-[#0e0a1a] border border-white/10 text-white p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-white">
              <QrCode className="size-4 text-amber-400" />
              Sponsored Pass QR Code
            </DialogTitle>
            <DialogDescription className="text-xs text-white/50">
              Entry credential for {viewingQrHolder?.fullName}.
            </DialogDescription>
          </DialogHeader>

          {isLoadingViewQr ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2">
              <Loader2 className="size-8 animate-spin text-amber-400" />
              <span className="text-xs text-white/50">Rendering Pass QR...</span>
            </div>
          ) : viewQrDataUrl && viewingQrHolder ? (
            <div className="py-3 flex flex-col items-center space-y-3">
              <div className="p-3 bg-white rounded-xl shadow-2xl">
                <img
                  src={viewQrDataUrl}
                  alt={`QR for ${viewingQrHolder.fullName}`}
                  className="size-52 sm:size-60 object-contain"
                />
              </div>
              <div className="text-center space-y-1">
                <p className="font-extrabold text-sm text-white">{viewingQrHolder.fullName}</p>
                <p className="font-mono text-xs text-amber-300">
                  {viewingQrHolder.orderId}
                </p>
                {viewingQrHolder.ticketNumber && (
                  <p className="font-mono text-xs text-cyan-300">
                    {viewingQrHolder.ticketNumber}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-white/40">
              Failed to load QR code image.
            </div>
          )}

          <DialogFooter className="border-t border-white/10 pt-3 flex flex-col sm:flex-row gap-2">
            {viewQrDataUrl && viewingQrHolder && (
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  handleDownloadQr(
                    viewQrDataUrl,
                    viewingQrHolder.ticketNumber,
                    viewingQrHolder.orderId
                  )
                }
                className="flex-1 border-amber-500/30 hover:bg-amber-500/10 text-amber-300 text-xs h-9 gap-1.5 cursor-pointer"
              >
                <Download className="size-3.5" />
                Download QR
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => setViewingQrHolder(null)}
              className="flex-1 border-white/10 hover:bg-white/10 text-white text-xs h-9 cursor-pointer"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmation Modal */}
      <Dialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
        <DialogContent className="sm:max-w-md bg-neutral-900 border-white/10 text-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-white flex items-center gap-2">
              <ShieldCheck className="size-5 text-emerald-400" />
              Confirm Pass Issuance
            </DialogTitle>
            <DialogDescription className="text-xs text-white/60">
              You are about to issue official Festival Passes to {validationResult?.validCount} recipient(s).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs text-white/80">
            <div className="p-3 rounded-lg bg-white/[0.03] border border-white/10 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-white/50">Recipients to Issue:</span>
                <span className="font-bold text-emerald-400">{validationResult?.validCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/50">Skipped (Duplicates/Invalid):</span>
                <span className="font-mono text-amber-400">
                  {(validationResult?.invalidCount || 0) + (validationResult?.duplicateCount || 0)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/50">Order ID Format:</span>
                <span className="font-mono text-amber-300">EUPH-2026-BTR-XXXXXX</span>
              </div>
              <div className="flex justify-between">
                <span className="text-white/50">Status:</span>
                <span className="font-bold text-white">CONFIRMED (Admin-Issued)</span>
              </div>
            </div>

            <p className="text-white/50 text-[11px] leading-relaxed">
              Every issued recipient receives their own distinct Ticket Number and secure 64-hex QR token. The QR will be valid for entry at all festival gates across active Euphoria 2026 festival dates.
            </p>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsConfirmOpen(false)}
              className="border-white/10 text-white/70 hover:text-white text-xs"
              disabled={isIssuing}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleConfirmIssuance}
              disabled={isIssuing}
              className="bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs"
            >
              {isIssuing ? (
                <>
                  <Loader2 className="size-3.5 mr-1.5 animate-spin" />
                  Issuing Passes...
                </>
              ) : (
                `Confirm & Issue ${validationResult?.validCount} Pass(es)`
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

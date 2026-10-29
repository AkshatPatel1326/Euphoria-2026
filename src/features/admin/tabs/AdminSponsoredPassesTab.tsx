import React, { useState, useEffect, useRef, useCallback } from "react";
import * as XLSX from "xlsx";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { AdminPaginationControls } from "@/components/ui/pagination";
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
  Info,
  Eye,
  QrCode,
  History,
  RotateCw,
  Mail,
  Clock,
  Layers,
  Ban,
} from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import { getToken } from "@/lib/auth-store";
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

interface SponsoredJobSummary {
  id: string;
  status: "PENDING" | "PROCESSING" | "COMPLETED" | "COMPLETED_WITH_FAILURES" | "FAILED" | "CANCELLED" | string;
  fileName: string;
  totalRows: number;
  validRows?: number;
  validCount?: number;
  invalidRows?: number;
  invalidCount?: number;
  duplicateRows?: number;
  duplicateCount?: number;
  passesIssued?: number;
  issuedCount?: number;
  passFailures?: number;
  failedIssuanceCount?: number;
  cancelledCount?: number;
  emailsSent?: number;
  emailSentCount?: number;
  emailsAwaitingRetry?: number;
  emailRetryingCount?: number;
  emailsPermanentlyFailed?: number;
  emailFailedCount?: number;
  createdAt: string;
  startedAt?: string | null;
  completedAt?: string | null;
  lastError?: string | null;
  errorMessage?: string | null;
}

interface SponsoredJobItemRecord {
  id: string;
  rowNumber: number;
  name: string;
  email: string;
  contactNumber: string;
  cleanPhone?: string | null;
  validationStatus: "VALID" | "INVALID" | "DUPLICATE";
  issuanceStatus: "PENDING" | "ISSUED" | "FAILED" | "DUPLICATE" | "INVALID" | "CANCELLED" | string;
  passPurchaseId?: string | null;
  passHolderId?: string | null;
  orderId?: string | null;
  ticketNumber?: string | null;
  emailDeliveryStatus: "NOT_APPLICABLE" | "QUEUED" | "SENDING" | "SENT" | "RETRYING" | "FAILED" | "CANCELLED" | string;
  emailAttempts: number;
  lastError?: string | null;
  issuanceError?: string | null;
}

export function AdminSponsoredPassesTab({ isAdmin }: AdminSponsoredPassesTabProps) {
  if (!isAdmin) {
    return (
      <div className="p-8 text-center text-sm text-white/60">
        Access Denied: Sponsored / Barter pass issuance is strictly reserved for administrators.
      </div>
    );
  }

  // Active view: "upload" | "job-progress" | "jobs-history" | "history"
  const [activeSubView, setActiveSubView] = useState<"upload" | "job-progress" | "jobs-history" | "history">("upload");

  // File & Validation state
  const [fileName, setFileName] = useState<string | null>(null);
  const [fileBase64, setFileBase64] = useState<string | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<ExcelValidationResult | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Active Job state
  const [currentJob, setCurrentJob] = useState<SponsoredJobSummary | null>(null);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isStartingJob, setIsStartingJob] = useState(false);
  const [isResuming, setIsResuming] = useState(false);
  const [isRetryingEmails, setIsRetryingEmails] = useState(false);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [isCancellingJob, setIsCancellingJob] = useState(false);

  // Job items pagination & filter
  const [jobItemsData, setJobItemsData] = useState<{
    items: SponsoredJobItemRecord[];
    total: number;
    totalPages: number;
  }>({ items: [], total: 0, totalPages: 1 });
  const [jobItemPage, setJobItemPage] = useState(1);
  const [jobItemSearch, setJobItemSearch] = useState("");
  const [jobItemStatusFilter, setJobItemStatusFilter] = useState("ALL");
  const [isLoadingJobItems, setIsLoadingJobItems] = useState(false);

  // Jobs history list
  const [recentJobs, setRecentJobs] = useState<SponsoredJobSummary[]>([]);
  const [isLoadingJobsList, setIsLoadingJobsList] = useState(false);

  // Pass holders history & Search state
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

  // Fetch job items
  const fetchJobItems = useCallback(
    async (jobId: string, page = 1, search = "", statusFilter = "ALL") => {
      setIsLoadingJobItems(true);
      try {
        const q = new URLSearchParams();
        q.set("page", String(page));
        q.set("limit", "15");
        if (search.trim()) q.set("search", search.trim());
        if (statusFilter && statusFilter !== "ALL") q.set("status", statusFilter);

        const res = await apiGet<{
          status: string;
          data: { items: SponsoredJobItemRecord[]; total: number; totalPages: number };
        }>(`/api/admin/sponsored-passes/jobs/${jobId}/items?${q.toString()}`);

        if (res.data) {
          setJobItemsData(res.data);
        }
      } catch (err: any) {
        toast.error(err.message || "Failed to load job items");
      } finally {
        setIsLoadingJobItems(false);
      }
    },
    []
  );

  // Fetch jobs list
  const fetchRecentJobs = useCallback(async () => {
    setIsLoadingJobsList(true);
    try {
      const res = await apiGet<{ status: string; data: SponsoredJobSummary[] }>(
        "/api/admin/sponsored-passes/jobs?limit=15"
      );
      if (res.data) {
        setRecentJobs(res.data);
      }
    } catch {
      // silent catch for background list update
    } finally {
      setIsLoadingJobsList(false);
    }
  }, []);

  // Fetch pass holders history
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

  // Initial load check: if any job is currently active or recently inspected, load it automatically
  useEffect(() => {
    apiGet<{ status: string; data: SponsoredJobSummary[] }>("/api/admin/sponsored-passes/jobs?limit=15")
      .then(async (res) => {
        if (res.data && res.data.length > 0) {
          setRecentJobs(res.data);
          const activeJob = res.data.find(
            (j) => j.status === "PROCESSING" || j.status === "PENDING"
          );
          if (activeJob) {
            try {
              const fullRes = await apiGet<{ status: string; data: SponsoredJobSummary }>(
                `/api/admin/sponsored-passes/jobs/${activeJob.id}`
              );
              setCurrentJob(fullRes.data || activeJob);
            } catch {
              setCurrentJob(activeJob);
            }
            setActiveSubView("job-progress");
          } else {
            // Restore last inspected job if available in session storage
            const lastJobId = typeof window !== "undefined" ? sessionStorage.getItem("last_inspected_sponsored_job_id") : null;
            const targetJob = lastJobId ? res.data.find((j) => j.id === lastJobId) : null;
            if (targetJob) {
              try {
                const fullRes = await apiGet<{ status: string; data: SponsoredJobSummary }>(
                  `/api/admin/sponsored-passes/jobs/${targetJob.id}`
                );
                if (fullRes.data) {
                  setCurrentJob(fullRes.data);
                }
              } catch {
                setCurrentJob(targetJob);
              }
            }
          }
        }
      })
      .catch(() => {});
  }, []);

  // Active Job Polling
  useEffect(() => {
    if (!currentJob || (currentJob.status !== "PROCESSING" && currentJob.status !== "PENDING")) {
      return;
    }

    const interval = setInterval(async () => {
      try {
        const res = await apiGet<{ status: string; data: SponsoredJobSummary }>(
          `/api/admin/sponsored-passes/jobs/${currentJob.id}`
        );
        if (res.data) {
          const prevStatus = currentJob.status;
          setCurrentJob(res.data);

          if (res.data.status !== prevStatus) {
            const issued = res.data.passesIssued ?? res.data.issuedCount ?? 0;
            const failures = res.data.passFailures ?? res.data.failedIssuanceCount ?? 0;
            const err = res.data.lastError ?? res.data.errorMessage ?? "Unknown failure";
            if (res.data.status === "COMPLETED") {
              toast.success(`Job completed! All ${issued} pass(es) issued successfully.`);
              fetchRecentJobs();
              fetchHistory();
            } else if (res.data.status === "COMPLETED_WITH_FAILURES") {
              toast.warning(`Job finished with warnings: ${issued} issued, ${failures} failed.`);
              fetchRecentJobs();
              fetchHistory();
            } else if (res.data.status === "CANCELLED") {
              toast.info(`Job was cancelled. ${issued} pass(es) preserved.`);
              fetchRecentJobs();
              fetchHistory();
            } else if (res.data.status === "FAILED") {
              toast.error(`Job stopped with error: ${err}`);
              fetchRecentJobs();
            }
          }

          // Refresh current page of items while running
          fetchJobItems(res.data.id, jobItemPage, jobItemSearch, jobItemStatusFilter);
        }
      } catch {
        // network jitter, continue polling
      }
    }, 1500);

    return () => clearInterval(interval);
  }, [currentJob?.id, currentJob?.status, jobItemPage, jobItemSearch, jobItemStatusFilter, fetchJobItems, fetchRecentJobs, fetchHistory]);

  // When switching to job progress view or page/filter changes, fetch items
  useEffect(() => {
    if (activeSubView === "job-progress" && currentJob) {
      fetchJobItems(currentJob.id, jobItemPage, jobItemSearch, jobItemStatusFilter);
    }
  }, [activeSubView, currentJob?.id, jobItemPage, jobItemSearch, jobItemStatusFilter, fetchJobItems]);

  useEffect(() => {
    if (activeSubView === "jobs-history") {
      fetchRecentJobs();
    }
  }, [activeSubView, fetchRecentJobs]);

  useEffect(() => {
    if (activeSubView === "history") {
      fetchHistory();
    }
  }, [activeSubView, fetchHistory]);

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
              toast.error(`Missing required columns: ${res.data.missingColumns.join(", ")}`);
            } else if (res.data.invalidCount > 0) {
              toast.warning(
                `Validation complete: ${res.data.validCount} valid, ${res.data.invalidCount} invalid, ${res.data.duplicateCount} duplicate`
              );
            } else if (res.data.duplicateCount > 0) {
              toast.info(`Validation complete: ${res.data.validCount} valid, ${res.data.duplicateCount} duplicate`);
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

  // Confirm and Execute Bulk Issuance Job
  const handleConfirmIssuance = async () => {
    if (!validationResult || !validationResult.rows) return;

    const validRows = validationResult.rows.filter((r) => r.status === "VALID");
    if (validRows.length === 0) {
      toast.error("No valid non-duplicate rows available to issue.");
      setIsConfirmOpen(false);
      return;
    }

    setIsStartingJob(true);
    try {
      // 1. Create durable job with all parsed rows
      const createRes = await apiPost<{ status: string; data: SponsoredJobSummary }>(
        "/api/admin/sponsored-passes/jobs/create",
        {
          fileName: fileName || "sponsored_passes.xlsx",
          fileBase64: fileBase64,
          rows: validationResult.rows,
        }
      );

      const job = createRes.data;
      setCurrentJob(job);
      if (typeof window !== "undefined") {
        sessionStorage.setItem("last_inspected_sponsored_job_id", job.id);
      }
      setIsConfirmOpen(false);

      // 2. Start asynchronous batch issuance & email queue worker
      await apiPost(`/api/admin/sponsored-passes/jobs/${job.id}/start`);

      // 3. Switch to live tracking
      setActiveSubView("job-progress");
      setJobItemPage(1);
      setJobItemSearch("");
      setJobItemStatusFilter("ALL");
      toast.success("Durable bulk job started. Passes and email queue are processing safely in the background.");
      fetchRecentJobs();
    } catch (err: any) {
      toast.error(err.message || "Failed to start bulk processing job");
    } finally {
      setIsStartingJob(false);
    }
  };

  // Resume Incomplete Job
  const handleResumeJob = async (jobId: string) => {
    setIsResuming(true);
    try {
      await apiPost(`/api/admin/sponsored-passes/jobs/${jobId}/resume`);
      toast.success("Resuming incomplete job processing in background...");
      const res = await apiGet<{ status: string; data: SponsoredJobSummary }>(
        `/api/admin/sponsored-passes/jobs/${jobId}`
      );
      if (res.data) setCurrentJob(res.data);
      fetchRecentJobs();
    } catch (err: any) {
      toast.error(err.message || "Failed to resume job");
    } finally {
      setIsResuming(false);
    }
  };

  // Retry Failed Emails
  const handleRetryEmails = async (jobId: string) => {
    setIsRetryingEmails(true);
    try {
      const res = await apiPost<{ status: string; message: string; count: number }>(
        `/api/admin/sponsored-passes/jobs/${jobId}/retry-emails`
      );
      toast.success(res.message || `Queued ${res.count || 0} failed email(s) for retry`);
      const updated = await apiGet<{ status: string; data: SponsoredJobSummary }>(
        `/api/admin/sponsored-passes/jobs/${jobId}`
      );
      if (updated.data) setCurrentJob(updated.data);
      fetchJobItems(jobId, jobItemPage, jobItemSearch, jobItemStatusFilter);
    } catch (err: any) {
      toast.error(err.message || "Failed to retry emails");
    } finally {
      setIsRetryingEmails(false);
    }
  };

  // Cancel Active Job
  const handleCancelJob = async (jobId: string) => {
    setIsCancellingJob(true);
    try {
      const res = await apiPost<{ status: string; message: string; data: SponsoredJobSummary }>(
        `/api/admin/sponsored-passes/jobs/${jobId}/cancel`
      );
      toast.success(res.message || "Job cancelled successfully");
      if (res.data) {
        setCurrentJob(res.data);
      } else {
        const refreshed = await apiGet<{ status: string; data: SponsoredJobSummary }>(
          `/api/admin/sponsored-passes/jobs/${jobId}`
        );
        if (refreshed.data) setCurrentJob(refreshed.data);
      }
      fetchRecentJobs();
      fetchJobItems(jobId, jobItemPage, jobItemSearch, jobItemStatusFilter);
      setIsCancelModalOpen(false);
    } catch (err: any) {
      toast.error(err.message || "Failed to cancel job");
    } finally {
      setIsCancellingJob(false);
    }
  };

  // Inspect a specific job from history or cards
  const handleInspectJob = async (job: SponsoredJobSummary) => {
    setCurrentJob(job);
    setActiveSubView("job-progress");
    setJobItemPage(1);
    setJobItemSearch("");
    setJobItemStatusFilter("ALL");
    try {
      if (typeof window !== "undefined") {
        sessionStorage.setItem("last_inspected_sponsored_job_id", job.id);
      }
      const res = await apiGet<{ status: string; data: SponsoredJobSummary }>(
        `/api/admin/sponsored-passes/jobs/${job.id}`
      );
      if (res.data) {
        setCurrentJob(res.data);
      }
    } catch {
      // Keep existing job summary if fetch fails
    }
  };

  // Download Job Failures & Review File
  const handleDownloadFailures = async (jobId: string) => {
    try {
      const token = getToken("admin");
      const rawBaseUrl = (import.meta.env.VITE_API_URL || "").trim().replace(/\/+$/, "").replace(/\/api$/, "");
      const res = await fetch(`${rawBaseUrl}/api/admin/sponsored-passes/jobs/${jobId}/export-failures`, {
        headers: {
          Authorization: token ? `Bearer ${token}` : "",
        },
      });
      if (!res.ok) throw new Error("Failed to export failure file");
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Sponsored_Pass_Failures_${jobId.substring(0, 8)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      toast.success("Downloaded failure and review Excel file");
    } catch (err: any) {
      toast.error(err.message || "Failed to download failure file");
    }
  };

  // Export Results to CSV
  const handleExportJobCsv = () => {
    if (!jobItemsData.items || jobItemsData.items.length === 0) {
      toast.error("No job items to export");
      return;
    }

    const headers = ["Row", "Name", "Email", "Phone", "Order ID", "Ticket Number", "Issuance Status", "Email Delivery Status", "Attempts", "Notes"];
    const rows = jobItemsData.items.map((p) => [
      p.rowNumber,
      `"${(p.name || "").replace(/"/g, '""')}"`,
      `"${(p.email || "").replace(/"/g, '""')}"`,
      `"${p.cleanPhone || p.contactNumber || ""}"`,
      p.orderId || "",
      p.ticketNumber || "",
      p.issuanceStatus,
      p.emailDeliveryStatus,
      p.emailAttempts,
      `"${(p.lastError || "").replace(/"/g, '""')}"`,
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Sponsored_Pass_Job_${currentJob?.id.substring(0, 8) || "export"}_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("Exported job items to CSV");
  };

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
    const filename = ticketNumber ? `${ticketNumber}-QR.png` : `${orderId}-QR.png`;
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = filename;
    link.click();
  };

  // Safe helper accessors for job metrics (handles both backend DTO formats and guarantees numbers)
  const jobTotalRows = currentJob?.totalRows ?? 0;
  const jobValidRows = currentJob?.validRows ?? currentJob?.validCount ?? 0;
  const jobInvalidRows = currentJob?.invalidRows ?? currentJob?.invalidCount ?? 0;
  const jobDuplicateRows = currentJob?.duplicateRows ?? currentJob?.duplicateCount ?? 0;
  const jobPassesIssued = currentJob?.passesIssued ?? currentJob?.issuedCount ?? 0;
  const jobPassFailures = currentJob?.passFailures ?? currentJob?.failedIssuanceCount ?? 0;
  const jobEmailsSent = currentJob?.emailsSent ?? currentJob?.emailSentCount ?? 0;
  const jobEmailsRetrying = currentJob?.emailsAwaitingRetry ?? currentJob?.emailRetryingCount ?? 0;
  const jobEmailsFailed = currentJob?.emailsPermanentlyFailed ?? currentJob?.emailFailedCount ?? 0;
  const jobLastError = currentJob?.lastError ?? currentJob?.errorMessage ?? null;

  // Calculations for Job Progress
  const passProgressPct = jobValidRows > 0
    ? Math.min(100, Math.round((jobPassesIssued / jobValidRows) * 100))
    : 0;

  const emailProcessedCount = jobEmailsSent + jobEmailsFailed;
  const emailProgressPct = jobPassesIssued > 0
    ? Math.min(100, Math.round((emailProcessedCount / jobPassesIssued) * 100))
    : 0;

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
            <code className="text-amber-300 font-mono text-xs">EUPH-2026-BTR-XXXXXX</code>), ticket numbers, and secure QR identities are generated with crash-resilient background processing.
          </p>
        </div>

        {/* View Switcher Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={activeSubView === "upload" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveSubView("upload")}
            className={activeSubView === "upload" ? "bg-amber-500 text-black font-semibold hover:bg-amber-400" : "border-white/10 text-white/70"}
          >
            <Upload className="size-3.5 mr-1.5" />
            Issue Passes
          </Button>

          {currentJob && (
            <Button
              variant={activeSubView === "job-progress" ? "default" : "outline"}
              size="sm"
              onClick={async () => {
                setActiveSubView("job-progress");
                if (currentJob?.id) {
                  try {
                    const res = await apiGet<{ status: string; data: SponsoredJobSummary }>(
                      `/api/admin/sponsored-passes/jobs/${currentJob.id}`
                    );
                    if (res.data) setCurrentJob(res.data);
                  } catch {}
                }
              }}
              className={
                activeSubView === "job-progress"
                  ? currentJob.status === "PROCESSING" || currentJob.status === "PENDING"
                    ? "bg-amber-500 text-black font-semibold hover:bg-amber-400"
                    : currentJob.status === "COMPLETED"
                    ? "bg-emerald-500 text-black font-semibold hover:bg-emerald-400"
                    : currentJob.status === "COMPLETED_WITH_FAILURES"
                    ? "bg-orange-500 text-black font-semibold hover:bg-orange-400"
                    : currentJob.status === "CANCELLED"
                    ? "bg-rose-500/20 text-rose-300 border border-rose-500/40 hover:bg-rose-500/30"
                    : "bg-rose-500 text-white font-semibold hover:bg-rose-400"
                  : "border-white/10 text-white/70"
              }
            >
              {currentJob.status === "PROCESSING" || currentJob.status === "PENDING" ? (
                <RotateCw className="size-3.5 mr-1.5 animate-spin" />
              ) : currentJob.status === "COMPLETED" ? (
                <CheckCircle2 className="size-3.5 mr-1.5" />
              ) : currentJob.status === "COMPLETED_WITH_FAILURES" ? (
                <AlertTriangle className="size-3.5 mr-1.5 text-black" />
              ) : currentJob.status === "CANCELLED" ? (
                <Ban className="size-3.5 mr-1.5 text-rose-400" />
              ) : (
                <XCircle className="size-3.5 mr-1.5" />
              )}
              {currentJob.status === "PROCESSING" || currentJob.status === "PENDING" ? "Active Job" : "View Job"}
            </Button>
          )}

          <Button
            variant={activeSubView === "jobs-history" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveSubView("jobs-history")}
            className={activeSubView === "jobs-history" ? "bg-white/20 text-white font-semibold" : "border-white/10 text-white/70"}
          >
            <History className="size-3.5 mr-1.5" />
            Bulk Jobs
          </Button>

          <Button
            variant={activeSubView === "history" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveSubView("history")}
            className={activeSubView === "history" ? "bg-white/20 text-white font-semibold" : "border-white/10 text-white/70"}
          >
            <ShieldCheck className="size-3.5 mr-1.5" />
            All Issued Passes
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
                  File will be strictly validated for formatting, contact numbers, and duplicates before pass creation begins.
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
                    disabled={validationResult.validCount === 0 || isStartingJob}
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

      {/* SUBVIEW 2: ACTIVE JOB PROGRESS & RECOVERY */}
      {activeSubView === "job-progress" && currentJob && (
        <Card className="border-white/10 bg-black/40 backdrop-blur-md">
          <CardContent className="p-6 space-y-6">
            {/* Header & Status */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/10">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-lg font-bold text-white">Bulk Processing Job</h3>
                  <Badge
                    variant="outline"
                    className={
                      currentJob.status === "PROCESSING" || currentJob.status === "PENDING"
                        ? "bg-amber-500/10 border-amber-500/30 text-amber-300"
                        : currentJob.status === "COMPLETED"
                        ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                        : currentJob.status === "COMPLETED_WITH_FAILURES"
                        ? "bg-orange-500/10 border-orange-500/30 text-orange-300"
                        : "bg-rose-500/10 border-rose-500/30 text-rose-300"
                    }
                  >
                    {currentJob.status === "PROCESSING" && (
                      <RotateCw className="size-3 mr-1 animate-spin" />
                    )}
                    {currentJob.status}
                  </Badge>
                </div>
                <p className="text-xs text-white/50">
                  File: <span className="text-white font-medium">{currentJob.fileName}</span> &bull; Job ID:{" "}
                  <code className="text-amber-300 font-mono text-[11px]">{currentJob.id}</code>
                </p>
              </div>

              {/* Action Toolbar */}
              <div className="flex flex-wrap items-center gap-2">
                {/* Resume button if failed or interrupted */}
                {(currentJob.status === "FAILED" || (jobPassesIssued < jobValidRows && currentJob.status !== "PROCESSING" && currentJob.status !== "CANCELLED")) && (
                  <Button
                    onClick={() => handleResumeJob(currentJob.id)}
                    disabled={isResuming || isCancellingJob}
                    size="sm"
                    className="bg-amber-500 hover:bg-amber-400 text-black font-semibold text-xs"
                  >
                    {isResuming ? <Loader2 className="size-3 mr-1.5 animate-spin" /> : <RotateCw className="size-3.5 mr-1.5" />}
                    Resume Processing
                  </Button>
                )}

                {/* Cancel Job button for PENDING or PROCESSING jobs */}
                {(currentJob.status === "PENDING" || currentJob.status === "PROCESSING") && (
                  <Button
                    onClick={() => setIsCancelModalOpen(true)}
                    disabled={isCancellingJob || isResuming}
                    size="sm"
                    variant="outline"
                    className="border-rose-500/40 text-rose-300 hover:bg-rose-500/20 hover:text-rose-200 text-xs font-semibold"
                  >
                    {isCancellingJob ? (
                      <Loader2 className="size-3 mr-1.5 animate-spin" />
                    ) : (
                      <Ban className="size-3.5 mr-1.5 text-rose-400" />
                    )}
                    Cancel Job
                  </Button>
                )}

                {/* Retry emails button */}
                {(jobEmailsFailed > 0 || jobEmailsRetrying > 0) && (
                  <Button
                    onClick={() => handleRetryEmails(currentJob.id)}
                    disabled={isRetryingEmails}
                    size="sm"
                    variant="outline"
                    className="border-amber-500/30 text-amber-300 hover:bg-amber-500/10 text-xs"
                  >
                    {isRetryingEmails ? <Loader2 className="size-3 mr-1.5 animate-spin" /> : <Mail className="size-3.5 mr-1.5" />}
                    Retry Failed Emails ({jobEmailsFailed + jobEmailsRetrying})
                  </Button>
                )}

                {/* Download failures / review workbook */}
                {(jobPassFailures > 0 || jobEmailsFailed > 0 || jobInvalidRows > 0 || jobDuplicateRows > 0) && (
                  <Button
                    onClick={() => handleDownloadFailures(currentJob.id)}
                    size="sm"
                    variant="outline"
                    className="border-rose-500/30 text-rose-300 hover:bg-rose-500/10 text-xs"
                  >
                    <Download className="size-3.5 mr-1.5" />
                    Download Review File (.xlsx)
                  </Button>
                )}

                {/* Export CSV */}
                <Button
                  onClick={handleExportJobCsv}
                  size="sm"
                  variant="outline"
                  className="border-white/10 text-white/70 hover:text-white text-xs"
                >
                  <Download className="size-3.5 mr-1.5" />
                  Export Items CSV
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
                  <Upload className="size-3.5 mr-1.5" />
                  New Upload
                </Button>
              </div>
            </div>

            {/* Dual Progress Bars */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4 rounded-xl bg-white/[0.02] border border-white/10">
              {/* Pass Creation Progress */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-white/70 font-medium flex items-center gap-1.5">
                    <ShieldCheck className="size-4 text-emerald-400" />
                    Pass Issuance
                  </span>
                  <span className="font-mono text-emerald-400 font-bold">
                    {jobPassesIssued} / {jobValidRows} ({passProgressPct}%)
                  </span>
                </div>
                <Progress value={passProgressPct} className="h-2.5 bg-white/10" />
                <p className="text-[11px] text-white/40">
                  {currentJob.status === "CANCELLED"
                    ? `Job was cancelled. ${jobPassesIssued} pass(es) issued, remaining recipients stopped.`
                    : jobPassesIssued === jobValidRows && jobValidRows > 0
                    ? `All ${jobValidRows} eligible passes committed to database.${jobDuplicateRows > 0 ? ` (${jobDuplicateRows} duplicates skipped)` : ""}`
                    : "Processing bounded batches of 25 recipients inside transactional boundaries."}
                </p>
              </div>

              {/* Email Queue Progress */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-white/70 font-medium flex items-center gap-1.5">
                    <Mail className="size-4 text-amber-400" />
                    Email Delivery Queue
                  </span>
                  <span className="font-mono text-amber-400 font-bold">
                    {jobEmailsSent} Sent &bull; {jobEmailsFailed} Failed ({emailProgressPct}%)
                  </span>
                </div>
                <Progress value={emailProgressPct} className="h-2.5 bg-white/10" />
                <p className="text-[11px] text-white/40">
                  {jobEmailsRetrying > 0
                    ? `${jobEmailsRetrying} email(s) awaiting retry with exponential backoff.`
                    : jobEmailsFailed > 0
                    ? `${jobEmailsFailed} email(s) failed delivery due to provider rate limit.`
                    : "Decoupled delivery worker respects provider rate limits."}
                </p>
              </div>
            </div>

            {/* Metrics Counters */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                <span className="text-[11px] text-white/50 block font-medium">Total Rows</span>
                <span className="text-xl font-bold text-white mt-0.5 block">{jobTotalRows}</span>
              </div>

              <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/20">
                <span className="text-[11px] text-blue-400 block font-medium">Valid Recipients</span>
                <span className="text-xl font-bold text-blue-300 mt-0.5 block">{jobValidRows}</span>
                {jobDuplicateRows > 0 && (
                  <span className="text-[10px] text-blue-400/70 block mt-0.5">({jobDuplicateRows} duplicates)</span>
                )}
              </div>

              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                <span className="text-[11px] text-emerald-400 block font-medium">Passes Issued</span>
                <span className="text-xl font-bold text-emerald-300 mt-0.5 block">{jobPassesIssued}</span>
              </div>

              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20">
                <span className="text-[11px] text-rose-400 block font-medium">Issuance Failures</span>
                <span className="text-xl font-bold text-rose-300 mt-0.5 block">{jobPassFailures}</span>
              </div>

              <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/20">
                <span className="text-[11px] text-cyan-400 block font-medium">Emails Sent</span>
                <span className="text-xl font-bold text-cyan-300 mt-0.5 block">{jobEmailsSent}</span>
              </div>

              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
                <span className="text-[11px] text-amber-400 block font-medium">Emails Retrying</span>
                <span className="text-xl font-bold text-amber-300 mt-0.5 block">{jobEmailsRetrying}</span>
              </div>

              <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/20">
                <span className="text-[11px] text-purple-400 block font-medium">Emails Failed</span>
                <span className="text-xl font-bold text-purple-300 mt-0.5 block">{jobEmailsFailed}</span>
              </div>
            </div>

            {/* Error Banner if any */}
            {jobLastError && (
              <div className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/20 flex items-start gap-2.5 text-xs text-rose-300">
                <AlertTriangle className="size-4 shrink-0 text-rose-400 mt-0.5" />
                <div>
                  <span className="font-semibold block">Job Warning / Error</span>
                  <span>{jobLastError}</span>
                </div>
              </div>
            )}

            {/* Job Items Table Header & Filter */}
            <div className="space-y-3 pt-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h4 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Layers className="size-4 text-amber-400" />
                  Job Recipients ({jobItemsData.total})
                </h4>

                <div className="flex items-center gap-2">
                  {/* Status Filter */}
                  <select
                    value={jobItemStatusFilter}
                    onChange={(e) => {
                      setJobItemStatusFilter(e.target.value);
                      setJobItemPage(1);
                    }}
                    className="bg-neutral-900 border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="ISSUED">Issued Only</option>
                    <option value="PENDING">Pending Only</option>
                    <option value="CANCELLED">Cancelled Only</option>
                    <option value="FAILED">Failed Issuance</option>
                    <option value="DUPLICATE">Duplicates</option>
                    <option value="INVALID">Invalid Rows</option>
                  </select>

                  {/* Search */}
                  <div className="relative w-48 sm:w-60">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3 text-white/40" />
                    <Input
                      value={jobItemSearch}
                      onChange={(e) => {
                        setJobItemSearch(e.target.value);
                        setJobItemPage(1);
                      }}
                      placeholder="Search recipient..."
                      className="pl-8 h-8 bg-white/[0.03] border-white/10 text-xs text-white"
                    />
                  </div>
                </div>
              </div>

              {/* Items Table */}
              <div className="rounded-xl border border-white/10 overflow-hidden">
                <Table>
                  <TableHeader className="bg-white/[0.02]">
                    <TableRow className="border-white/10">
                      <TableHead className="text-white/60 text-xs w-14">Row</TableHead>
                      <TableHead className="text-white/60 text-xs">Name</TableHead>
                      <TableHead className="text-white/60 text-xs">Email</TableHead>
                      <TableHead className="text-white/60 text-xs">Order ID</TableHead>
                      <TableHead className="text-white/60 text-xs">Ticket #</TableHead>
                      <TableHead className="text-white/60 text-xs">Issuance</TableHead>
                      <TableHead className="text-white/60 text-xs">Email Status</TableHead>
                      <TableHead className="text-white/60 text-xs">Notes / Error</TableHead>
                      <TableHead className="text-white/60 text-xs text-right pr-3">QR</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isLoadingJobItems ? (
                      <TableRow>
                        <TableCell colSpan={9} className="text-center py-8 text-white/50 text-xs">
                          <Loader2 className="size-4 animate-spin inline-block mr-2" />
                          Loading recipients...
                        </TableCell>
                      </TableRow>
                    ) : jobItemsData.items.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={9} className="text-center py-8 text-white/50 text-xs">
                          No recipients match your filter criteria.
                        </TableCell>
                      </TableRow>
                    ) : (
                      jobItemsData.items.map((item) => (
                        <TableRow key={item.id} className="border-white/5 hover:bg-white/[0.02] text-xs">
                          <TableCell className="font-mono text-white/50">#{item.rowNumber}</TableCell>
                          <TableCell className="font-medium text-white">{item.name}</TableCell>
                          <TableCell className="text-white/70">{item.email}</TableCell>
                          <TableCell>
                            {item.orderId ? (
                              <div className="flex items-center gap-1 font-mono text-amber-300">
                                <span>{item.orderId}</span>
                                <button
                                  onClick={() => copyToClipboard(item.orderId!, item.orderId!)}
                                  className="text-white/30 hover:text-white"
                                >
                                  {copiedId === item.orderId ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />}
                                </button>
                              </div>
                            ) : (
                              <span className="text-white/30 font-mono">—</span>
                            )}
                          </TableCell>
                          <TableCell className="font-mono text-white/80">{item.ticketNumber || "—"}</TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              className={
                                item.issuanceStatus === "ISSUED"
                                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                                  : item.issuanceStatus === "PENDING"
                                  ? "bg-white/[0.05] border-white/10 text-white/60"
                                  : item.issuanceStatus === "CANCELLED"
                                  ? "bg-rose-500/10 border-rose-500/30 text-rose-300"
                                  : item.issuanceStatus === "DUPLICATE"
                                  ? "bg-amber-500/10 border-amber-500/30 text-amber-400"
                                  : "bg-rose-500/10 border-rose-500/30 text-rose-400"
                              }
                            >
                              {item.issuanceStatus}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              className={
                                item.emailDeliveryStatus === "SENT"
                                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                                  : item.emailDeliveryStatus === "RETRYING"
                                  ? "bg-amber-500/10 border-amber-500/30 text-amber-400"
                                  : item.emailDeliveryStatus === "FAILED"
                                  ? "bg-rose-500/10 border-rose-500/30 text-rose-400"
                                  : item.emailDeliveryStatus === "CANCELLED"
                                  ? "bg-rose-500/10 border-rose-500/30 text-rose-300"
                                  : item.emailDeliveryStatus === "QUEUED" || item.emailDeliveryStatus === "SENDING"
                                  ? "bg-cyan-500/10 border-cyan-500/30 text-cyan-400"
                                  : "bg-white/[0.05] border-white/10 text-white/40"
                              }
                            >
                              {item.emailDeliveryStatus}
                            </Badge>
                          </TableCell>
                          <TableCell className="max-w-[200px] truncate text-[11px] text-white/60" title={item.lastError || (item as any).issuanceError || (item as any).lastEmailError || undefined}>
                            {item.lastError || (item as any).issuanceError || (item as any).lastEmailError || "—"}
                          </TableCell>
                          <TableCell className="text-right pr-3">
                            {item.passHolderId ? (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  handleViewQr({
                                    id: item.passHolderId!,
                                    fullName: item.name,
                                    ticketNumber: item.ticketNumber || null,
                                    orderId: item.orderId || "",
                                  })
                                }
                                className="h-6 px-2 text-[11px] text-cyan-400 hover:text-cyan-300 hover:bg-cyan-500/10"
                                title="View QR"
                              >
                                <Eye className="size-3 mr-1" />
                                QR
                              </Button>
                            ) : (
                              <span className="text-white/20 text-[11px]">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>

              {/* Items Pagination */}
              {jobItemsData.totalPages > 1 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2 text-xs text-white/50">
                  <span>
                    Showing page {jobItemPage} of {jobItemsData.totalPages} ({jobItemsData.total} items)
                  </span>
                  <AdminPaginationControls
                    currentPage={jobItemPage}
                    totalPages={jobItemsData.totalPages}
                    onPageChange={setJobItemPage}
                    isLoading={isLoadingJobItems}
                    prevLabel="Prev"
                    nextLabel="Next"
                  />
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* SUBVIEW 3: BULK JOBS HISTORY */}
      {activeSubView === "jobs-history" && (
        <Card className="border-white/10 bg-black/40 backdrop-blur-md">
          <CardContent className="p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-base font-semibold text-white">Bulk Processing History</h3>
                <p className="text-xs text-white/50 mt-1">
                  All past and active Sponsored & Barter bulk jobs tracked with full crash recovery.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={fetchRecentJobs}
                className="border-white/10 text-white/70 hover:text-white text-xs"
              >
                <RefreshCw className="size-3.5 mr-1.5" />
                Refresh Jobs
              </Button>
            </div>

            <div className="rounded-xl border border-white/10 overflow-hidden">
              <Table>
                <TableHeader className="bg-white/[0.02]">
                  <TableRow className="border-white/10">
                    <TableHead className="text-white/60 text-xs">Job ID / File</TableHead>
                    <TableHead className="text-white/60 text-xs">Status</TableHead>
                    <TableHead className="text-white/60 text-xs">Total Rows</TableHead>
                    <TableHead className="text-white/60 text-xs">Passes Issued</TableHead>
                    <TableHead className="text-white/60 text-xs">Emails Sent / Failed</TableHead>
                    <TableHead className="text-white/60 text-xs">Created At</TableHead>
                    <TableHead className="text-white/60 text-xs text-right pr-3">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoadingJobsList ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-white/50 text-xs">
                        <Loader2 className="size-4 animate-spin inline-block mr-2" />
                        Loading bulk jobs...
                      </TableCell>
                    </TableRow>
                  ) : recentJobs.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8 text-white/50 text-xs">
                        No bulk processing jobs recorded yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    recentJobs.map((job) => (
                      <TableRow key={job.id} className="border-white/5 hover:bg-white/[0.02] text-xs">
                        <TableCell>
                          <div className="space-y-0.5">
                            <span className="font-medium text-white block">{job.fileName}</span>
                            <span className="font-mono text-[11px] text-amber-300 block">{job.id.substring(0, 18)}...</span>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={
                              job.status === "PROCESSING" || job.status === "PENDING"
                                ? "bg-amber-500/10 border-amber-500/30 text-amber-300"
                                : job.status === "COMPLETED"
                                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                                : job.status === "COMPLETED_WITH_FAILURES"
                                ? "bg-orange-500/10 border-orange-500/30 text-orange-300"
                                : "bg-rose-500/10 border-rose-500/30 text-rose-300"
                            }
                          >
                            {job.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-white/80">{job.totalRows}</TableCell>
                        <TableCell className="font-mono text-emerald-400 font-semibold">{job.passesIssued ?? job.issuedCount ?? 0}</TableCell>
                        <TableCell className="font-mono text-xs">
                          <span className="text-cyan-400">{job.emailsSent ?? job.emailSentCount ?? 0}</span>
                          <span className="text-white/40"> / </span>
                          <span className={(job.emailsPermanentlyFailed ?? job.emailFailedCount ?? 0) > 0 ? "text-rose-400 font-bold" : "text-white/40"}>
                            {job.emailsPermanentlyFailed ?? job.emailFailedCount ?? 0}
                          </span>
                        </TableCell>
                        <TableCell className="text-white/50">{new Date(job.createdAt).toLocaleString()}</TableCell>
                        <TableCell className="text-right pr-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleInspectJob(job)}
                              className="h-7 px-2.5 text-xs text-amber-400 hover:text-amber-300 hover:bg-amber-500/10"
                            >
                              Inspect
                            </Button>
                            {((job.passFailures ?? job.failedIssuanceCount ?? 0) > 0 ||
                              (job.emailsPermanentlyFailed ?? job.emailFailedCount ?? 0) > 0 ||
                              (job.invalidRows ?? job.invalidCount ?? 0) > 0 ||
                              (job.duplicateRows ?? job.duplicateCount ?? 0) > 0) && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleDownloadFailures(job.id)}
                                className="h-7 px-2 text-xs text-rose-400 hover:text-rose-300 hover:bg-rose-500/10"
                                title="Download failure workbook"
                              >
                                <Download className="size-3" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* SUBVIEW 4: ALL ISSUED PASSES IN DATABASE */}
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
              <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2 text-xs text-white/50">
                <span>
                  Showing page {historyPage} of {historyData.totalPages} ({historyData.total} total)
                </span>
                <AdminPaginationControls
                  currentPage={historyPage}
                  totalPages={historyData.totalPages}
                  onPageChange={setHistoryPage}
                  isLoading={isLoadingHistory}
                  prevLabel="Prev"
                  nextLabel="Next"
                />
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
              Confirm Bulk Pass Issuance
            </DialogTitle>
            <DialogDescription className="text-xs text-white/60">
              You are about to start a durable bulk issuance job for {validationResult?.validCount} recipient(s).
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
                <span className="text-white/50">Execution Mode:</span>
                <span className="font-bold text-cyan-400">Resilient Background Queue</span>
              </div>
            </div>

            <p className="text-white/50 text-[11px] leading-relaxed">
              Passes are created in bounded transactional batches. Unique ticket numbers and secure 64-hex QR identities are generated immediately. Email delivery runs in a decoupled queue with automatic rate limiting and exponential backoff retry.
            </p>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsConfirmOpen(false)}
              className="border-white/10 text-white/70 hover:text-white text-xs"
              disabled={isStartingJob}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleConfirmIssuance}
              disabled={isStartingJob}
              className="bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs"
            >
              {isStartingJob ? (
                <>
                  <Loader2 className="size-3.5 mr-1.5 animate-spin" />
                  Starting Job...
                </>
              ) : (
                `Start Bulk Issuance (${validationResult?.validCount} Passes)`
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Cancel Job Confirmation Modal */}
      <Dialog open={isCancelModalOpen} onOpenChange={setIsCancelModalOpen}>
        <DialogContent className="sm:max-w-md bg-neutral-900 border-rose-500/20 text-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-white flex items-center gap-2">
              <Ban className="size-5 text-rose-400" />
              Cancel Bulk Pass Job
            </DialogTitle>
            <DialogDescription className="text-xs text-white/60">
              Are you sure you want to cancel this bulk pass processing job?
            </DialogDescription>
          </DialogHeader>

          {currentJob && (
            <div className="space-y-3 py-2 text-xs text-white/80">
              <div className="p-3 rounded-lg bg-white/[0.03] border border-white/10 space-y-1.5 font-mono text-[11px]">
                <div className="flex justify-between">
                  <span className="text-white/50 font-sans">Filename:</span>
                  <span className="font-semibold text-white font-sans truncate max-w-[240px]">
                    {currentJob.fileName}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/50 font-sans">Job ID:</span>
                  <span className="text-amber-300">{currentJob.id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/50 font-sans">Total Recipients:</span>
                  <span className="text-white">{currentJob.totalRows}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/50 font-sans">Passes Issued So Far:</span>
                  <span className="font-bold text-emerald-400">{jobPassesIssued}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/50 font-sans">Unprocessed Remaining:</span>
                  <span className="font-bold text-rose-400">
                    {Math.max(0, jobValidRows - jobPassesIssued)}
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/20 text-rose-300 space-y-1.5">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="size-4 shrink-0 text-rose-400" />
                  Warning: Cancellation Prevents Further Processing
                </div>
                <p className="text-[11px] leading-relaxed text-rose-200/80">
                  Cancelling will immediately and permanently stop pass generation and email dispatch for all {Math.max(0, jobValidRows - jobPassesIssued)} remaining unprocessed recipients. Any passes already issued will remain completely valid and active.
                </p>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCancelModalOpen(false)}
              className="border-white/10 text-white/70 hover:text-white text-xs"
              disabled={isCancellingJob}
            >
              Keep Job Running
            </Button>
            <Button
              type="button"
              onClick={() => currentJob && handleCancelJob(currentJob.id)}
              disabled={isCancellingJob}
              className="bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs"
            >
              {isCancellingJob ? (
                <>
                  <Loader2 className="size-3.5 mr-1.5 animate-spin" />
                  Cancelling Job...
                </>
              ) : (
                "Yes, Cancel Job"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

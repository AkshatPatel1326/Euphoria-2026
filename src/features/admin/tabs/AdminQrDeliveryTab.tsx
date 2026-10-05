import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  Search,
  RefreshCw,
  Send,
  QrCode,
  Eye,
  Mail,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Users,
  Check,
  Copy,
  Loader2,
  ShieldCheck,
  Info,
  ChevronLeft,
  ChevronRight,
  Download,
} from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import { toast } from "sonner";
import type { AdminPassHolderItem, AdminPassHoldersResponse } from "@/types/admin";
import { MobileFestivalPass } from "@/features/passes/components/MobileFestivalPass";

interface AdminQrDeliveryTabProps {
  isAdmin: boolean;
}

export function AdminQrDeliveryTab({ isAdmin }: AdminQrDeliveryTabProps) {
  if (!isAdmin) {
    return (
      <div className="p-8 text-center text-sm text-white/60">
        Access Denied: QR Delivery management is reserved for festival administrators.
      </div>
    );
  }

  // ── Search & Filter State ──
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const limit = 15;

  // ── Data State ──
  const [holders, setHolders] = useState<AdminPassHolderItem[]>([]);
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    limit: 15,
    totalPages: 1,
  });
  const [summary, setSummary] = useState({
    totalHolders: 0,
    qrReadyCount: 0,
    missingEmailCount: 0,
    confirmedCount: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // ── Multi-Select State ──
  const [selectedHolderIds, setSelectedHolderIds] = useState<Set<string>>(new Set());

  // ── In-Session Delivery Tracking ──
  const [sessionSentHolders, setSessionSentHolders] = useState<
    Map<string, { status: string; message: string; timestamp: Date }>
  >(new Map());

  // ── Dialog States ──
  // 1. View QR
  const [viewingHolder, setViewingHolder] = useState<AdminPassHolderItem | null>(null);
  const [viewQrDataUrl, setViewQrDataUrl] = useState<string | null>(null);
  const [isLoadingViewQr, setIsLoadingViewQr] = useState(false);
  const [copiedTicket, setCopiedTicket] = useState(false);

  // 2. Individual Send QR
  const [individualSendHolder, setIndividualSendHolder] = useState<AdminPassHolderItem | null>(null);
  const [customRecipientEmail, setCustomRecipientEmail] = useState("");
  const [isSendingIndividual, setIsSendingIndividual] = useState(false);
  const [individualResult, setIndividualResult] = useState<any | null>(null);

  // 3. Send Selected
  const [isConfirmSelectedOpen, setIsConfirmSelectedOpen] = useState(false);
  const [isSendingSelected, setIsSendingSelected] = useState(false);
  const [selectedBulkResult, setSelectedBulkResult] = useState<{
    total: number;
    sent: number;
    failed: number;
    skipped: number;
    message: string;
    details: Array<{
      holderId: string;
      holderName?: string;
      email?: string;
      ticketNumber?: string | null;
      success: boolean;
      status: string;
      message: string;
    }>;
  } | null>(null);

  // 4. Send QR to All
  const [isConfirmSendAllOpen, setIsConfirmSendAllOpen] = useState(false);
  const [isSendingAll, setIsSendingAll] = useState(false);
  const [sendAllResult, setSendAllResult] = useState<{
    totalEligible: number;
    sent: number;
    failed: number;
    skipped: number;
    message: string;
    details: Array<{
      holderId: string;
      holderName?: string;
      email?: string;
      ticketNumber?: string | null;
      success: boolean;
      status: string;
      message: string;
    }>;
  } | null>(null);

  // ── 5. Manual Send QR State ──
  const [isManualSendOpen, setIsManualSendOpen] = useState(false);
  const [manualSearchQuery, setManualSearchQuery] = useState("");
  const [manualSearchResults, setManualSearchResults] = useState<AdminPassHolderItem[]>([]);
  const [isSearchingManual, setIsSearchingManual] = useState(false);
  const [manualSelectedHolder, setManualSelectedHolder] = useState<AdminPassHolderItem | null>(null);
  const [manualRecipientEmail, setManualRecipientEmail] = useState("");
  const [isManualConfirmOpen, setIsManualConfirmOpen] = useState(false);
  const [isSendingManual, setIsSendingManual] = useState(false);
  const [manualDeliveryResult, setManualDeliveryResult] = useState<{
    holderName: string;
    ticketNumber: string;
    registeredEmail: string;
    recipientEmail: string;
    simulated: boolean;
    message: string;
    timestamp: Date;
  } | null>(null);

  // ── 6. Recover / Resend Existing QR by Order ID (Feature #7) ──
  const [recoveryOrderId, setRecoveryOrderId] = useState("");
  const [isSearchingRecovery, setIsSearchingRecovery] = useState(false);
  const [recoveredPass, setRecoveredPass] = useState<any | null>(null);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const [isConfirmResendOpen, setIsConfirmResendOpen] = useState(false);
  const [targetResendHolder, setTargetResendHolder] = useState<any | null>(null);
  const [isResendingRecovery, setIsResendingRecovery] = useState(false);

  const handleSearchRecovery = async () => {
    const cleanId = recoveryOrderId.trim();
    if (!cleanId) {
      toast.error("Please enter an Order ID to search.");
      return;
    }
    setIsSearchingRecovery(true);
    setRecoveryError(null);
    setRecoveredPass(null);
    try {
      const res = await apiGet<{
        status: string;
        data: any;
      }>(`/admin/pass-qr/recover?orderId=${encodeURIComponent(cleanId)}`);
      setRecoveredPass(res.data);
      toast.success(`Found pass for ${res.data.fullName} (${res.data.orderId})`);
    } catch (err: any) {
      const msg = err.message || "No pass found for the specified Order ID.";
      setRecoveryError(msg);
      toast.error(msg);
    } finally {
      setIsSearchingRecovery(false);
    }
  };

  const handleClearRecovery = () => {
    setRecoveryOrderId("");
    setRecoveredPass(null);
    setRecoveryError(null);
  };

  const handleDownloadRecoveredQr = async (holder: any, orderId: string) => {
    try {
      const res = await apiGet<{ status: string; data: { qrDataUrl: string } }>(
        `/admin/pass-holders/${holder.id}/qr`
      );
      const dataUrl = res.data?.qrDataUrl;
      if (!dataUrl) {
        toast.error("Could not load QR code image for download.");
        return;
      }
      const filename = `${orderId}-QR.png`;
      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success(`Downloaded ${filename}`);
    } catch (err: any) {
      toast.error(err.message || "Failed to download QR code");
    }
  };

  const handleOpenRecoveredViewQr = async (holder: any) => {
    const mockHolder: AdminPassHolderItem = {
      id: holder.id,
      holderIndex: holder.holderIndex || 1,
      fullName: holder.fullName,
      email: holder.email,
      phone: holder.phone,
      ticketNumber: holder.ticketNumber,
      hasQr: true,
      isQrReady: true,
      isActive: true,
      passPurchaseId: recoveredPass?.id || "",
      passPurchase: {
        id: recoveredPass?.id || "",
        passNumber: recoveredPass?.orderId || "",
        status: (recoveredPass?.status || "CONFIRMED") as any,
        createdAt: recoveredPass?.createdAt || new Date().toISOString(),
        pass: {
          id: recoveredPass?.id || "",
          name: recoveredPass?.passName || "Festival Pass",
        },
      },
      createdAt: recoveredPass?.createdAt || new Date().toISOString(),
    };
    handleOpenViewQr(mockHolder);
  };

  const handleOpenResendConfirm = (holder: any) => {
    setTargetResendHolder(holder);
    setIsConfirmResendOpen(true);
  };

  const handleExecuteRecoveredResend = async () => {
    if (!targetResendHolder) return;
    setIsResendingRecovery(true);
    try {
      const res = await apiPost<{
        status: string;
        simulated: boolean;
        message: string;
        preview: any;
      }>(`/admin/pass-holders/${targetResendHolder.id}/send-qr`, {
        isResend: true,
      });

      setIsConfirmResendOpen(false);
      setSessionSentHolders((prev) => {
        const next = new Map(prev);
        next.set(targetResendHolder.id, {
          status: res.status || "SENT",
          message: res.message || "Dispatched",
          timestamp: new Date(),
        });
        return next;
      });

      toast.success(
        res.simulated
          ? `Simulated QR resend for ${targetResendHolder.fullName}. No real emails sent.`
          : `QR email resent to ${targetResendHolder.email}.`
      );
    } catch (err: any) {
      toast.error(err.message || "Failed to resend QR email to pass holder");
    } finally {
      setIsResendingRecovery(false);
    }
  };

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Fetch Pass Holders from API
  const fetchPassHolders = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (debouncedSearch) params.append("search", debouncedSearch);
      if (selectedFilter !== "all") params.append("filter", selectedFilter);
      params.append("page", page.toString());
      params.append("limit", limit.toString());

      const res = await apiGet<AdminPassHoldersResponse>(`/admin/pass-holders?${params.toString()}`);
      setHolders(res.data.holders);
      setPagination(res.data.pagination);
      setSummary(res.data.summary);
    } catch (err: any) {
      toast.error(err.message || "Failed to load festival pass holders for delivery.");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [debouncedSearch, selectedFilter, page]);

  useEffect(() => {
    fetchPassHolders();
  }, [fetchPassHolders]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    fetchPassHolders();
  };

  // ── Multi-select Handlers ──
  const eligibleOnPage = useMemo(() => {
    return holders.filter((h) => h.isQrReady && h.ticketNumber);
  }, [holders]);

  const isAllEligibleSelected = useMemo(() => {
    if (eligibleOnPage.length === 0) return false;
    return eligibleOnPage.every((h) => selectedHolderIds.has(h.id));
  }, [eligibleOnPage, selectedHolderIds]);

  const handleToggleSelectAll = () => {
    if (isAllEligibleSelected) {
      // Unselect all on current page
      setSelectedHolderIds((prev) => {
        const next = new Set(prev);
        eligibleOnPage.forEach((h) => next.delete(h.id));
        return next;
      });
    } else {
      // Select all eligible on current page
      setSelectedHolderIds((prev) => {
        const next = new Set(prev);
        eligibleOnPage.forEach((h) => next.add(h.id));
        return next;
      });
    }
  };

  const handleToggleHolder = (holderId: string) => {
    setSelectedHolderIds((prev) => {
      const next = new Set(prev);
      if (next.has(holderId)) {
        next.delete(holderId);
      } else {
        next.add(holderId);
      }
      return next;
    });
  };

  const handleClearSelection = () => {
    setSelectedHolderIds(new Set());
  };

  // ── View QR Handler ──
  const handleOpenViewQr = async (holder: AdminPassHolderItem) => {
    setViewingHolder(holder);
    setViewQrDataUrl(null);
    setIsLoadingViewQr(true);
    try {
      const res = await apiGet<{
        status: string;
        data: { qrDataUrl: string; ticketNumber: string };
      }>(`/admin/pass-holders/${holder.id}/qr`);
      setViewQrDataUrl(res.data.qrDataUrl);
    } catch (err: any) {
      toast.error(err.message || "Failed to load QR image for pass holder");
    } finally {
      setIsLoadingViewQr(false);
    }
  };

  // ── Individual Send QR Handler ──
  const handleOpenIndividualSend = (holder: AdminPassHolderItem) => {
    setIndividualSendHolder(holder);
    setCustomRecipientEmail(holder.email || "");
    setIndividualResult(null);
  };

  const handleExecuteIndividualSend = async () => {
    if (!individualSendHolder) return;

    if (customRecipientEmail.trim() !== "") {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(customRecipientEmail.trim())) {
        toast.error("Please enter a valid recipient email address format.");
        return;
      }
    }

    setIsSendingIndividual(true);
    try {
      const isResend = sessionSentHolders.has(individualSendHolder.id);
      const res = await apiPost<{
        status: string;
        simulated: boolean;
        message: string;
        preview: any;
      }>(`/admin/pass-holders/${individualSendHolder.id}/send-qr`, {
        recipientEmail: customRecipientEmail.trim() || undefined,
        isResend,
      });

      setIndividualResult(res);
      setSessionSentHolders((prev) => {
        const next = new Map(prev);
        next.set(individualSendHolder.id, {
          status: res.status || "SENT",
          message: res.message || "Dispatched",
          timestamp: new Date(),
        });
        return next;
      });

      toast.success(
        res.simulated
          ? `Simulated QR delivery for ${individualSendHolder.fullName}. No real emails sent.`
          : `QR email dispatched to ${customRecipientEmail.trim() || individualSendHolder.email}.`
      );
    } catch (err: any) {
      toast.error(err.message || "Failed to deliver QR email to pass holder");
    } finally {
      setIsSendingIndividual(false);
    }
  };

  // ── Multi-Select Send Handler ──
  const handleExecuteSendSelected = async () => {
    const ids = Array.from(selectedHolderIds);
    if (ids.length === 0) return;

    setIsSendingSelected(true);
    try {
      const res = await apiPost<{
        success: boolean;
        simulated: boolean;
        total: number;
        sent: number;
        failed: number;
        skipped: number;
        message: string;
        details: any[];
      }>("/admin/pass-holders/bulk-send-qr", {
        holderIds: ids,
      });

      setSelectedBulkResult(res);
      setIsConfirmSelectedOpen(false);

      // Record session sent
      setSessionSentHolders((prev) => {
        const next = new Map(prev);
        res.details.forEach((d) => {
          if (d.success) {
            next.set(d.holderId, {
              status: d.status || "SENT",
              message: d.message || "Sent",
              timestamp: new Date(),
            });
          }
        });
        return next;
      });

      toast.success(
        res.simulated
          ? `Bulk simulated dispatch completed for ${res.sent} holder(s). Zero real emails sent.`
          : `Bulk dispatch completed: ${res.sent} sent, ${res.failed} failed.`
      );
    } catch (err: any) {
      toast.error(err.message || "Bulk QR delivery operation failed.");
    } finally {
      setIsSendingSelected(false);
    }
  };

  // ── Send QR to All Handler ──
  const handleExecuteSendAll = async () => {
    setIsSendingAll(true);
    try {
      const res = await apiPost<{
        success: boolean;
        simulated: boolean;
        totalEligible: number;
        sent: number;
        failed: number;
        skipped: number;
        message: string;
        details: any[];
      }>("/admin/pass-holders/send-all-eligible-qr");

      setSendAllResult(res);
      setIsConfirmSendAllOpen(false);

      // Record session sent
      setSessionSentHolders((prev) => {
        const next = new Map(prev);
        res.details.forEach((d) => {
          if (d.success) {
            next.set(d.holderId, {
              status: d.status || "SENT",
              message: d.message || "Sent",
              timestamp: new Date(),
            });
          }
        });
        return next;
      });

      toast.success(
        res.simulated
          ? `Simulated bulk QR delivery to all ${res.sent} eligible holder(s). Zero real emails sent.`
          : `Delivered QR emails to ${res.sent} eligible holder(s).`
      );
    } catch (err: any) {
      toast.error(err.message || "Send QR to All operation failed.");
    } finally {
      setIsSendingAll(false);
    }
  };

  // ── 5. Manual Send QR Handlers ──
  const handleOpenManualSend = () => {
    setIsManualSendOpen(true);
    setManualSearchQuery("");
    setManualSearchResults([]);
    setManualSelectedHolder(null);
    setManualRecipientEmail("");
    setIsManualConfirmOpen(false);
    setManualDeliveryResult(null);
  };

  const handleSearchManualHolders = async (query: string) => {
    setManualSearchQuery(query);
    if (!query || query.trim().length < 2) {
      setManualSearchResults([]);
      return;
    }

    setIsSearchingManual(true);
    try {
      const res = await apiGet<AdminPassHoldersResponse>(
        `/admin/pass-holders?search=${encodeURIComponent(query.trim())}&filter=confirmed&limit=8`
      );
      setManualSearchResults(res.data.holders || []);
    } catch {
      // Fallback search against loaded holders
      const q = query.trim().toLowerCase();
      const localMatches = holders.filter(
        (h) =>
          h.fullName.toLowerCase().includes(q) ||
          (h.email && h.email.toLowerCase().includes(q)) ||
          (h.ticketNumber && h.ticketNumber.toLowerCase().includes(q)) ||
          (h.passPurchase?.passNumber && h.passPurchase.passNumber.toLowerCase().includes(q))
      );
      setManualSearchResults(localMatches);
    } finally {
      setIsSearchingManual(false);
    }
  };

  const handleSelectManualHolder = (holder: AdminPassHolderItem) => {
    setManualSelectedHolder(holder);
    setManualRecipientEmail(holder.email || "");
    setManualSearchResults([]);
    setManualSearchQuery("");
  };

  const handlePromptManualConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualSelectedHolder) {
      toast.error("Please select a confirmed Festival Pass holder first.");
      return;
    }
    const emailToValidate = manualRecipientEmail.trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(emailToValidate)) {
      toast.error("Please enter a valid recipient email address format.");
      return;
    }
    setIsManualConfirmOpen(true);
  };

  const handleExecuteManualSend = async () => {
    if (!manualSelectedHolder) return;

    setIsSendingManual(true);
    try {
      const res = await apiPost<{
        status: string;
        simulated: boolean;
        message: string;
        recipient?: string;
        preview?: any;
      }>(`/admin/pass-holders/${manualSelectedHolder.id}/send-qr`, {
        recipientEmail: manualRecipientEmail.trim(),
        isResend: true,
      });

      setSessionSentHolders((prev) => {
        const next = new Map(prev);
        next.set(manualSelectedHolder.id, {
          status: res.status || "SENT",
          message: res.message || "Manual Delivery Dispatched",
          timestamp: new Date(),
        });
        return next;
      });

      setManualDeliveryResult({
        holderName: manualSelectedHolder.fullName,
        ticketNumber: manualSelectedHolder.ticketNumber || "N/A",
        registeredEmail: manualSelectedHolder.email || "None",
        recipientEmail: manualRecipientEmail.trim(),
        simulated: res.simulated,
        message: "QR delivery prepared successfully.",
        timestamp: new Date(),
      });

      setIsManualConfirmOpen(false);
      toast.success("QR delivery prepared successfully.");
    } catch (err: any) {
      toast.error(err.message || "Failed to process manual QR delivery.");
    } finally {
      setIsSendingManual(false);
    }
  };

  // Copy Ticket
  const handleCopyTicket = (ticketNumber: string) => {
    navigator.clipboard.writeText(ticketNumber);
    setCopiedTicket(true);
    toast.success("Ticket number copied to clipboard");
    setTimeout(() => setCopiedTicket(false), 2000);
  };

  return (
    <div className="space-y-4">
      {/* ── Page Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <Send className="size-5 text-purple-400" />
              QR Delivery Management
            </h2>
            <Badge className="bg-purple-500/20 text-purple-300 border border-purple-500/35 text-[11px] font-semibold">
              Delivery Center
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-white/60 mt-1">
            Manage, verify, and resend Festival Pass QR credential emails to confirmed pass holders.
          </p>
        </div>

        {/* Global Action: Refresh, Manual Send QR, Send QR to All */}
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isLoading || isRefreshing}
            className="cursor-pointer border-white/10 hover:bg-white/[0.08] text-white text-xs h-9 gap-1.5"
          >
            <RefreshCw className={`size-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            Refresh
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleOpenManualSend}
            className="cursor-pointer border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 text-purple-300 font-semibold text-xs h-9 gap-1.5 shadow-sm"
          >
            <Mail className="size-3.5 text-purple-400" />
            Manual Send QR
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={() => setIsConfirmSendAllOpen(true)}
            disabled={isLoading || summary.qrReadyCount === 0}
            className="cursor-pointer bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-semibold text-xs h-9 shadow-lg shadow-purple-500/20 gap-1.5"
          >
            <Send className="size-3.5" />
            Send QR to All ({summary.qrReadyCount})
          </Button>
        </div>
      </div>

      {/* ── Environment Safety Banner ── */}
      <div className="p-3.5 rounded-xl bg-purple-950/40 border border-purple-500/30 flex items-start gap-3">
        <ShieldCheck className="size-5 text-purple-400 shrink-0 mt-0.5" />
        <div className="space-y-0.5 text-xs">
          <span className="font-bold text-purple-200">
            Email Delivery Infrastructure: Simulation Mode Active
          </span>
          <p className="text-purple-300/80 leading-relaxed">
            Real SMTP delivery is safely disabled (<code className="font-mono text-purple-200">QR_PASS_EMAIL_ENABLED=false</code>).
            All individual and bulk Send actions generate full visual delivery previews and validation logs without emailing actual attendees.
          </p>
        </div>
      </div>

      {/* ── Delivery KPI Metrics ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="border border-white/[0.08] bg-[#16112c] p-4 shadow-lg">
          <span className="text-[11px] font-bold uppercase tracking-wider text-white/50 block">
            Total Pass Holders
          </span>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-black text-white">{summary.totalHolders}</span>
            <Badge variant="outline" className="text-[10px] border-white/15 text-white/70">
              All Orders
            </Badge>
          </div>
        </Card>

        <Card className="border border-white/[0.08] bg-[#16112c] p-4 shadow-lg">
          <span className="text-[11px] font-bold uppercase tracking-wider text-white/50 block">
            QR Ready (Eligible)
          </span>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-black text-emerald-400">{summary.qrReadyCount}</span>
            <Badge variant="outline" className="text-[10px] border-emerald-500/30 text-emerald-400 bg-emerald-500/10">
              Deliverable
            </Badge>
          </div>
        </Card>

        <Card className="border border-white/[0.08] bg-[#16112c] p-4 shadow-lg">
          <span className="text-[11px] font-bold uppercase tracking-wider text-white/50 block">
            Confirmed Pass Holders
          </span>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-black text-cyan-300">{summary.confirmedCount}</span>
            <Badge variant="outline" className="text-[10px] border-cyan-500/30 text-cyan-400 bg-cyan-500/10">
              Paid Passes
            </Badge>
          </div>
        </Card>

        <Card className="border border-white/[0.08] bg-[#16112c] p-4 shadow-lg">
          <span className="text-[11px] font-bold uppercase tracking-wider text-white/50 block">
            Missing Email
          </span>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-black text-orange-400">{summary.missingEmailCount}</span>
            <Badge variant="outline" className="text-[10px] border-orange-500/30 text-orange-400 bg-orange-500/10">
              Ineligible
            </Badge>
          </div>
        </Card>
      </div>

      {/* ── Recover / Resend Existing QR by Order ID ── */}
      <Card className="border border-purple-500/25 bg-gradient-to-r from-[#181033] via-[#140f26] to-[#120e24] p-5 rounded-2xl shadow-xl shadow-purple-950/20">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-purple-500/20 text-purple-400">
                <Search className="size-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white tracking-tight">
                  Recover / Resend QR
                </h3>
                <p className="text-xs text-white/60">
                  Find an existing Festival Pass by Order ID and resend the same QR.
                </p>
              </div>
            </div>
          </div>

          {/* Search Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSearchRecovery();
            }}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
          >
            <div className="relative flex-1">
              <Input
                value={recoveryOrderId}
                onChange={(e) => {
                  setRecoveryOrderId(e.target.value);
                  if (recoveryError) setRecoveryError(null);
                }}
                placeholder="EUPH-2026-PAS-XXXXXX"
                className="bg-[#100c1f] border-white/15 text-white font-mono text-xs h-10 uppercase placeholder:normal-case placeholder:font-sans placeholder:text-white/30"
              />
            </div>
            <Button
              type="submit"
              disabled={isSearchingRecovery || !recoveryOrderId.trim()}
              className="bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs h-10 px-4 gap-1.5 cursor-pointer shadow-md shadow-purple-600/20"
            >
              {isSearchingRecovery ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  Searching...
                </>
              ) : (
                <>
                  <Search className="size-3.5" />
                  Find Pass
                </>
              )}
            </Button>
            {recoveredPass && (
              <Button
                type="button"
                variant="outline"
                onClick={handleClearRecovery}
                className="border-white/10 text-white/60 hover:text-white text-xs h-10 px-3 cursor-pointer"
              >
                Clear
              </Button>
            )}
          </form>

          {/* Error Message if any */}
          {recoveryError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
              <AlertTriangle className="size-4 shrink-0 text-rose-400" />
              <span>{recoveryError}</span>
            </div>
          )}

          {/* Recovered Pass Result Card */}
          {recoveredPass && (
            <div className="p-4 rounded-xl bg-[#0e0a1a] border border-purple-500/30 space-y-4 animate-in fade-in slide-in-from-top-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="size-4 text-emerald-400" />
                  <span className="text-xs font-bold text-white uppercase tracking-wider">
                    Existing Pass Identified
                  </span>
                  <Badge variant="outline" className="text-[10px] border-emerald-500/30 text-emerald-300 bg-emerald-500/10">
                    {recoveredPass.status}
                  </Badge>
                  <Badge variant="outline" className="text-[10px] border-purple-500/30 text-purple-300 bg-purple-500/10">
                    {recoveredPass.orderSource}
                  </Badge>
                </div>

                <div className="text-xs text-white/50">
                  Registered: {new Date(recoveredPass.createdAt).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </div>
              </div>

              {/* Grid of details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                  <span className="text-white/40 block text-[11px]">Recipient Name</span>
                  <span className="font-semibold text-white truncate block">{recoveredPass.fullName}</span>
                </div>

                <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                  <span className="text-white/40 block text-[11px]">Email Address</span>
                  <span className="font-medium text-pink-300 truncate block font-mono text-[11px]">{recoveredPass.email || "Missing"}</span>
                </div>

                <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                  <span className="text-white/40 block text-[11px]">Contact Number</span>
                  <span className="font-medium text-white truncate block font-mono text-[11px]">{recoveredPass.phone || "N/A"}</span>
                </div>

                <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                  <span className="text-white/40 block text-[11px]">Order ID</span>
                  <span className="font-bold text-cyan-300 font-mono text-[11px] block">{recoveredPass.orderId}</span>
                </div>
              </div>

              {/* Holder Info & Actions */}
              {recoveredPass.holders && recoveredPass.holders.length > 0 && (
                <div className="space-y-3 pt-1">
                  {recoveredPass.holders.map((holder: any) => (
                    <div
                      key={holder.id}
                      className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3">
                        <div className="p-2 rounded-md bg-purple-500/10 text-purple-400">
                          <QrCode className="size-4" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-white text-xs">{holder.fullName}</span>
                            <Badge className="font-mono text-[10px] bg-purple-500/20 text-purple-300 border-none">
                              {holder.ticketNumber || "NO-TICKET"}
                            </Badge>
                            <Badge variant="outline" className="text-[10px] border-emerald-500/30 text-emerald-400">
                              QR READY
                            </Badge>
                          </div>
                          <span className="text-[11px] text-white/50 font-mono">
                            {holder.email} · {holder.phone}
                          </span>
                        </div>
                      </div>

                      {/* Action Buttons: View QR, Download QR, Resend QR */}
                      <div className="flex items-center gap-2 self-end sm:self-auto">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenRecoveredViewQr(holder)}
                          className="border-white/10 hover:bg-white/10 text-white text-xs h-8 gap-1.5 cursor-pointer"
                        >
                          <Eye className="size-3.5 text-cyan-400" />
                          View QR
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleDownloadRecoveredQr(holder, recoveredPass.orderId)}
                          className="border-white/10 hover:bg-white/10 text-white text-xs h-8 gap-1.5 cursor-pointer"
                        >
                          <Download className="size-3.5 text-emerald-400" />
                          Download QR
                        </Button>

                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleOpenResendConfirm(holder)}
                          className="bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs h-8 gap-1.5 cursor-pointer shadow-sm shadow-purple-600/30"
                        >
                          <Send className="size-3.5" />
                          Resend QR
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* ── Search, Filters & Bulk Actions Bar ── */}
      <div className="p-4 rounded-2xl bg-[#16112c] border border-white/[0.08] shadow-lg flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        {/* Search Input */}
        <div className="relative flex-1">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by holder name, email, ticket number, order ID..."
            className="pl-9 bg-[#140f26] border-white/10 text-white text-xs h-9 placeholder:text-white/30"
          />
        </div>

        {/* Filter Dropdown */}
        <div className="w-full md:w-56">
          <Select
            value={selectedFilter}
            onValueChange={(val) => {
              setSelectedFilter(val);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full bg-[#140f26] border-white/10 text-white text-xs h-9">
              <SelectValue placeholder="Filter Holders" />
            </SelectTrigger>
            <SelectContent className="bg-[#140f26] border-white/10 text-white text-xs">
              <SelectItem value="all">All Pass Holders</SelectItem>
              <SelectItem value="qr_ready">QR Ready (Eligible for delivery)</SelectItem>
              <SelectItem value="confirmed">Confirmed Pass Holders</SelectItem>
              <SelectItem value="missing_email">Missing / Invalid Email</SelectItem>
              <SelectItem value="unconfirmed">Pending / Unconfirmed</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Multi-Select Action: Send Selected */}
        <Button
          type="button"
          disabled={selectedHolderIds.size === 0}
          onClick={() => setIsConfirmSelectedOpen(true)}
          className={`cursor-pointer font-semibold text-xs h-9 gap-1.5 transition-all ${
            selectedHolderIds.size > 0
              ? "bg-purple-600 hover:bg-purple-500 text-white shadow-md shadow-purple-500/25"
              : "bg-white/[0.05] text-white/30 border border-white/10 cursor-not-allowed"
          }`}
        >
          <Send className="size-3.5" />
          Send Selected ({selectedHolderIds.size})
        </Button>
      </div>

      {/* ── Active Selection Toolbar ── */}
      {selectedHolderIds.size > 0 && (
        <div className="px-4 py-2 rounded-xl bg-purple-900/30 border border-purple-500/30 flex items-center justify-between text-xs animate-in fade-in">
          <div className="flex items-center gap-2 text-purple-200">
            <CheckCircle2 className="size-4 text-purple-400" />
            <span className="font-semibold">{selectedHolderIds.size}</span> pass holder(s) selected for bulk QR dispatch.
          </div>
          <button
            type="button"
            onClick={handleClearSelection}
            className="text-purple-300 hover:text-white underline font-medium cursor-pointer"
          >
            Clear selection
          </button>
        </div>
      )}

      {/* ── Pass Holders Table ── */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#16112c] overflow-hidden shadow-xl">
        <Table>
          <TableHeader className="bg-[#140f26] border-b border-white/[0.08]">
            <TableRow className="hover:bg-transparent border-none">
              <TableHead className="w-10 text-center">
                <Checkbox
                  checked={isAllEligibleSelected}
                  onCheckedChange={handleToggleSelectAll}
                  aria-label="Select all eligible holders"
                  className="border-white/30 data-[state=checked]:bg-purple-600 data-[state=checked]:border-purple-600"
                />
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50">
                Pass Holder
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50">
                Ticket Number
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50">
                Order & Status
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50 text-center">
                QR Readiness
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50">
                Delivery Status
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50 text-right pr-4">
                Actions
              </TableHead>
            </TableRow>
          </TableHeader>

          <TableBody className="divide-y divide-white/[0.05]">
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={7} className="py-20 text-center">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Loader2 className="size-6 animate-spin text-purple-400" />
                    <span className="text-xs text-white/50">Loading pass holders...</span>
                  </div>
                </TableCell>
              </TableRow>
            ) : holders.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-20 text-center">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Users className="size-8 text-white/20" />
                    <p className="text-sm font-semibold text-white/80">No pass holders found</p>
                    <p className="text-xs text-white/40 max-w-sm">
                      {search.trim() || selectedFilter !== "all"
                        ? "No pass holders match your selected search or filter criteria."
                        : "No festival pass holders are currently registered in the database."}
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              holders.map((holder) => {
                const isSelected = selectedHolderIds.has(holder.id);
                const isEligible = Boolean(holder.isQrReady && holder.ticketNumber);
                const sessionSent = sessionSentHolders.get(holder.id);

                return (
                  <TableRow
                    key={holder.id}
                    className={`hover:bg-white/[0.02] border-white/[0.05] transition-colors ${
                      isSelected ? "bg-purple-950/20" : ""
                    }`}
                  >
                    {/* Multi-Select Checkbox */}
                    <TableCell className="text-center">
                      <Checkbox
                        checked={isSelected}
                        disabled={!isEligible}
                        onCheckedChange={() => handleToggleHolder(holder.id)}
                        className={`border-white/30 data-[state=checked]:bg-purple-600 data-[state=checked]:border-purple-600 ${
                          !isEligible ? "opacity-30 cursor-not-allowed" : ""
                        }`}
                      />
                    </TableCell>

                    {/* Holder Info */}
                    <TableCell>
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-xs text-white">{holder.fullName}</span>
                          <span className="text-[10px] text-white/40 font-mono">
                            #{holder.holderIndex}
                          </span>
                        </div>
                        <div className="text-[11px] text-white/50 flex items-center gap-2">
                          <span className="flex items-center gap-1">
                            <Mail className="size-3 text-white/40" />
                            {holder.email || <span className="text-red-400 font-mono">Missing email</span>}
                          </span>
                          {holder.phone && (
                            <span className="text-white/30 font-mono">· {holder.phone}</span>
                          )}
                        </div>
                      </div>
                    </TableCell>

                    {/* Ticket Number */}
                    <TableCell>
                      {holder.ticketNumber ? (
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-xs font-semibold text-cyan-300 bg-cyan-500/10 border border-cyan-500/20 px-2 py-0.5 rounded select-all">
                            {holder.ticketNumber}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyTicket(holder.ticketNumber!)}
                            className="size-6 rounded flex items-center justify-center hover:bg-white/10 text-white/40 hover:text-white transition-colors cursor-pointer"
                            title="Copy ticket number"
                          >
                            <Copy className="size-3" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-white/30 font-mono italic">Not assigned</span>
                      )}
                    </TableCell>

                    {/* Order Number & Status */}
                    <TableCell>
                      <div className="space-y-1">
                        <span className="font-mono text-xs text-white/70 block">
                          {holder.passPurchase?.passNumber || "N/A"}
                        </span>
                        <Badge
                          variant="outline"
                          className={`text-[9px] font-bold ${
                            holder.passPurchase?.status === "CONFIRMED"
                              ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                              : holder.passPurchase?.status === "PENDING"
                              ? "bg-amber-500/10 text-amber-400 border-amber-500/30"
                              : "bg-red-500/10 text-red-400 border-red-500/30"
                          }`}
                        >
                          {holder.passPurchase?.status || "UNKNOWN"}
                        </Badge>
                      </div>
                    </TableCell>

                    {/* QR Readiness Badge */}
                    <TableCell className="text-center">
                      {isEligible ? (
                        <Badge className="text-[10px] bg-emerald-500/15 text-emerald-300 border-emerald-500/30 gap-1 font-semibold">
                          <CheckCircle2 className="size-3" />
                          QR Ready
                        </Badge>
                      ) : !holder.email || holder.email.trim() === "" ? (
                        <Badge variant="outline" className="text-[10px] border-red-500/30 text-red-400 bg-red-500/10 gap-1 font-semibold">
                          <XCircle className="size-3" />
                          Missing Email
                        </Badge>
                      ) : holder.passPurchase?.status !== "CONFIRMED" ? (
                        <Badge variant="outline" className="text-[10px] border-amber-500/30 text-amber-400 bg-amber-500/10 gap-1 font-semibold">
                          <AlertTriangle className="size-3" />
                          Order Pending
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-[10px] border-slate-500/30 text-slate-400 bg-slate-500/10 gap-1 font-semibold">
                          <AlertTriangle className="size-3" />
                          No Ticket/QR
                        </Badge>
                      )}
                    </TableCell>

                    {/* Delivery Status */}
                    <TableCell>
                      {sessionSent ? (
                        <div className="space-y-0.5">
                          <span className="text-[11px] font-semibold text-purple-300 bg-purple-500/10 border border-purple-500/20 px-2 py-0.5 rounded inline-block">
                            Sent (Simulated)
                          </span>
                          <span className="text-[9px] text-white/40 block">
                            {sessionSent.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </span>
                        </div>
                      ) : isEligible ? (
                        <span className="text-xs text-white/60">Ready to dispatch</span>
                      ) : (
                        <span className="text-xs text-white/30 italic">Not deliverable</span>
                      )}
                    </TableCell>

                    {/* Actions: View QR & Send QR */}
                    <TableCell className="text-right pr-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleOpenViewQr(holder)}
                          disabled={!holder.hasQr && !holder.ticketNumber}
                          className="h-8 px-2 text-xs font-semibold text-white/70 hover:text-white hover:bg-white/10 gap-1 cursor-pointer"
                        >
                          <Eye className="size-3 text-cyan-400" />
                          View QR
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenIndividualSend(holder)}
                          disabled={!isEligible}
                          className={`h-8 px-2.5 text-xs font-semibold gap-1 cursor-pointer transition-colors ${
                            sessionSent
                              ? "border-purple-500/30 text-purple-300 bg-purple-500/10 hover:bg-purple-500/20"
                              : "border-white/10 hover:bg-purple-600 hover:text-white text-white"
                          }`}
                        >
                          <Send className="size-3" />
                          {sessionSent ? "Resend QR" : "Send QR"}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>

        {/* ── Pagination Footer ── */}
        <div className="p-4 border-t border-white/[0.08] bg-[#140f26] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-white/60">
          <div>
            Showing{" "}
            <span className="font-semibold text-white">
              {holders.length > 0 ? (pagination.page - 1) * pagination.limit + 1 : 0}
            </span>{" "}
            to{" "}
            <span className="font-semibold text-white">
              {Math.min(pagination.page * pagination.limit, pagination.total)}
            </span>{" "}
            of <span className="font-semibold text-white">{pagination.total}</span> pass holders
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={pagination.page <= 1 || isLoading}
              className="h-8 px-2.5 text-xs border-white/10 hover:bg-white/10 text-white cursor-pointer"
            >
              <ChevronLeft className="size-3.5 mr-1" />
              Previous
            </Button>

            <span className="px-2 text-xs font-mono text-white/70">
              {pagination.page} / {pagination.totalPages}
            </span>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              disabled={pagination.page >= pagination.totalPages || isLoading}
              className="h-8 px-2.5 text-xs border-white/10 hover:bg-white/10 text-white cursor-pointer"
            >
              Next
              <ChevronRight className="size-3.5 ml-1" />
            </Button>
          </div>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────
          1. VIEW QR DIALOG
      ───────────────────────────────────────────────────────────── */}
      <Dialog open={!!viewingHolder} onOpenChange={(open) => !open && setViewingHolder(null)}>
        <DialogContent className="sm:max-w-md bg-[#0e0a1a] border border-white/10 text-white p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-white">
              <QrCode className="size-4 text-cyan-400" />
              Pass Credential QR Code
            </DialogTitle>
            <DialogDescription className="text-xs text-white/50">
              Valid entry QR for {viewingHolder?.fullName}. Scannable at festival gates on active dates.
            </DialogDescription>
          </DialogHeader>

          {isLoadingViewQr ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2">
              <Loader2 className="size-8 animate-spin text-cyan-400" />
              <span className="text-xs text-white/50">Rendering Pass QR...</span>
            </div>
          ) : viewQrDataUrl && viewingHolder ? (
            <div className="py-3 flex flex-col items-center space-y-3">
              <div className="p-3 bg-white rounded-xl shadow-2xl">
                <img
                  src={viewQrDataUrl}
                  alt={`QR for ${viewingHolder.fullName}`}
                  className="size-52 sm:size-60 object-contain"
                />
              </div>

              <div className="text-center space-y-1">
                <p className="font-extrabold text-sm text-white">{viewingHolder.fullName}</p>
                <div className="flex items-center justify-center gap-1.5 font-mono text-xs text-cyan-300">
                  <span>{viewingHolder.ticketNumber || "N/A"}</span>
                  <button
                    type="button"
                    onClick={() => handleCopyTicket(viewingHolder.ticketNumber || "")}
                    className="p-1 hover:bg-white/10 rounded cursor-pointer"
                  >
                    {copiedTicket ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3 text-white/40" />}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="py-12 text-center text-xs text-white/40">
              Failed to load QR code image.
            </div>
          )}

          <DialogFooter className="border-t border-white/10 pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setViewingHolder(null)}
              className="w-full border-white/10 hover:bg-white/10 text-white text-xs h-9 cursor-pointer"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─────────────────────────────────────────────────────────────
          2. INDIVIDUAL SEND QR DIALOG
      ───────────────────────────────────────────────────────────── */}
      <Dialog
        open={!!individualSendHolder}
        onOpenChange={(open) => !open && setIndividualSendHolder(null)}
      >
        <DialogContent className="sm:max-w-md bg-[#0e0a1a] border border-white/10 text-white p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-white">
              <Send className="size-4 text-purple-400" />
              {individualResult ? "QR Delivery Result" : "Send QR Email"}
            </DialogTitle>
            <DialogDescription className="text-xs text-white/50">
              {individualResult
                ? "Delivery operation result and preview."
                : `Confirm recipient email for pass holder ${individualSendHolder?.fullName}.`}
            </DialogDescription>
          </DialogHeader>

          {individualResult ? (
            <div className="space-y-3 py-2 text-xs">
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-2.5">
                <CheckCircle2 className="size-4 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <span className="font-semibold text-emerald-300">
                    {individualResult.simulated
                      ? "Delivery Preview Generated (Simulated)"
                      : "QR Email Dispatched"}
                  </span>
                  <p className="text-emerald-200/80 leading-relaxed">
                    {individualResult.message}
                  </p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#140f26] border border-white/[0.08] space-y-1.5 font-mono text-[11px]">
                <div className="flex justify-between">
                  <span className="text-white/40">Holder:</span>
                  <span className="text-white font-semibold">{individualResult.holderName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/40">Recipient:</span>
                  <span className="text-cyan-300">{individualResult.recipient}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/40">Ticket:</span>
                  <span className="text-white">{individualResult.ticketNumber || "N/A"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/40">Real Emails Sent:</span>
                  <span className="text-amber-300 font-bold">{individualResult.realEmailsSent}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3 py-2 text-xs">
              <div className="p-3 rounded-xl bg-purple-950/40 border border-purple-500/30 flex items-start gap-2.5">
                <Info className="size-4 text-purple-400 shrink-0 mt-0.5" />
                <p className="text-purple-300/80 leading-relaxed">
                  Real emails are disabled in local development. This will trigger the exact production template rendering pipeline in simulation mode.
                </p>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-white/50 block">
                  Recipient Email Address
                </label>
                <Input
                  type="email"
                  value={customRecipientEmail}
                  onChange={(e) => setCustomRecipientEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="bg-[#140f26] border-white/10 text-white text-xs h-9"
                />
                <span className="text-[10px] text-white/40 block">
                  Original database record for this holder remains intact.
                </span>
              </div>

              {individualSendHolder && (
                <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06] space-y-1 font-mono text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-white/40">Pass Holder:</span>
                    <span className="text-white font-semibold">{individualSendHolder.fullName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-white/40">Ticket Number:</span>
                    <span className="text-cyan-300">{individualSendHolder.ticketNumber || "N/A"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-white/40">Pass Order:</span>
                    <span className="text-white">{individualSendHolder.passPurchase?.passNumber || "N/A"}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter className="border-t border-white/10 pt-3">
            {individualResult ? (
              <Button
                type="button"
                onClick={() => setIndividualSendHolder(null)}
                className="w-full bg-purple-600 hover:bg-purple-500 text-white text-xs h-9 font-semibold cursor-pointer"
              >
                Done
              </Button>
            ) : (
              <div className="flex items-center justify-end gap-2 w-full">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIndividualSendHolder(null)}
                  disabled={isSendingIndividual}
                  className="border-white/10 hover:bg-white/10 text-white text-xs h-9 cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={handleExecuteIndividualSend}
                  disabled={isSendingIndividual || !customRecipientEmail.trim()}
                  className="bg-purple-600 hover:bg-purple-500 text-white text-xs h-9 font-semibold gap-1.5 cursor-pointer shadow-md"
                >
                  {isSendingIndividual ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" />
                      Sending...
                    </>
                  ) : (
                    <>
                      <Send className="size-3.5" />
                      Send QR Email
                    </>
                  )}
                </Button>
              </div>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─────────────────────────────────────────────────────────────
          3. SEND SELECTED CONFIRMATION & RESULTS DIALOG
      ───────────────────────────────────────────────────────────── */}
      <Dialog
        open={isConfirmSelectedOpen}
        onOpenChange={(open) => !isSendingSelected && setIsConfirmSelectedOpen(open)}
      >
        <DialogContent className="sm:max-w-md bg-[#0e0a1a] border border-white/10 text-white p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-white">
              <Users className="size-4 text-purple-400" />
              Confirm Bulk QR Delivery
            </DialogTitle>
            <DialogDescription className="text-xs text-white/50">
              You are about to send QR emails to {selectedHolderIds.size} selected pass holder(s).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="p-3 rounded-xl bg-purple-950/40 border border-purple-500/30 flex items-start gap-2.5">
              <ShieldCheck className="size-4 text-purple-400 shrink-0 mt-0.5" />
              <p className="text-purple-300/80 leading-relaxed">
                One failed email will not interrupt the remaining batch. Real email delivery is disabled in development (Simulation mode).
              </p>
            </div>
            <p className="text-white/70">
              Proceed with bulk delivery preview for these <strong>{selectedHolderIds.size}</strong> pass holders?
            </p>
          </div>

          <DialogFooter className="border-t border-white/10 pt-3 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsConfirmSelectedOpen(false)}
              disabled={isSendingSelected}
              className="border-white/10 hover:bg-white/10 text-white text-xs h-9 cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleExecuteSendSelected}
              disabled={isSendingSelected}
              className="bg-purple-600 hover:bg-purple-500 text-white text-xs h-9 font-semibold gap-1.5 cursor-pointer shadow-md"
            >
              {isSendingSelected ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  Processing Batch...
                </>
              ) : (
                <>
                  <Send className="size-3.5" />
                  Continue & Send ({selectedHolderIds.size})
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Selected Bulk Results Modal ── */}
      <Dialog
        open={!!selectedBulkResult}
        onOpenChange={(open) => !open && setSelectedBulkResult(null)}
      >
        <DialogContent className="sm:max-w-lg bg-[#0e0a1a] border border-white/10 text-white p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-white">
              <CheckCircle2 className="size-4 text-emerald-400" />
              Bulk Delivery Summary
            </DialogTitle>
            <DialogDescription className="text-xs text-white/50">
              Batch processing completed for {selectedBulkResult?.total} selected pass holders.
            </DialogDescription>
          </DialogHeader>

          {selectedBulkResult && (
            <div className="space-y-3 py-2 text-xs">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                  <span className="text-[10px] text-white/50 uppercase font-bold block">Sent (Simulated)</span>
                  <span className="text-lg font-black text-emerald-400">{selectedBulkResult.sent}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/20">
                  <span className="text-[10px] text-white/50 uppercase font-bold block">Failed</span>
                  <span className="text-lg font-black text-red-400">{selectedBulkResult.failed}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-white/[0.04] border border-white/[0.08]">
                  <span className="text-[10px] text-white/50 uppercase font-bold block">Skipped</span>
                  <span className="text-lg font-black text-white/70">{selectedBulkResult.skipped}</span>
                </div>
              </div>

              <div className="max-h-56 overflow-y-auto divide-y divide-white/[0.05] border border-white/[0.08] rounded-xl bg-[#140f26]">
                {selectedBulkResult.details.map((d, i) => (
                  <div key={i} className="p-2.5 flex items-center justify-between text-[11px]">
                    <div className="space-y-0.5 truncate pr-2">
                      <span className="font-semibold text-white block truncate">{d.holderName || d.holderId}</span>
                      <span className="text-white/40 font-mono text-[10px] truncate block">{d.email}</span>
                    </div>
                    <Badge
                      variant="outline"
                      className={`text-[9px] font-bold shrink-0 ${
                        d.success
                          ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                          : "bg-red-500/10 text-red-400 border-red-500/30"
                      }`}
                    >
                      {d.success ? "Success" : "Failed"}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          )}

          <DialogFooter className="border-t border-white/10 pt-3">
            <Button
              type="button"
              onClick={() => {
                setSelectedBulkResult(null);
                setSelectedHolderIds(new Set());
              }}
              className="w-full bg-purple-600 hover:bg-purple-500 text-white text-xs h-9 font-semibold cursor-pointer"
            >
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─────────────────────────────────────────────────────────────
          4. SEND QR TO ALL CONFIRMATION & RESULTS DIALOG
      ───────────────────────────────────────────────────────────── */}
      <Dialog
        open={isConfirmSendAllOpen}
        onOpenChange={(open) => !isSendingAll && setIsConfirmSendAllOpen(open)}
      >
        <DialogContent className="sm:max-w-md bg-[#0e0a1a] border border-white/10 text-white p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-white">
              <Send className="size-4 text-purple-400" />
              Send QR to All Eligible Festival Pass Holders?
            </DialogTitle>
            <DialogDescription className="text-xs text-white/50">
              Bulk delivery to all confirmed attendees across all confirmed festival pass purchases.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="p-3.5 rounded-xl bg-purple-950/40 border border-purple-500/30 space-y-1">
              <span className="text-sm font-black text-purple-200 block">
                {summary.qrReadyCount} eligible recipients
              </span>
              <p className="text-purple-300/80 leading-relaxed text-[11px]">
                Strict safety filter applied: Pending orders, cancelled orders, and holders missing valid email addresses are automatically excluded.
              </p>
            </div>

            <p className="text-white/70">
              Are you sure you want to proceed with full bulk delivery?
            </p>
          </div>

          <DialogFooter className="border-t border-white/10 pt-3 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsConfirmSendAllOpen(false)}
              disabled={isSendingAll}
              className="border-white/10 hover:bg-white/10 text-white text-xs h-9 cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleExecuteSendAll}
              disabled={isSendingAll}
              className="bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs h-9 font-semibold gap-1.5 cursor-pointer shadow-md"
            >
              {isSendingAll ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  Delivering to {summary.qrReadyCount} Holders...
                </>
              ) : (
                <>
                  <Send className="size-3.5" />
                  Continue & Send All
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Send All Results Modal ── */}
      <Dialog
        open={!!sendAllResult}
        onOpenChange={(open) => !open && setSendAllResult(null)}
      >
        <DialogContent className="sm:max-w-lg bg-[#0e0a1a] border border-white/10 text-white p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-white">
              <CheckCircle2 className="size-4 text-emerald-400" />
              Full Bulk Delivery Complete
            </DialogTitle>
            <DialogDescription className="text-xs text-white/50">
              Processed all {sendAllResult?.totalEligible} eligible festival pass holders.
            </DialogDescription>
          </DialogHeader>

          {sendAllResult && (
            <div className="space-y-3 py-2 text-xs">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                  <span className="text-[10px] text-white/50 uppercase font-bold block">Sent (Simulated)</span>
                  <span className="text-lg font-black text-emerald-400">{sendAllResult.sent}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/20">
                  <span className="text-[10px] text-white/50 uppercase font-bold block">Failed</span>
                  <span className="text-lg font-black text-red-400">{sendAllResult.failed}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-white/[0.04] border border-white/[0.08]">
                  <span className="text-[10px] text-white/50 uppercase font-bold block">Ineligible</span>
                  <span className="text-lg font-black text-white/70">{sendAllResult.skipped}</span>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-purple-950/40 border border-purple-500/30 flex items-start gap-2.5">
                <ShieldCheck className="size-4 text-purple-400 shrink-0 mt-0.5" />
                <p className="text-purple-300/80 leading-relaxed text-[11px]">
                  All recipient emails were simulated with zero real emails sent to attendees.
                </p>
              </div>

              <div className="max-h-56 overflow-y-auto divide-y divide-white/[0.05] border border-white/[0.08] rounded-xl bg-[#140f26]">
                {sendAllResult.details.map((d, i) => (
                  <div key={i} className="p-2.5 flex items-center justify-between text-[11px]">
                    <div className="space-y-0.5 truncate pr-2">
                      <span className="font-semibold text-white block truncate">{d.holderName || d.holderId}</span>
                      <span className="text-white/40 font-mono text-[10px] truncate block">{d.email} · {d.ticketNumber}</span>
                    </div>
                    <Badge
                      variant="outline"
                      className={`text-[9px] font-bold shrink-0 ${
                        d.success
                          ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                          : "bg-red-500/10 text-red-400 border-red-500/30"
                      }`}
                    >
                      {d.success ? "Simulated" : "Failed"}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          )}

          <DialogFooter className="border-t border-white/10 pt-3">
            <Button
              type="button"
              onClick={() => setSendAllResult(null)}
              className="w-full bg-purple-600 hover:bg-purple-500 text-white text-xs h-9 font-semibold cursor-pointer"
            >
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── 5. MANUAL QR DELIVERY MODAL ── */}
      <Dialog
        open={isManualSendOpen}
        onOpenChange={(open) => {
          if (!open && !isSendingManual) {
            setIsManualSendOpen(false);
          }
        }}
      >
        <DialogContent className="max-w-xl bg-[#16112c] border border-white/10 text-white rounded-2xl p-6 shadow-2xl">
          <DialogHeader className="space-y-1">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400">
                <Mail className="size-5" />
              </div>
              <div>
                <DialogTitle className="text-lg font-bold text-white tracking-tight">
                  MANUAL QR DELIVERY
                </DialogTitle>
                <DialogDescription className="text-xs text-white/60">
                  Search and select a confirmed Festival Pass holder, then specify the recipient email destination for this delivery.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {/* Result View when Send has Completed */}
          {manualDeliveryResult ? (
            <div className="py-4 space-y-4">
              <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-500/40 flex items-start gap-3">
                <CheckCircle2 className="size-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-emerald-300">
                    {manualDeliveryResult.message}
                  </h4>
                  <p className="text-xs text-white/70 leading-relaxed">
                    The festival pass QR credential has been successfully processed for dispatch.
                  </p>
                </div>
              </div>

              {/* Delivery Details Card */}
              <div className="p-4 rounded-xl bg-[#140f26] border border-white/[0.08] space-y-3 text-xs">
                <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
                  <span className="text-white/50 uppercase font-bold text-[10px] tracking-wider">Pass Holder</span>
                  <span className="font-bold text-white text-sm">{manualDeliveryResult.holderName}</span>
                </div>
                <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
                  <span className="text-white/50 uppercase font-bold text-[10px] tracking-wider">Ticket Number</span>
                  <span className="font-mono font-bold text-cyan-300 bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/20">
                    {manualDeliveryResult.ticketNumber}
                  </span>
                </div>
                <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
                  <span className="text-white/50 uppercase font-bold text-[10px] tracking-wider">Registered Email (DB)</span>
                  <span className="font-mono text-white/70">{manualDeliveryResult.registeredEmail}</span>
                </div>
                <div className="flex items-center justify-between pb-2 border-b border-white/[0.08]">
                  <span className="text-white/50 uppercase font-bold text-[10px] tracking-wider">Delivery Recipient</span>
                  <span className="font-mono font-bold text-emerald-300">{manualDeliveryResult.recipientEmail}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-white/50 uppercase font-bold text-[10px] tracking-wider">Delivery Mode</span>
                  <Badge variant="outline" className="text-[10px] bg-purple-500/15 text-purple-300 border-purple-500/30">
                    Manual · {manualDeliveryResult.simulated ? "Simulation Mode" : "Dispatched"}
                  </Badge>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-purple-950/30 border border-purple-500/20 text-[11px] text-purple-300/80 leading-relaxed">
                <Info className="size-3.5 inline mr-1 text-purple-400" />
                Note: The recipient email was used for this manual delivery only. The holder&apos;s stored registered email in the database remains unchanged.
              </div>

              <div className="pt-2 flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleOpenManualSend}
                  className="flex-1 cursor-pointer border-white/10 hover:bg-white/[0.08] text-white text-xs h-9 gap-1.5"
                >
                  <Mail className="size-3.5" />
                  Send Another Manual QR
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setIsManualSendOpen(false)}
                  className="flex-1 cursor-pointer bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs h-9"
                >
                  Close
                </Button>
              </div>
            </div>
          ) : (
            /* Input / Selection Form */
            <form onSubmit={handlePromptManualConfirm} className="space-y-4 py-2">
              {/* STEP 1: Holder Search & Selection */}
              <div className="space-y-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-white/50 flex items-center justify-between">
                  <span>1. Select Pass Holder</span>
                  {manualSelectedHolder && (
                    <button
                      type="button"
                      onClick={() => setManualSelectedHolder(null)}
                      className="text-cyan-400 hover:text-cyan-300 text-[10px] font-semibold underline cursor-pointer"
                    >
                      Change Holder
                    </button>
                  )}
                </label>

                {!manualSelectedHolder ? (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
                      <Input
                        value={manualSearchQuery}
                        onChange={(e) => handleSearchManualHolders(e.target.value)}
                        placeholder="Search by holder name, registered email, ticket number, order ID..."
                        className="pl-9 bg-[#140f26] border-white/10 text-white text-xs h-10 placeholder:text-white/30"
                      />
                      {isSearchingManual && (
                        <Loader2 className="size-4 absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-purple-400" />
                      )}
                    </div>

                    {/* Search Results Dropdown List */}
                    {manualSearchResults.length > 0 ? (
                      <div className="max-h-52 overflow-y-auto divide-y divide-white/[0.06] border border-white/[0.1] rounded-xl bg-[#140f26] shadow-xl">
                        {manualSearchResults.map((h) => (
                          <div
                            key={h.id}
                            onClick={() => handleSelectManualHolder(h)}
                            className="p-2.5 flex items-center justify-between hover:bg-white/[0.04] cursor-pointer transition-colors"
                          >
                            <div className="space-y-0.5 truncate pr-2">
                              <span className="font-semibold text-xs text-white block truncate">{h.fullName}</span>
                              <div className="flex items-center gap-2 text-[10px] text-white/50">
                                <span className="font-mono text-cyan-300">{h.ticketNumber || "No Ticket"}</span>
                                <span>·</span>
                                <span className="truncate">{h.email || "No Email"}</span>
                                {h.passPurchase?.passNumber && (
                                  <>
                                    <span>·</span>
                                    <span className="font-mono text-white/40">{h.passPurchase.passNumber}</span>
                                  </>
                                )}
                              </div>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectManualHolder(h);
                              }}
                              className="text-[11px] h-7 px-2.5 border-purple-500/30 text-purple-300 hover:bg-purple-500/20 cursor-pointer shrink-0"
                            >
                              Select
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : manualSearchQuery.trim().length >= 2 && !isSearchingManual ? (
                      <div className="p-4 text-center rounded-xl bg-white/[0.02] border border-white/[0.06] text-xs text-white/40">
                        No confirmed festival pass holders matched &quot;{manualSearchQuery}&quot;.
                      </div>
                    ) : (
                      <p className="text-[11px] text-white/40 px-1">
                        Type at least 2 characters to search across all confirmed attendees.
                      </p>
                    )}
                  </div>
                ) : (
                  /* Selected Holder Info Card */
                  <div className="p-3.5 rounded-xl bg-[#140f26] border border-purple-500/30 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <span className="text-[10px] uppercase font-bold text-white/40 tracking-wider">Selected Holder</span>
                        <h4 className="text-sm font-extrabold text-white">{manualSelectedHolder.fullName}</h4>
                      </div>
                      <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30 text-[10px] font-bold">
                        Confirmed Pass
                      </Badge>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1 border-t border-white/[0.06] text-xs">
                      <div>
                        <span className="text-[10px] text-white/40 uppercase font-semibold block">Ticket Number</span>
                        <span className="font-mono font-bold text-cyan-300">{manualSelectedHolder.ticketNumber || "N/A"}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-white/40 uppercase font-semibold block">Pass Order</span>
                        <span className="font-mono text-white/70 truncate block">{manualSelectedHolder.passPurchase?.passNumber || "N/A"}</span>
                      </div>
                    </div>

                    <div className="pt-1 border-t border-white/[0.06] flex items-center justify-between text-xs">
                      <div>
                        <span className="text-[10px] text-white/40 uppercase font-semibold block">Registered Email</span>
                        <span className="font-mono text-white/80">{manualSelectedHolder.email || "No email on record"}</span>
                      </div>
                      <Badge variant="outline" className="text-[10px] border-cyan-500/30 text-cyan-300 bg-cyan-500/10">
                        QR Ready
                      </Badge>
                    </div>
                  </div>
                )}
              </div>

              {/* STEP 2: Recipient Email Input */}
              {manualSelectedHolder && (
                <div className="space-y-2 pt-1">
                  <label className="text-[11px] font-bold uppercase tracking-wider text-white/50 block">
                    2. Recipient Email (Destination)
                  </label>
                  <Input
                    type="email"
                    required
                    value={manualRecipientEmail}
                    onChange={(e) => setManualRecipientEmail(e.target.value)}
                    placeholder="Enter recipient email address..."
                    className="bg-[#140f26] border-white/10 text-white text-xs h-10 font-mono"
                  />
                  <div className="p-2.5 rounded-lg bg-white/[0.02] border border-white/[0.06] text-[11px] text-white/50 leading-relaxed">
                    <span className="text-purple-300 font-semibold">Important Rule:</span> Specifying an alternate email delivers the pass to that address for this send only. The holder&apos;s stored registered email (<code className="font-mono text-white/80">{manualSelectedHolder.email}</code>) will not be modified.
                  </div>
                </div>
              )}

              {/* Form Action Buttons */}
              <DialogFooter className="border-t border-white/10 pt-3 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsManualSendOpen(false)}
                  disabled={isSendingManual}
                  className="cursor-pointer border-white/10 hover:bg-white/[0.08] text-white text-xs h-9"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={!manualSelectedHolder || !manualRecipientEmail.trim() || isSendingManual}
                  className={`cursor-pointer font-semibold text-xs h-9 gap-1.5 ${
                    manualSelectedHolder && manualRecipientEmail.trim()
                      ? "bg-purple-600 hover:bg-purple-500 text-white shadow-md shadow-purple-500/25"
                      : "bg-white/[0.05] text-white/30 border border-white/10 cursor-not-allowed"
                  }`}
                >
                  <Send className="size-3.5" />
                  Send QR
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* ── 5B. MANUAL SEND CONFIRMATION MODAL ── */}
      <Dialog open={isManualConfirmOpen} onOpenChange={setIsManualConfirmOpen}>
        <DialogContent className="max-w-md bg-[#16112c] border border-purple-500/30 text-white rounded-2xl p-6 shadow-2xl">
          <DialogHeader className="space-y-1">
            <div className="size-11 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400 flex items-center justify-center mx-auto mb-2">
              <Mail className="size-5" />
            </div>
            <DialogTitle className="text-base font-bold text-white text-center">
              Confirm Manual QR Dispatch
            </DialogTitle>
            <DialogDescription className="text-xs text-white/60 text-center">
              Please verify the recipient email address before dispatching the QR ticket.
            </DialogDescription>
          </DialogHeader>

          <div className="py-3 space-y-3">
            <div className="p-3.5 rounded-xl bg-[#140f26] border border-white/[0.08] space-y-2 text-xs">
              <div className="flex items-center justify-between pb-1.5 border-b border-white/[0.06]">
                <span className="text-white/50 text-[10px] uppercase font-bold">Holder</span>
                <span className="font-bold text-white">{manualSelectedHolder?.fullName}</span>
              </div>
              <div className="flex items-center justify-between pb-1.5 border-b border-white/[0.06]">
                <span className="text-white/50 text-[10px] uppercase font-bold">Ticket</span>
                <span className="font-mono text-cyan-300 font-semibold">{manualSelectedHolder?.ticketNumber}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-white/50 text-[10px] uppercase font-bold">Send QR To</span>
                <span className="font-mono font-bold text-emerald-300">{manualRecipientEmail}</span>
              </div>
            </div>

            <p className="text-xs text-white/70 text-center font-medium">
              Send this Festival Pass QR to:{" "}
              <span className="font-mono font-bold text-cyan-300 block mt-0.5">{manualRecipientEmail}</span>?
            </p>
          </div>

          <DialogFooter className="border-t border-white/10 pt-3 flex flex-row items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsManualConfirmOpen(false)}
              disabled={isSendingManual}
              className="flex-1 cursor-pointer border-white/10 hover:bg-white/[0.08] text-white text-xs h-9"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleExecuteManualSend}
              disabled={isSendingManual}
              className="flex-1 cursor-pointer bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs h-9 gap-1.5 shadow-md shadow-purple-500/25"
            >
              {isSendingManual ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  Dispatching...
                </>
              ) : (
                <>
                  <Send className="size-3.5" />
                  Confirm & Send
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Resend QR Confirmation Dialog (Feature #7) ── */}
      <Dialog open={isConfirmResendOpen} onOpenChange={setIsConfirmResendOpen}>
        <DialogContent className="sm:max-w-md bg-[#16112c] border border-purple-500/30 text-white p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-white flex items-center gap-2">
              <Send className="size-4 text-purple-400" />
              Resend the existing QR for this pass?
            </DialogTitle>
            <DialogDescription className="text-xs text-white/60">
              Please review recipient details before dispatching the existing QR credential.
            </DialogDescription>
          </DialogHeader>

          {targetResendHolder && (
            <div className="space-y-3 py-2 text-xs text-white/80">
              <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 space-y-2 font-mono">
                <div className="flex justify-between border-b border-white/[0.06] pb-1.5 font-sans">
                  <span className="text-white/50">Recipient:</span>
                  <strong className="text-white font-medium">{targetResendHolder.fullName}</strong>
                </div>
                <div className="flex justify-between border-b border-white/[0.06] pb-1.5 font-sans">
                  <span className="text-white/50">Order ID:</span>
                  <span className="text-cyan-300 font-mono font-medium">{recoveredPass?.orderId}</span>
                </div>
                <div className="flex justify-between border-b border-white/[0.06] pb-1.5 font-sans">
                  <span className="text-white/50">Ticket Number:</span>
                  <span className="text-purple-300 font-mono font-medium">{targetResendHolder.ticketNumber}</span>
                </div>
                <div className="flex justify-between font-sans">
                  <span className="text-white/50">Email Address:</span>
                  <span className="text-pink-300 font-mono font-medium">{targetResendHolder.email}</span>
                </div>
              </div>

              <div className="p-2.5 rounded-lg bg-purple-950/40 border border-purple-500/20 text-[11px] text-purple-300 flex items-start gap-2">
                <ShieldCheck className="size-4 shrink-0 text-purple-400 mt-0.5" />
                <span>
                  Reuses the exact original QR credential. In development mode, simulation preview is generated without real SMTP email dispatch.
                </span>
              </div>
            </div>
          )}

          <DialogFooter className="border-t border-white/10 pt-3 flex flex-col sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsConfirmResendOpen(false)}
              disabled={isResendingRecovery}
              className="flex-1 border-white/10 text-white/70 hover:text-white hover:bg-white/10 text-xs h-9 cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleExecuteRecoveredResend}
              disabled={isResendingRecovery}
              className="flex-1 bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs h-9 gap-1.5 cursor-pointer shadow-lg shadow-purple-600/20"
            >
              {isResendingRecovery ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  Dispatching...
                </>
              ) : (
                <>
                  <Send className="size-3.5" />
                  Resend QR
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default AdminQrDeliveryTab;

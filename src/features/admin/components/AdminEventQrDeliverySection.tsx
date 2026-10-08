import React, { useState, useEffect, useCallback } from "react";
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
  AlertTriangle,
  Copy,
  Loader2,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Download,
  Sparkles,
} from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import { toast } from "sonner";

export interface EventRegistrationItem {
  id: string;
  registrationNumber: string;
  fullName: string;
  email: string;
  phone: string;
  participantCategory?: string;
  collegeName?: string;
  status: string;
  isActive: boolean;
  eventId: string;
  eventName: string;
  eventDate: string;
  eventTime: string;
  eventVenue: string;
  hasQr: boolean;
  isQrReady: boolean;
  isValidEmail: boolean;
  hasEntered: boolean;
  enteredAt: string | null;
  entryGate: string | null;
  scannedBy: string | null;
  paymentStatus: string | null;
  qrEmailSent?: boolean;
  qrEmailSentAt?: string | null;
  createdAt: string;
}

export function AdminEventQrDeliverySection() {
  // Search & Filter State
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedEventId, setSelectedEventId] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [page, setPage] = useState(1);
  const limit = 15;

  // Data State
  const [registrations, setRegistrations] = useState<EventRegistrationItem[]>([]);
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    limit: 15,
    totalPages: 1,
  });
  const [stats, setStats] = useState({
    totalRegistrations: 0,
    standupCount: 0,
    magicCount: 0,
    confirmedCount: 0,
    withQrCount: 0,
    enteredCount: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // In-session delivery tracking
  const [sessionSentMap, setSessionSentMap] = useState<
    Map<string, { status: string; message: string; timestamp: Date }>
  >(new Map());

  // Dialogs
  // 1. View / Download QR
  const [viewingReg, setViewingReg] = useState<EventRegistrationItem | null>(null);
  const [viewQrDataUrl, setViewQrDataUrl] = useState<string | null>(null);
  const [isLoadingViewQr, setIsLoadingViewQr] = useState(false);
  const [copiedRegNo, setCopiedRegNo] = useState(false);

  // 2. Individual Send QR
  const [sendingReg, setSendingReg] = useState<EventRegistrationItem | null>(null);
  const [customRecipientEmail, setCustomRecipientEmail] = useState("");
  const [isSendingIndividual, setIsSendingIndividual] = useState(false);

  // 3. Bulk Send QR
  const [isBulkDialogOpen, setIsBulkDialogOpen] = useState(false);
  const [bulkEventStandup, setBulkEventStandup] = useState(true);
  const [bulkEventMagic, setBulkEventMagic] = useState(true);
  const [isSendingBulk, setIsSendingBulk] = useState(false);
  const [bulkResult, setBulkResult] = useState<{
    totalRegistrations: number;
    readyCount: number;
    skippedCount: number;
    validEmailCount: number;
    missingEmailCount: number;
    realEmailsSent: number;
    processed: any[];
    skipped: any[];
  } | null>(null);

  // 4. Backfill
  const [isBackfilling, setIsBackfilling] = useState(false);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Fetch Event Registrations
  const fetchEventRegistrations = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (debouncedSearch) params.append("search", debouncedSearch);
      if (selectedEventId !== "all") params.append("eventId", selectedEventId);
      if (selectedStatus !== "all") params.append("status", selectedStatus);
      params.append("page", page.toString());
      params.append("limit", limit.toString());

      const res = await apiGet<{
        status: string;
        data: {
          items: EventRegistrationItem[];
          pagination: typeof pagination;
          stats: typeof stats;
        };
      }>(`/admin/event-qr/registrations?${params.toString()}`);

      setRegistrations(res.data.items);
      setPagination(res.data.pagination);
      setStats(res.data.stats);
    } catch (err: any) {
      toast.error(err.message || "Failed to load event registrations.");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [debouncedSearch, selectedEventId, selectedStatus, page]);

  useEffect(() => {
    fetchEventRegistrations();
  }, [fetchEventRegistrations]);

  const handleRefresh = () => {
    setIsRefreshing(true);
    fetchEventRegistrations();
  };

  // Backfill Handler
  const handleRunBackfill = async () => {
    setIsBackfilling(true);
    try {
      const res = await apiPost<{
        success: boolean;
        message: string;
        totalFound: number;
        alreadyHadToken: number;
        newlyProvisioned: number;
        skippedUnconfirmed: number;
      }>("/admin/event-qr/backfill", {});

      toast.success(res.message || "QR Token backfill completed successfully.");
      fetchEventRegistrations();
    } catch (err: any) {
      toast.error(err.message || "Failed to execute backfill.");
    } finally {
      setIsBackfilling(false);
    }
  };

  // View QR Handler
  const handleOpenViewQr = async (reg: EventRegistrationItem) => {
    setViewingReg(reg);
    setViewQrDataUrl(null);
    setIsLoadingViewQr(true);
    try {
      const res = await apiGet<{
        status: string;
        data: {
          qrDataUrl: string;
          registration: any;
        };
      }>(`/admin/event-qr/${reg.id}/qr`);
      setViewQrDataUrl(res.data.qrDataUrl);
    } catch (err: any) {
      toast.error(err.message || "Failed to retrieve QR code for this event registration.");
    } finally {
      setIsLoadingViewQr(false);
    }
  };

  const handleDownloadQr = () => {
    if (!viewQrDataUrl || !viewingReg) return;
    const filename = `${viewingReg.registrationNumber}-QR.png`;
    const link = document.createElement("a");
    link.href = viewQrDataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success(`Downloaded ${filename}`);
  };

  const handleCopyRegNo = (regNo: string) => {
    navigator.clipboard.writeText(regNo);
    setCopiedRegNo(true);
    toast.success("Registration number copied");
    setTimeout(() => setCopiedRegNo(false), 2000);
  };

  // Single Send QR Handler
  const handleOpenSendDialog = (reg: EventRegistrationItem) => {
    setSendingReg(reg);
    setCustomRecipientEmail(reg.email || "");
  };

  const handleExecuteSingleSend = async (isResend: boolean = false) => {
    if (!sendingReg) return;
    const isResendTarget = isResend || Boolean(sessionSentMap.has(sendingReg.id) || sendingReg.qrEmailSent);
    setIsSendingIndividual(true);
    try {
      const res = await apiPost<{
        success: boolean;
        status: string;
        message: string;
        simulated?: boolean;
        recipient: string;
      }>(`/admin/event-qr/${sendingReg.id}/send`, {
        customRecipientEmail: customRecipientEmail.trim() !== (sendingReg.email || "").trim() ? customRecipientEmail.trim() : undefined,
        isResend: isResendTarget,
      });

      setSessionSentMap((prev) => {
        const next = new Map(prev);
        next.set(sendingReg.id, {
          status: res.status || "SENT",
          message: res.message || "Sent",
          timestamp: new Date(),
        });
        return next;
      });

      setSendingReg(null);
      toast.success(
        res.simulated
          ? `Simulated QR delivery for ${sendingReg.fullName} (${res.recipient}). Zero real emails sent.`
          : `Event QR pass email delivered to ${res.recipient}.`
      );
      fetchEventRegistrations();
    } catch (err: any) {
      toast.error(err.message || "Failed to deliver event QR email.");
    } finally {
      setIsSendingIndividual(false);
    }
  };

  // Bulk Send Handler
  const handleExecuteBulkSend = async () => {
    const selectedIds: string[] = [];
    if (bulkEventStandup) selectedIds.push("cultural-12");
    if (bulkEventMagic) selectedIds.push("cultural-11");

    if (selectedIds.length === 0) {
      toast.error("Please select at least one event for bulk dispatch.");
      return;
    }

    setIsSendingBulk(true);
    try {
      const res = await apiPost<{
        success: boolean;
        status: string;
        message: string;
        simulated?: boolean;
        summary: any;
        processedRegistrations: any[];
        skippedRegistrations: any[];
      }>("/admin/event-qr/bulk-send", {
        eventIds: selectedIds,
      });

      setBulkResult({
        totalRegistrations: res.summary.totalRegistrations,
        readyCount: res.summary.readyCount,
        skippedCount: res.summary.skippedCount,
        validEmailCount: res.summary.validEmailCount,
        missingEmailCount: res.summary.missingEmailCount,
        realEmailsSent: res.summary.realEmailsSent,
        processed: res.processedRegistrations || [],
        skipped: res.skippedRegistrations || [],
      });

      // Update session sent tracking
      setSessionSentMap((prev) => {
        const next = new Map(prev);
        (res.processedRegistrations || []).forEach((r) => {
          if (r.success) {
            next.set(r.registrationId, {
              status: r.status || "SENT",
              message: r.message || "Sent",
              timestamp: new Date(),
            });
          }
        });
        return next;
      });

      toast.success(
        res.simulated
          ? `Simulated bulk event QR dispatch for ${res.summary.readyCount} attendee(s). Zero real emails sent.`
          : `Delivered bulk event QR emails to ${res.summary.readyCount} attendee(s).`
      );
      fetchEventRegistrations();
    } catch (err: any) {
      toast.error(err.message || "Bulk delivery failed.");
    } finally {
      setIsSendingBulk(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* ── Environment Safety Banner ── */}
      <div className="p-3.5 rounded-xl bg-purple-950/40 border border-purple-500/30 flex items-start gap-3">
        <ShieldCheck className="size-5 text-purple-400 shrink-0 mt-0.5" />
        <div className="space-y-0.5 text-xs">
          <span className="font-bold text-purple-200">
            Event Pass QR Delivery: Standup Comedy & Magic Show
          </span>
          <p className="text-purple-300/80 leading-relaxed">
            Separate single-entry QR credential system for <strong>Standup Comedy (cultural-12)</strong> and <strong>Magic Show (cultural-11)</strong>.
            Existing registrations remain strictly preserved with their original registration numbers.
          </p>
        </div>
      </div>

      {/* ── Metric Summary Cards ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="border border-white/[0.08] bg-[#16112c] p-4 shadow-lg">
          <span className="text-[11px] font-bold uppercase tracking-wider text-white/50 block">
            Standup Comedy
          </span>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-black text-amber-400">
              {stats.standupCount}
            </span>
            <Badge variant="outline" className="text-[10px] border-amber-500/30 text-amber-300 bg-amber-500/10">
              28 Oct 2026
            </Badge>
          </div>
        </Card>

        <Card className="border border-white/[0.08] bg-[#16112c] p-4 shadow-lg">
          <span className="text-[11px] font-bold uppercase tracking-wider text-white/50 block">
            Magic Show
          </span>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-black text-purple-300">
              {stats.magicCount}
            </span>
            <Badge variant="outline" className="text-[10px] border-purple-500/30 text-purple-300 bg-purple-500/10">
              30 Oct 2026
            </Badge>
          </div>
        </Card>

        <Card className="border border-white/[0.08] bg-[#16112c] p-4 shadow-lg">
          <span className="text-[11px] font-bold uppercase tracking-wider text-white/50 block">
            QRs Provisioned
          </span>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-black text-emerald-400">
              {stats.withQrCount}
            </span>
            <Badge variant="outline" className="text-[10px] border-emerald-500/30 text-emerald-400 bg-emerald-500/10">
              Ready
            </Badge>
          </div>
        </Card>

        <Card className="border border-white/[0.08] bg-[#16112c] p-4 shadow-lg">
          <span className="text-[11px] font-bold uppercase tracking-wider text-white/50 block">
            Event Entries
          </span>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-black text-cyan-300">
              {stats.enteredCount}
            </span>
            <Badge variant="outline" className="text-[10px] border-cyan-500/30 text-cyan-400 bg-cyan-500/10">
              Entered
            </Badge>
          </div>
        </Card>
      </div>

      {/* ── Action & Filter Controls Bar ── */}
      <div className="p-4 rounded-2xl bg-[#16112c] border border-white/[0.08] shadow-lg space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-white/40" />
            <Input
              type="text"
              placeholder="Search by registration number, attendee name, email, or phone..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 bg-white/[0.04] border-white/10 text-white placeholder:text-white/40 text-xs h-9"
            />
          </div>

          {/* Event Filter */}
          <div className="w-full md:w-56">
            <Select value={selectedEventId} onValueChange={(val) => { setSelectedEventId(val); setPage(1); }}>
              <SelectTrigger className="bg-white/[0.04] border-white/10 text-white text-xs h-9">
                <SelectValue placeholder="All Festival Events" />
              </SelectTrigger>
              <SelectContent className="bg-[#1a1435] border-white/10 text-white text-xs">
                <SelectItem value="all">All Supported Events</SelectItem>
                <SelectItem value="cultural-12">Standup Comedy (28 Oct)</SelectItem>
                <SelectItem value="cultural-11">Magic Show (30 Oct)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Status Filter */}
          <div className="w-full md:w-40">
            <Select value={selectedStatus} onValueChange={(val) => { setSelectedStatus(val); setPage(1); }}>
              <SelectTrigger className="bg-white/[0.04] border-white/10 text-white text-xs h-9">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent className="bg-[#1a1435] border-white/10 text-white text-xs">
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="CONFIRMED">Confirmed Only</SelectItem>
                <SelectItem value="PENDING">Pending Only</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2">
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
              onClick={handleRunBackfill}
              disabled={isBackfilling || isLoading}
              className="cursor-pointer border-purple-500/30 text-purple-300 hover:bg-purple-500/10 text-xs h-9 gap-1.5"
            >
              {isBackfilling ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
              Backfill QR Tokens
            </Button>

            <Button
              type="button"
              size="sm"
              onClick={() => setIsBulkDialogOpen(true)}
              disabled={isLoading || stats.withQrCount === 0}
              className="cursor-pointer bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-semibold text-xs h-9 shadow-lg shadow-purple-500/20 gap-1.5"
            >
              <Send className="size-3.5" />
              Bulk Event QR Delivery
            </Button>
          </div>
        </div>
      </div>

      {/* ── Event Registrations Table ── */}
      <Card className="border border-white/[0.08] bg-[#16112c] shadow-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-white/[0.02] border-b border-white/[0.08]">
              <TableRow className="hover:bg-transparent border-none">
                <TableHead className="text-white/60 text-xs font-bold uppercase tracking-wider py-3">Event</TableHead>
                <TableHead className="text-white/60 text-xs font-bold uppercase tracking-wider py-3">Registration No.</TableHead>
                <TableHead className="text-white/60 text-xs font-bold uppercase tracking-wider py-3">Attendee</TableHead>
                <TableHead className="text-white/60 text-xs font-bold uppercase tracking-wider py-3">Email & Contact</TableHead>
                <TableHead className="text-white/60 text-xs font-bold uppercase tracking-wider py-3">Status</TableHead>
                <TableHead className="text-white/60 text-xs font-bold uppercase tracking-wider py-3">QR Status</TableHead>
                <TableHead className="text-white/60 text-xs font-bold uppercase tracking-wider py-3">Event Entry</TableHead>
                <TableHead className="text-white/60 text-xs font-bold uppercase tracking-wider py-3 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-16 text-center text-white/50 text-xs">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Loader2 className="size-6 animate-spin text-purple-400" />
                      <span>Loading event registrations...</span>
                    </div>
                  </TableCell>
                </TableRow>
              ) : registrations.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="py-16 text-center text-white/50 text-xs">
                    No event registrations match your current filters.
                  </TableCell>
                </TableRow>
              ) : (
                registrations.map((reg) => {
                  const isStandup = reg.eventId === "cultural-12";
                  const sessionRecord = sessionSentMap.get(reg.id);
                  const isSent = Boolean(sessionRecord || reg.qrEmailSent);
                  const sentTimestamp = sessionRecord?.timestamp || (reg.qrEmailSentAt ? new Date(reg.qrEmailSentAt) : null);

                  return (
                    <TableRow key={reg.id} className="border-b border-white/[0.04] hover:bg-white/[0.02] transition-colors">
                      {/* Event */}
                      <TableCell className="py-3">
                        <Badge
                          className={`text-[11px] font-bold tracking-wider ${
                            isStandup
                              ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                              : "bg-purple-500/15 text-purple-300 border border-purple-500/30"
                          }`}
                        >
                          {isStandup ? "Standup Comedy" : "Magic Show"}
                        </Badge>
                        <p className="text-[10px] text-white/40 mt-0.5">{reg.eventDate}</p>
                      </TableCell>

                      {/* Reg Number */}
                      <TableCell className="py-3 font-mono text-xs font-bold text-cyan-300">
                        {reg.registrationNumber}
                      </TableCell>

                      {/* Attendee */}
                      <TableCell className="py-3">
                        <p className="font-semibold text-white text-xs">{reg.fullName || "Unnamed Attendee"}</p>
                        <p className="text-[10px] text-white/40 truncate max-w-[160px]">
                          {reg.collegeName || reg.participantCategory || "General"}
                        </p>
                      </TableCell>

                      {/* Email & Phone */}
                      <TableCell className="py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs text-white/90 truncate max-w-[180px]">{reg.email}</span>
                          {!reg.isValidEmail && (
                            <Badge variant="destructive" className="text-[9px] px-1 py-0 h-4">
                              Invalid
                            </Badge>
                          )}
                        </div>
                        <p className="text-[10px] text-white/40 font-mono mt-0.5">{reg.phone || "No phone"}</p>
                      </TableCell>

                      {/* Status */}
                      <TableCell className="py-3">
                        <Badge
                          className={`text-[10px] font-semibold ${
                            reg.status === "CONFIRMED"
                              ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                              : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                          }`}
                        >
                          {reg.status}
                        </Badge>
                      </TableCell>

                      {/* QR Status */}
                      <TableCell className="py-3">
                        {reg.hasQr ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                              <CheckCircle2 className="size-3 text-emerald-400" />
                              Provisioned
                            </span>
                            {isSent && (
                              <p className="text-[10px] text-purple-300 font-medium">
                                ✓ Sent {sentTimestamp ? `(${sentTimestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})` : ""}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-400/80">
                            <AlertTriangle className="size-3" />
                            Needs Backfill
                          </span>
                        )}
                      </TableCell>

                      {/* Entry Status */}
                      <TableCell className="py-3">
                        {reg.hasEntered ? (
                          <div className="space-y-0.5">
                            <Badge className="bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 text-[10px]">
                              Entered
                            </Badge>
                            <p className="text-[10px] text-white/40">
                              {reg.enteredAt ? new Date(reg.enteredAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Entered"}
                            </p>
                          </div>
                        ) : (
                          <span className="text-[11px] text-white/40">Not Entered</span>
                        )}
                      </TableCell>

                      {/* Actions */}
                      <TableCell className="py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* View QR */}
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenViewQr(reg)}
                            disabled={!reg.hasQr && reg.status !== "CONFIRMED"}
                            className="size-8 p-0 text-white/60 hover:text-white hover:bg-white/10 cursor-pointer"
                            title="View / Download QR Code"
                          >
                            <Eye className="size-4" />
                          </Button>

                          {/* Send QR */}
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleOpenSendDialog(reg)}
                            disabled={reg.status !== "CONFIRMED"}
                            className="h-8 px-2.5 bg-purple-600/20 hover:bg-purple-600/40 text-purple-200 border border-purple-500/30 text-xs cursor-pointer gap-1"
                            title="Send QR pass to attendee email"
                          >
                            <Mail className="size-3.5" />
                            <span>{isSent ? "Resend" : "Send"}</span>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination Footer */}
        <div className="p-3 border-t border-white/[0.08] flex items-center justify-between text-xs text-white/60">
          <span>
            Showing {registrations.length} of {pagination.total} registrations
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || isLoading}
              className="h-8 border-white/10 text-white text-xs cursor-pointer"
            >
              <ChevronLeft className="size-3.5 mr-1" />
              Prev
            </Button>
            <span className="font-mono text-white/80">
              {page} / {pagination.totalPages || 1}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              disabled={page >= pagination.totalPages || isLoading}
              className="h-8 border-white/10 text-white text-xs cursor-pointer"
            >
              Next
              <ChevronRight className="size-3.5 ml-1" />
            </Button>
          </div>
        </div>
      </Card>

      {/* ── Dialog 1: View & Download QR Modal ── */}
      <Dialog open={Boolean(viewingReg)} onOpenChange={(open) => !open && setViewingReg(null)}>
        <DialogContent className="bg-[#16112c] border border-purple-500/30 text-white max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <QrCode className="size-5 text-purple-400" />
              Event Entry Pass QR
            </DialogTitle>
            <DialogDescription className="text-white/60 text-xs">
              Single-use entrance QR pass for {viewingReg?.eventName}.
            </DialogDescription>
          </DialogHeader>

          {viewingReg && (
            <div className="space-y-4 py-2">
              {/* Event & Attendee Info Box */}
              <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-white/50">Event:</span>
                  <span className="font-bold text-purple-300">{viewingReg.eventName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-white/50">Attendee:</span>
                  <span className="font-bold text-white">{viewingReg.fullName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-white/50">Registration No:</span>
                  <div className="flex items-center gap-1">
                    <span className="font-mono font-bold text-cyan-300">{viewingReg.registrationNumber}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => handleCopyRegNo(viewingReg.registrationNumber)}
                      className="size-5 p-0 text-white/50 hover:text-white"
                    >
                      <Copy className="size-3" />
                    </Button>
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-white/50">Date & Venue:</span>
                  <span className="text-white/80">{viewingReg.eventDate} · {viewingReg.eventVenue || "Kalpvriksha Auditorium"}</span>
                </div>
              </div>

              {/* Rendered QR Card */}
              <div className="p-6 bg-white rounded-2xl flex flex-col items-center justify-center text-center shadow-2xl">
                {isLoadingViewQr ? (
                  <div className="size-52 flex flex-col items-center justify-center gap-2 text-black/60">
                    <Loader2 className="size-8 animate-spin text-purple-600" />
                    <span className="text-xs font-semibold">Generating QR image...</span>
                  </div>
                ) : viewQrDataUrl ? (
                  <>
                    <img
                      src={viewQrDataUrl}
                      alt="Event QR"
                      className="size-52 rounded-lg border-2 border-black/10"
                    />
                    <p className="font-mono text-black text-xs font-bold tracking-wider mt-3">
                      {viewingReg.registrationNumber}
                    </p>
                    <p className="text-black/50 text-[10px] uppercase font-bold mt-0.5">
                      Valid for 1 Entry Scan
                    </p>
                  </>
                ) : (
                  <div className="size-52 flex items-center justify-center text-black/40 text-xs">
                    QR Image not available.
                  </div>
                )}
              </div>
            </div>
          )}

          <DialogFooter className="flex items-center justify-between sm:justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setViewingReg(null)}
              className="border-white/10 text-white text-xs cursor-pointer"
            >
              Close
            </Button>
            <Button
              type="button"
              onClick={handleDownloadQr}
              disabled={!viewQrDataUrl}
              className="bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs gap-1.5 cursor-pointer shadow-md shadow-purple-600/20"
            >
              <Download className="size-4" />
              Download PNG
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Dialog 2: Individual Send QR Modal ── */}
      <Dialog open={Boolean(sendingReg)} onOpenChange={(open) => !open && setSendingReg(null)}>
        <DialogContent className="bg-[#16112c] border border-purple-500/30 text-white max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <Mail className="size-5 text-purple-400" />
              Send Event QR Entry Pass
            </DialogTitle>
            <DialogDescription className="text-white/60 text-xs">
              Dispatch an official Event QR pass email for {sendingReg?.eventName}.
            </DialogDescription>
          </DialogHeader>

          {sendingReg && (
            <div className="space-y-3 py-2 text-xs">
              <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-white/50">Attendee:</span>
                  <span className="font-semibold text-white">{sendingReg.fullName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/50">Registration No:</span>
                  <span className="font-mono font-bold text-cyan-300">{sendingReg.registrationNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/50">Event:</span>
                  <span className="font-semibold text-purple-300">{sendingReg.eventName}</span>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-white/70 block mb-1">
                  Recipient Email Address
                </label>
                <Input
                  type="email"
                  value={customRecipientEmail}
                  onChange={(e) => setCustomRecipientEmail(e.target.value)}
                  className="bg-white/[0.04] border-white/10 text-white text-xs h-9"
                  placeholder="recipient@example.com"
                />
                <p className="text-[10px] text-white/40 mt-1">
                  You can edit the recipient address if the attendee requested a delivery update.
                </p>
              </div>
            </div>
          )}

          <DialogFooter className="flex items-center justify-between sm:justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setSendingReg(null)}
              className="border-white/10 text-white text-xs cursor-pointer"
            >
              Cancel
            </Button>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleExecuteSingleSend(true)}
                disabled={isSendingIndividual || !customRecipientEmail}
                className="border-purple-500/30 text-purple-300 hover:bg-purple-500/10 text-xs cursor-pointer"
              >
                Resend Tag
              </Button>
              <Button
                type="button"
                onClick={() => handleExecuteSingleSend(false)}
                disabled={isSendingIndividual || !customRecipientEmail}
                className="bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs gap-1.5 cursor-pointer shadow-md shadow-purple-600/20"
              >
                {isSendingIndividual ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
                Send Pass
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Dialog 3: Bulk Dispatch Event QRs Modal ── */}
      <Dialog open={isBulkDialogOpen} onOpenChange={(open) => { if (!isSendingBulk) { setIsBulkDialogOpen(open); if (!open) setBulkResult(null); } }}>
        <DialogContent className="bg-[#16112c] border border-purple-500/30 text-white max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2">
              <Send className="size-5 text-purple-400" />
              Bulk Event QR Delivery
            </DialogTitle>
            <DialogDescription className="text-white/60 text-xs">
              Dispatch QR admission pass emails to all eligible confirmed registrations for selected events.
            </DialogDescription>
          </DialogHeader>

          {!bulkResult ? (
            <div className="space-y-4 py-2 text-xs">
              <div className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 space-y-3">
                <p className="font-bold text-white uppercase tracking-wider text-[11px]">
                  Select Events for Bulk Dispatch:
                </p>

                <label className="flex items-center gap-3 p-2.5 rounded-lg bg-black/30 border border-white/[0.06] cursor-pointer hover:bg-white/[0.04]">
                  <Checkbox
                    checked={bulkEventStandup}
                    onCheckedChange={(checked) => setBulkEventStandup(Boolean(checked))}
                  />
                  <div className="flex-1">
                    <span className="font-bold text-amber-300 block">Standup Comedy — By Pankaj Upadhyay</span>
                    <span className="text-[10px] text-white/50">Date: 28 Oct 2026 · Confirmed Registrations</span>
                  </div>
                </label>

                <label className="flex items-center gap-3 p-2.5 rounded-lg bg-black/30 border border-white/[0.06] cursor-pointer hover:bg-white/[0.04]">
                  <Checkbox
                    checked={bulkEventMagic}
                    onCheckedChange={(checked) => setBulkEventMagic(Boolean(checked))}
                  />
                  <div className="flex-1">
                    <span className="font-bold text-purple-300 block">Magic Show — By Sagar Kumar</span>
                    <span className="text-[10px] text-white/50">Date: 30 Oct 2026 · Confirmed Registrations</span>
                  </div>
                </label>
              </div>

              <div className="p-3 rounded-xl bg-purple-950/40 border border-purple-500/30 text-[11px] text-purple-200">
                ⚠️ Each registration is processed independently. A single email failure will not interrupt the remaining dispatches.
              </div>
            </div>
          ) : (
            /* Bulk Summary Result */
            <div className="space-y-3 py-2 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-center">
                  <span className="text-[10px] uppercase font-bold text-emerald-300 block">Sent / Ready</span>
                  <span className="text-xl font-black text-emerald-400">{bulkResult.readyCount}</span>
                </div>
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-center">
                  <span className="text-[10px] uppercase font-bold text-amber-300 block">Skipped</span>
                  <span className="text-xl font-black text-amber-400">{bulkResult.skippedCount}</span>
                </div>
                <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-center">
                  <span className="text-[10px] uppercase font-bold text-cyan-300 block">Total Checked</span>
                  <span className="text-xl font-black text-cyan-400">{bulkResult.totalRegistrations}</span>
                </div>
              </div>

              {/* Skipped / Error details list */}
              {bulkResult.skipped.length > 0 && (
                <div className="p-3 rounded-xl bg-black/40 border border-white/10 max-h-40 overflow-y-auto space-y-1.5">
                  <p className="font-bold text-white/80 text-[11px]">Skipped Records:</p>
                  {bulkResult.skipped.map((s, idx) => (
                    <div key={idx} className="flex items-center justify-between text-[10px] border-b border-white/[0.04] pb-1">
                      <span className="text-white/70">{s.fullName} ({s.registrationNumber})</span>
                      <span className="text-amber-300 font-medium">{s.reason}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <DialogFooter className="flex items-center justify-between sm:justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => { setIsBulkDialogOpen(false); setBulkResult(null); }}
              disabled={isSendingBulk}
              className="border-white/10 text-white text-xs cursor-pointer"
            >
              {bulkResult ? "Close" : "Cancel"}
            </Button>
            {!bulkResult && (
              <Button
                type="button"
                onClick={handleExecuteBulkSend}
                disabled={isSendingBulk || (!bulkEventStandup && !bulkEventMagic)}
                className="bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-semibold text-xs gap-1.5 cursor-pointer shadow-lg shadow-purple-500/20"
              >
                {isSendingBulk ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
                Execute Bulk Delivery
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

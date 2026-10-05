import React, { useState, useEffect, useCallback } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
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
  Users,
  Copy,
  Check,
  Loader2,
  ChevronLeft,
  ChevronRight,
  Info,
} from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import { toast } from "sonner";
import type { AdminPassHolderItem, AdminPassHoldersResponse } from "@/types/admin";

interface AdminPassHoldersTabProps {
  isAdmin: boolean;
}

export function AdminPassHoldersTab({ isAdmin }: AdminPassHoldersTabProps) {
  if (!isAdmin) {
    return (
      <div className="p-8 text-center text-sm text-white/60">
        Access Denied: Pass Holders management is reserved for festival administrators.
      </div>
    );
  }

  // Search & Filter State
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const limit = 15;

  // Data State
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

  // Dialog States
  const [viewingHolder, setViewingHolder] = useState<AdminPassHolderItem | null>(null);
  const [viewQrDataUrl, setViewQrDataUrl] = useState<string | null>(null);
  const [isLoadingViewQr, setIsLoadingViewQr] = useState(false);
  const [copiedTicket, setCopiedTicket] = useState(false);

  // Individual Send QR
  const [sendHolder, setSendHolder] = useState<AdminPassHolderItem | null>(null);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [sendResult, setSendResult] = useState<any | null>(null);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Fetch Pass Holders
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
      toast.error(err.message || "Failed to load festival pass holders.");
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

  // View QR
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

  // Individual Send QR
  const handleOpenSend = (holder: AdminPassHolderItem) => {
    setSendHolder(holder);
    setRecipientEmail(holder.email || "");
    setSendResult(null);
  };

  const handleExecuteSend = async () => {
    if (!sendHolder) return;

    if (recipientEmail.trim() !== "") {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(recipientEmail.trim())) {
        toast.error("Please enter a valid recipient email address format.");
        return;
      }
    }

    setIsSending(true);
    try {
      const res = await apiPost<{
        status: string;
        simulated: boolean;
        message: string;
        preview: any;
      }>(`/admin/pass-holders/${sendHolder.id}/send-qr`, {
        recipientEmail: recipientEmail.trim() || undefined,
        isResend: false,
      });

      setSendResult(res);
      toast.success(
        res.simulated
          ? `Simulated QR delivery preview generated for ${sendHolder.fullName}.`
          : `QR email dispatched to ${recipientEmail.trim() || sendHolder.email}.`
      );
    } catch (err: any) {
      toast.error(err.message || "Failed to deliver QR email to pass holder");
    } finally {
      setIsSending(false);
    }
  };

  const handleCopyTicket = (ticketNumber: string) => {
    navigator.clipboard.writeText(ticketNumber);
    setCopiedTicket(true);
    toast.success("Ticket number copied to clipboard");
    setTimeout(() => setCopiedTicket(false), 2000);
  };

  return (
    <div className="space-y-4">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold tracking-tight text-white flex items-center gap-2">
              <Users className="size-5 text-cyan-400" />
              Pass Holders Directory
            </h2>
            <Badge className="bg-cyan-500/20 text-cyan-300 border border-cyan-500/35 text-[11px] font-semibold">
              Attendees
            </Badge>
          </div>
          <p className="text-xs sm:text-sm text-white/60 mt-1">
            Browse all individual festival pass holders, ticket credentials, and access credentials.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleRefresh}
          disabled={isLoading || isRefreshing}
          className="cursor-pointer border-white/10 hover:bg-white/[0.08] text-white text-xs h-9 gap-1.5 self-start sm:self-auto"
        >
          <RefreshCw className={`size-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
          Refresh Directory
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="border border-white/[0.08] bg-[#16112c] p-4 shadow-lg">
          <span className="text-[11px] font-bold uppercase tracking-wider text-white/50 block">
            Total Holders
          </span>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-black text-white">{summary.totalHolders}</span>
            <Badge variant="outline" className="text-[10px] border-white/15 text-white/70">
              Directory
            </Badge>
          </div>
        </Card>

        <Card className="border border-white/[0.08] bg-[#16112c] p-4 shadow-lg">
          <span className="text-[11px] font-bold uppercase tracking-wider text-white/50 block">
            QR Ready
          </span>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-black text-emerald-400">{summary.qrReadyCount}</span>
            <Badge variant="outline" className="text-[10px] border-emerald-500/30 text-emerald-400 bg-emerald-500/10">
              Active Credentials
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
              Incomplete
            </Badge>
          </div>
        </Card>
      </div>

      {/* Filter Bar */}
      <div className="p-4 rounded-2xl bg-[#16112c] border border-white/[0.08] shadow-lg flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by holder name, email, phone, ticket number, order ID..."
            className="pl-9 bg-[#140f26] border-white/10 text-white text-xs h-9 placeholder:text-white/30"
          />
        </div>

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
              <SelectItem value="qr_ready">QR Ready (Eligible)</SelectItem>
              <SelectItem value="confirmed">Confirmed Pass Holders</SelectItem>
              <SelectItem value="missing_email">Missing / Invalid Email</SelectItem>
              <SelectItem value="unconfirmed">Pending / Unconfirmed</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Holders Table */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#16112c] overflow-hidden shadow-xl">
        <Table>
          <TableHeader className="bg-[#140f26] border-b border-white/[0.08]">
            <TableRow className="hover:bg-transparent border-none">
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50 w-12 text-center">
                #
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50">
                Pass Holder
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50">
                Ticket Number
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50">
                Pass Order
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50 text-center">
                Status
              </TableHead>
              <TableHead className="text-[11px] font-bold uppercase tracking-wider text-white/50 text-right pr-4">
                Actions
              </TableHead>
            </TableRow>
          </TableHeader>

          <TableBody className="divide-y divide-white/[0.05]">
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="py-20 text-center">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Loader2 className="size-6 animate-spin text-cyan-400" />
                    <span className="text-xs text-white/50">Loading pass holders...</span>
                  </div>
                </TableCell>
              </TableRow>
            ) : holders.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-20 text-center">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Users className="size-8 text-white/20" />
                    <p className="text-sm font-semibold text-white/80">No pass holders found</p>
                    <p className="text-xs text-white/40 max-w-sm">
                      {search.trim() || selectedFilter !== "all"
                        ? "No pass holders match your search query."
                        : "No festival pass holders are registered yet."}
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              holders.map((holder, idx) => {
                const rowNum = (pagination.page - 1) * pagination.limit + idx + 1;
                const isEligible = Boolean(holder.isQrReady && holder.ticketNumber);

                return (
                  <TableRow
                    key={holder.id}
                    className="hover:bg-white/[0.02] border-white/[0.05] transition-colors"
                  >
                    <TableCell className="text-xs text-white/40 text-center font-mono">
                      {rowNum}
                    </TableCell>

                    <TableCell>
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-xs text-white">{holder.fullName}</span>
                          <span className="text-[10px] text-white/40 font-mono">
                            (Index #{holder.holderIndex})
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

                    <TableCell>
                      <div className="space-y-0.5">
                        <span className="font-mono text-xs text-white/80 block">
                          {holder.passPurchase?.passNumber || "N/A"}
                        </span>
                        <span className="text-[10px] text-white/40 block">
                          {holder.passPurchase?.pass?.name || "Festival Pass"}
                        </span>
                      </div>
                    </TableCell>

                    <TableCell className="text-center">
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
                    </TableCell>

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
                          onClick={() => handleOpenSend(holder)}
                          disabled={!isEligible}
                          className="h-8 px-2.5 text-xs font-semibold border-white/10 hover:bg-purple-600 hover:text-white text-white gap-1 cursor-pointer"
                        >
                          <Send className="size-3" />
                          Send QR
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>

        {/* Pagination Footer */}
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

      {/* View QR Dialog */}
      <Dialog open={!!viewingHolder} onOpenChange={(open) => !open && setViewingHolder(null)}>
        <DialogContent className="sm:max-w-md bg-[#0e0a1a] border border-white/10 text-white p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-white">
              <QrCode className="size-4 text-cyan-400" />
              Pass Credential QR Code
            </DialogTitle>
            <DialogDescription className="text-xs text-white/50">
              Valid entry QR for {viewingHolder?.fullName}.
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

      {/* Send QR Dialog */}
      <Dialog open={!!sendHolder} onOpenChange={(open) => !open && setSendHolder(null)}>
        <DialogContent className="sm:max-w-md bg-[#0e0a1a] border border-white/10 text-white p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2 text-white">
              <Send className="size-4 text-purple-400" />
              {sendResult ? "QR Delivery Result" : "Send QR Email"}
            </DialogTitle>
            <DialogDescription className="text-xs text-white/50">
              {sendResult
                ? "Delivery result preview."
                : `Confirm recipient for ${sendHolder?.fullName}.`}
            </DialogDescription>
          </DialogHeader>

          {sendResult ? (
            <div className="space-y-3 py-2 text-xs">
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-2.5">
                <CheckCircle2 className="size-4 text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <span className="font-semibold text-emerald-300">
                    {sendResult.simulated ? "Preview Generated (Simulated)" : "Dispatched"}
                  </span>
                  <p className="text-emerald-200/80 leading-relaxed">{sendResult.message}</p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3 py-2 text-xs">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-white/50 block">
                  Recipient Email Address
                </label>
                <Input
                  type="email"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="bg-[#140f26] border-white/10 text-white text-xs h-9"
                />
              </div>

              {sendHolder && (
                <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06] space-y-1 font-mono text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-white/40">Holder:</span>
                    <span className="text-white font-semibold">{sendHolder.fullName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-white/40">Ticket:</span>
                    <span className="text-cyan-300">{sendHolder.ticketNumber || "N/A"}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter className="border-t border-white/10 pt-3">
            {sendResult ? (
              <Button
                type="button"
                onClick={() => setSendHolder(null)}
                className="w-full bg-purple-600 hover:bg-purple-500 text-white text-xs h-9 font-semibold cursor-pointer"
              >
                Done
              </Button>
            ) : (
              <div className="flex items-center justify-end gap-2 w-full">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSendHolder(null)}
                  disabled={isSending}
                  className="border-white/10 hover:bg-white/10 text-white text-xs h-9 cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={handleExecuteSend}
                  disabled={isSending || !recipientEmail.trim()}
                  className="bg-purple-600 hover:bg-purple-500 text-white text-xs h-9 font-semibold gap-1.5 cursor-pointer shadow-md"
                >
                  {isSending ? (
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
    </div>
  );
}

export default AdminPassHoldersTab;

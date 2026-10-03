import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { AdminPassPurchase, AdminPassHolder } from "@/types/admin";
import { apiGet, apiPost } from "@/lib/api";
import { toast } from "sonner";
import { MobileFestivalPass } from "@/features/passes/components/MobileFestivalPass";
import {
  Users,
  QrCode,
  Eye,
  Download,
  Send,
  Mail,
  Phone,
  CheckCircle,
  AlertTriangle,
  Copy,
  Check,
  Loader2,
  Sparkles,
  Info,
} from "lucide-react";

interface PassHoldersQrSectionProps {
  purchase: AdminPassPurchase;
  isAdmin: boolean;
}

export function PassHoldersQrSection({ purchase, isAdmin }: PassHoldersQrSectionProps) {
  // Normalize holders list: fallback to purchaser if holders array is empty
  const rawHolders: AdminPassHolder[] =
    purchase.holders && purchase.holders.length > 0
      ? purchase.holders.some((h) => h.holderIndex === 1)
        ? purchase.holders
        : [
            {
              id: "primary",
              passPurchaseId: purchase.id,
              holderIndex: 1,
              fullName: purchase.fullName,
              email: purchase.email,
              phone: purchase.phone,
              ticketNumber: null,
              isActive: true,
              hasQr: false,
            },
            ...purchase.holders,
          ]
      : [
          {
            id: "primary",
            passPurchaseId: purchase.id,
            holderIndex: 1,
            fullName: purchase.fullName,
            email: purchase.email,
            phone: purchase.phone,
            ticketNumber: null,
            isActive: true,
            hasQr: false,
          },
        ];

  const holders = [...rawHolders].sort((a, b) => (a.holderIndex || 0) - (b.holderIndex || 0));

  const isConfirmed = purchase.status === "CONFIRMED";
  const validEmailCount = holders.filter((h) => !!h.email && h.email.trim() !== "").length;
  const missingEmailCount = holders.length - validEmailCount;

  // View QR Dialog State
  const [viewingHolder, setViewingHolder] = useState<AdminPassHolder | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [isLoadingQr, setIsLoadingQr] = useState<boolean>(false);
  const [copiedTicket, setCopiedTicket] = useState<boolean>(false);

  // Individual Send QR Dialog State
  const [individualSendHolder, setIndividualSendHolder] = useState<AdminPassHolder | null>(null);
  const [customRecipientEmail, setCustomRecipientEmail] = useState<string>("");
  const [sentHolderIds, setSentHolderIds] = useState<Set<string>>(new Set());
  const [isSendingIndividual, setIsSendingIndividual] = useState<boolean>(false);
  const [individualResult, setIndividualResult] = useState<any | null>(null);

  // Bulk Send All QR Dialog State
  const [isBulkDialogOpen, setIsBulkDialogOpen] = useState<boolean>(false);
  const [isSendingBulk, setIsSendingBulk] = useState<boolean>(false);
  const [bulkResult, setBulkResult] = useState<any | null>(null);

  // Download QR handler
  const handleDownloadQr = async (holder: AdminPassHolder) => {
    if (!isConfirmed) {
      toast.error("QR download is only available for confirmed pass orders.");
      return;
    }
    if (holder.isActive === false) {
      toast.error("Cannot download QR: Pass holder is marked inactive.");
      return;
    }

    try {
      toast.loading("Preparing QR image...", { id: "qr-dl" });
      const res = await apiGet<{
        status: string;
        data: { qrDataUrl: string; ticketNumber: string };
      }>(`/admin/pass-holders/${holder.id}/qr`);

      const link = document.createElement("a");
      link.href = res.data.qrDataUrl;
      link.download = `pass-qr-${res.data.ticketNumber || holder.id}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      toast.success(`QR code downloaded for ${holder.fullName}`, { id: "qr-dl" });
    } catch (err: any) {
      toast.error(err.message || "Failed to download QR image", { id: "qr-dl" });
    }
  };

  // Open View QR modal
  const handleViewQr = async (holder: AdminPassHolder) => {
    if (!isConfirmed) {
      toast.error("QR code viewing is only available for confirmed pass orders.");
      return;
    }
    if (holder.isActive === false) {
      toast.error("Cannot view QR: Pass holder is marked inactive.");
      return;
    }

    setViewingHolder(holder);
    setQrDataUrl(null);
    setIsLoadingQr(true);

    try {
      const res = await apiGet<{
        status: string;
        data: { qrDataUrl: string; ticketNumber: string };
      }>(`/admin/pass-holders/${holder.id}/qr`);

      setQrDataUrl(res.data.qrDataUrl);
    } catch (err: any) {
      toast.error(err.message || "Failed to load QR code");
      setViewingHolder(null);
    } finally {
      setIsLoadingQr(false);
    }
  };

  // Copy Ticket Number to clipboard
  const handleCopyTicket = (ticketNumber: string) => {
    navigator.clipboard.writeText(ticketNumber);
    setCopiedTicket(true);
    toast.success("Ticket number copied to clipboard");
    setTimeout(() => setCopiedTicket(false), 2000);
  };

  // Individual Simulate Send QR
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
      const isResend = sentHolderIds.has(individualSendHolder.id);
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
      setSentHolderIds((prev) => new Set(prev).add(individualSendHolder.id));
      toast.success(
        res.simulated
          ? "Simulated QR email preview generated. No real email sent."
          : "QR email dispatched successfully."
      );
    } catch (err: any) {
      toast.error(err.message || "Failed to process QR email delivery");
    } finally {
      setIsSendingIndividual(false);
    }
  };

  // Bulk Simulate Send All QR
  const handleExecuteBulkSend = async () => {
    setIsSendingBulk(true);
    try {
      const res = await apiPost<{
        status: string;
        simulated: boolean;
        message: string;
        summary: any;
        deliverableHolders: any[];
        skippedHolders: any[];
      }>(`/admin/pass-purchases/${purchase.id}/send-all-qr`);

      setBulkResult(res);
      toast.success(
        `Bulk dispatch preview prepared for ${res.summary.validEmailCount} holders. No real email sent.`
      );
    } catch (err: any) {
      toast.error(err.message || "Failed to simulate bulk QR dispatch");
    } finally {
      setIsSendingBulk(false);
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-white/50 flex items-center gap-1.5">
          <Users className="size-3.5 text-amber-400" />
          Pass Holders ({holders.length} {holders.length === 1 ? "Person" : "Total"})
        </h4>

        {/* Bulk Action Bar for multi-pass orders */}
        {holders.length > 1 && isConfirmed && (
          <div className="flex items-center gap-2">
            <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-white/50 bg-white/[0.03] px-2.5 py-1 rounded-lg border border-white/[0.06]">
              <span>Emails:</span>
              <span className="text-emerald-400 font-semibold">{validEmailCount} valid</span>
              {missingEmailCount > 0 && (
                <span className="text-rose-400 font-semibold">· {missingEmailCount} missing</span>
              )}
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setBulkResult(null);
                setIsBulkDialogOpen(true);
              }}
              className="text-amber-300 hover:text-amber-200 hover:bg-amber-500/10 border-amber-500/30 text-xs h-7 px-2.5 gap-1.5 font-medium"
            >
              <Sparkles className="size-3 text-amber-400" />
              Send QR to All
            </Button>
          </div>
        )}
      </div>

      {/* Notice if order is not confirmed */}
      {!isConfirmed && (
        <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 p-2.5 mb-3 text-xs text-amber-200/80 flex items-center gap-2">
          <Info className="size-3.5 text-amber-400 shrink-0" />
          <span>
            QR viewing, download, and delivery actions will be enabled once this pass order is{" "}
            <strong>CONFIRMED</strong>.
          </span>
        </div>
      )}

      {/* Pass Holders List */}
      <div className="space-y-2.5 bg-white/[0.02] p-3 rounded-xl border border-white/[0.06]">
        {holders.map((holder, idx) => {
          const isPurchaser = holder.holderIndex === 1 || idx === 0;
          const hasEmail = !!holder.email && holder.email.trim() !== "";
          const isHolderActive = holder.isActive !== false;
          const hasQrAvailable = holder.hasQr || !!holder.ticketNumber;

          return (
            <div
              key={holder.id || idx}
              className="flex flex-col gap-2 p-3 rounded-lg bg-white/[0.02] border border-white/[0.05] hover:border-white/[0.1] transition-colors"
            >
              {/* Row 1: Identification & Badges */}
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`text-[10px] uppercase font-bold tracking-wider ${
                      isPurchaser ? "text-amber-400" : "text-white/40"
                    }`}
                  >
                    Pass {holder.holderIndex || idx + 1} {isPurchaser ? "(Purchaser)" : ""}
                  </span>

                  {/* Ticket Number Badge */}
                  {holder.ticketNumber ? (
                    <code className="text-[11px] font-mono font-bold bg-purple-500/15 text-purple-300 px-2 py-0.5 rounded border border-purple-500/30">
                      {holder.ticketNumber}
                    </code>
                  ) : (
                    <span className="text-[10px] text-white/40 italic bg-white/[0.03] px-1.5 py-0.5 rounded border border-white/[0.05]">
                      Ticket pending
                    </span>
                  )}

                  {/* Active / Inactive Badge */}
                  {isHolderActive ? (
                    <Badge className="bg-emerald-500/10 text-emerald-300 border-emerald-500/25 text-[10px] py-0 font-medium">
                      Active
                    </Badge>
                  ) : (
                    <Badge className="bg-rose-500/10 text-rose-300 border-rose-500/25 text-[10px] py-0 font-medium">
                      Inactive
                    </Badge>
                  )}

                  {/* QR Availability Badge */}
                  {hasQrAvailable ? (
                    <Badge className="bg-cyan-500/10 text-cyan-300 border-cyan-500/25 text-[10px] py-0 font-medium">
                      QR Ready
                    </Badge>
                  ) : (
                    <Badge className="bg-amber-500/10 text-amber-300 border-amber-500/25 text-[10px] py-0 font-medium">
                      No QR
                    </Badge>
                  )}
                </div>
              </div>

              {/* Row 2: Holder Details */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-semibold text-white text-sm block">
                    {holder.fullName}
                  </span>
                  <div className="flex items-center gap-3 text-white/60 text-xs mt-0.5">
                    {hasEmail ? (
                      <span className="flex items-center gap-1">
                        <Mail className="size-3 text-white/40" />
                        {holder.email}
                      </span>
                    ) : (
                      <span className="text-rose-400 bg-rose-500/10 px-1.5 py-0.2 rounded border border-rose-500/20 text-[10px] font-medium flex items-center gap-1">
                        <AlertTriangle className="size-2.5" /> Email Missing
                      </span>
                    )}
                    {holder.phone && (
                      <span className="flex items-center gap-1">
                        <Phone className="size-3 text-white/40" />
                        {holder.phone}
                      </span>
                    )}
                  </div>
                </div>

                {/* Row 3: Action Buttons */}
                <div className="flex items-center gap-1.5 shrink-0 pt-1 sm:pt-0">
                  {/* View QR Button */}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!isConfirmed || !isHolderActive || !hasQrAvailable}
                    title={
                      !isConfirmed
                        ? "Order not confirmed"
                        : !isHolderActive
                        ? "Holder inactive"
                        : "View rendered QR code"
                    }
                    onClick={() => handleViewQr(holder)}
                    className="h-7 px-2 text-[11px] bg-white/[0.04] hover:bg-cyan-500/15 text-cyan-200 border-cyan-500/30"
                  >
                    <Eye className="size-3 mr-1" /> View QR
                  </Button>

                  {/* Download QR Button */}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!isConfirmed || !isHolderActive || !hasQrAvailable}
                    title="Download high-resolution QR PNG"
                    onClick={() => handleDownloadQr(holder)}
                    className="h-7 px-2 text-[11px] bg-white/[0.04] hover:bg-emerald-500/15 text-emerald-200 border-emerald-500/30"
                  >
                    <Download className="size-3 mr-1" /> Download
                  </Button>

                  {/* Individual Send / Resend QR Button */}
                  {(() => {
                    const isResend = sentHolderIds.has(holder.id);
                    return (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!isConfirmed || !isHolderActive || !hasEmail}
                        title={
                          !hasEmail
                            ? "Cannot send: Email missing"
                            : isResend
                            ? "Simulate re-dispatching QR to this holder"
                            : "Simulate dispatching QR to this holder"
                        }
                        onClick={() => {
                          setIndividualResult(null);
                          setCustomRecipientEmail("");
                          setIndividualSendHolder(holder);
                        }}
                        className="h-7 px-2 text-[11px] bg-white/[0.04] hover:bg-purple-500/15 text-purple-200 border-purple-500/30"
                      >
                        <Send className="size-3 mr-1" /> {isResend ? "Resend QR" : "Send QR"}
                      </Button>
                    );
                  })()}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ========================================================= */}
      {/* 1. VIEW QR DIALOG */}
      {/* ========================================================= */}
      {/* ========================================================= */}
      {/* 1. VIEW QR DIALOG — SAGE EUPHORIA 2026 MOBILE FESTIVAL PASS */}
      {/* ========================================================= */}
      <Dialog open={!!viewingHolder} onOpenChange={(open) => !open && setViewingHolder(null)}>
        <DialogContent className="max-w-[390px] p-2 sm:p-3 bg-[#06030a] border border-white/10 text-white shadow-2xl rounded-3xl max-h-[92vh] overflow-y-auto">
          {viewingHolder && (
            <div className="flex flex-col items-center w-full py-1">
              <MobileFestivalPass
                holder={{
                  fullName: viewingHolder.fullName,
                  ticketNumber: viewingHolder.ticketNumber,
                  passType: purchase.pass?.name || "ALL ACCESS FESTIVAL PASS",
                  holderIndex: viewingHolder.holderIndex,
                  passNumber: purchase.passNumber,
                }}
                qrDataUrl={qrDataUrl || undefined}
                isLoadingQr={isLoadingQr}
                onDownloadQr={() => handleDownloadQr(viewingHolder)}
                showActions={true}
              />
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* 2. INDIVIDUAL SEND QR (SIMULATED PREVIEW) DIALOG */}
      {/* ========================================================= */}
      <Dialog
        open={!!individualSendHolder}
        onOpenChange={(open) => {
          if (!open) {
            setIndividualSendHolder(null);
            setIndividualResult(null);
          }
        }}
      >
        <DialogContent className="max-w-md bg-[#16112c] border border-white/[0.1] text-white shadow-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-white flex items-center gap-2">
              <Send className="size-4 text-purple-400" />
              Send QR Code (Development Preview)
            </DialogTitle>
            <DialogDescription className="text-xs text-white/60">
              Pass Holder #{individualSendHolder?.holderIndex}: {individualSendHolder?.fullName}
            </DialogDescription>
          </DialogHeader>

          {/* Development Banner Warning */}
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            <div className="flex items-center gap-2 font-semibold text-amber-300 mb-1">
              <AlertTriangle className="size-4" />
              Email Sending Disabled in Development
            </div>
            <p className="text-[11px] text-amber-200/80 leading-relaxed">
              This action creates a safe preview simulation. No real email will be triggered or leave
              the server.
            </p>
          </div>

          {/* Holder Summary */}
          <div className="space-y-2 p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] text-xs">
            <div className="flex justify-between py-0.5">
              <span className="text-white/50">Holder Name:</span>
              <span className="text-white font-semibold">{individualSendHolder?.fullName}</span>
            </div>
            <div className="flex justify-between py-0.5">
              <span className="text-white/50">Stored Recipient Email:</span>
              <span className="font-mono text-white font-medium">{individualSendHolder?.email || "None"}</span>
            </div>
            <div className="flex justify-between py-0.5">
              <span className="text-white/50">Ticket Number:</span>
              <span className="font-mono text-purple-300 font-bold">
                {individualSendHolder?.ticketNumber || "Pending"}
              </span>
            </div>
            <div className="flex justify-between py-0.5">
              <span className="text-white/50">Order Reference:</span>
              <span className="font-mono text-white/70">{purchase.passNumber}</span>
            </div>
          </div>

          {/* Optional Custom Recipient Override */}
          <div className="space-y-1.5 p-3 rounded-xl bg-white/[0.02] border border-white/[0.06] text-xs">
            <label className="text-[11px] font-medium text-white/80 block">
              Custom Recipient Email (Optional Override)
            </label>
            <Input
              type="email"
              value={customRecipientEmail}
              onChange={(e) => setCustomRecipientEmail(e.target.value)}
              placeholder={
                individualSendHolder?.email
                  ? `Default: ${individualSendHolder.email}`
                  : "Enter recipient email"
              }
              disabled={isSendingIndividual || !!individualResult}
              className="h-8 text-xs bg-black/40 border-white/10 text-white placeholder:text-white/30"
            />
            <p className="text-[10px] text-white/40 leading-tight">
              Changes destination for this send only. Does <strong>not</strong> modify holder's stored email in database.
            </p>
          </div>

          {/* Simulation Output if executed */}
          {individualResult && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
                <CheckCircle className="size-4 shrink-0" />
                <span>{individualResult.message}</span>
              </div>
              <div className="text-[11px] text-emerald-200/80 space-y-0.5 pt-1 border-t border-emerald-500/20">
                <div>
                  <span className="text-emerald-300/60">Status:</span>{" "}
                  <strong className="text-emerald-300">{individualResult.result || individualResult.status}</strong>{" "}
                  (0 Real Emails Sent)
                </div>
                <div>
                  <span className="text-emerald-300/60">Target Recipient:</span>{" "}
                  <span className="font-mono text-white">{individualResult.recipient || individualResult.preview?.recipient}</span>
                  {individualResult.isCustomRecipient && (
                    <span className="ml-1 text-[10px] bg-purple-500/20 text-purple-300 px-1 py-0.2 rounded border border-purple-500/30">
                      Custom Override
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-emerald-300/60">Ticket Number:</span>{" "}
                  <span className="font-mono text-white">{individualResult.ticketNumber || individualResult.preview?.ticketNumber}</span>
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 pt-2 border-t border-white/[0.08]">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setIndividualSendHolder(null);
                setIndividualResult(null);
              }}
              className="text-xs text-white/70 h-8"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={isSendingIndividual || !!individualResult}
              onClick={handleExecuteIndividualSend}
              className="text-xs h-8 bg-purple-600 hover:bg-purple-500 text-white gap-1.5 font-medium"
            >
              {isSendingIndividual ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" /> Preparing Preview...
                </>
              ) : individualResult ? (
                <>
                  <Check className="size-3.5" /> Preview Generated
                </>
              ) : individualSendHolder && sentHolderIds.has(individualSendHolder.id) ? (
                <>
                  <Send className="size-3.5" /> Simulate Resend
                </>
              ) : (
                <>
                  <Send className="size-3.5" /> Simulate Send
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* 3. BULK SEND ALL QR (SIMULATED PREVIEW) DIALOG */}
      {/* ========================================================= */}
      <Dialog
        open={isBulkDialogOpen}
        onOpenChange={(open) => {
          if (!open) {
            setIsBulkDialogOpen(false);
            setBulkResult(null);
          }
        }}
      >
        <DialogContent className="max-w-lg bg-[#16112c] border border-white/[0.1] text-white shadow-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="size-4 text-amber-400" />
              Send QR to All ({holders.length} Pass Holders)
            </DialogTitle>
            <DialogDescription className="text-xs text-white/60">
              Bulk delivery preview for Order #{purchase.passNumber}
            </DialogDescription>
          </DialogHeader>

          {/* Development Banner Warning */}
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
            <div className="flex items-center gap-2 font-semibold text-amber-300 mb-1">
              <AlertTriangle className="size-4" />
              Email Sending Disabled in Development
            </div>
            <p className="text-[11px] text-amber-200/80 leading-relaxed">
              This action simulates bulk dispatch. The system automatically reads the existing email
              address for each pass holder without requiring manual typing.
            </p>
          </div>

          {/* Summary Breakdown */}
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="bg-white/[0.03] p-2 rounded-lg border border-white/[0.06]">
              <span className="text-[10px] text-white/50 block">Total Holders</span>
              <span className="font-bold text-white text-sm">{holders.length}</span>
            </div>
            <div className="bg-emerald-500/10 p-2 rounded-lg border border-emerald-500/20">
              <span className="text-[10px] text-emerald-300/70 block">Ready to Send</span>
              <span className="font-bold text-emerald-300 text-sm">{validEmailCount}</span>
            </div>
            <div
              className={`p-2 rounded-lg border ${
                missingEmailCount > 0
                  ? "bg-rose-500/10 border-rose-500/20"
                  : "bg-white/[0.03] border-white/[0.06]"
              }`}
            >
              <span
                className={`text-[10px] block ${
                  missingEmailCount > 0 ? "text-rose-300/70" : "text-white/50"
                }`}
              >
                Missing Email
              </span>
              <span
                className={`font-bold text-sm ${
                  missingEmailCount > 0 ? "text-rose-300" : "text-white"
                }`}
              >
                {missingEmailCount}
              </span>
            </div>
          </div>

          {/* Scrollable Recipients List Preview */}
          <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
            <span className="text-[10px] font-semibold text-white/50 uppercase tracking-wider block">
              Recipient Dispatch List:
            </span>
            {holders.map((h, i) => {
              const hasEmail = !!h.email && h.email.trim() !== "";
              return (
                <div
                  key={h.id || i}
                  className="flex items-center justify-between p-2 rounded-lg bg-white/[0.02] border border-white/[0.04] text-xs"
                >
                  <div className="truncate pr-2">
                    <span className="text-[10px] text-white/40 mr-1.5 font-mono">#{h.holderIndex}</span>
                    <span className="font-medium text-white">{h.fullName}</span>
                    <span className="text-white/40 text-[11px] block truncate">
                      {hasEmail ? h.email : "No email address provided"}
                    </span>
                  </div>
                  <div className="shrink-0">
                    {hasEmail ? (
                      <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30 text-[10px] font-normal">
                        Deliverable
                      </Badge>
                    ) : (
                      <Badge className="bg-rose-500/15 text-rose-300 border-rose-500/30 text-[10px] font-normal">
                        Email Missing (Skipped)
                      </Badge>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Result Output after simulation */}
          {bulkResult && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
                <CheckCircle className="size-4" />
                {bulkResult.message}
              </div>
              <p className="text-[11px] text-emerald-200/80">
                Simulated successfully for {bulkResult.summary?.validEmailCount} recipients. Skipped{" "}
                {bulkResult.summary?.missingEmailCount + bulkResult.summary?.inactiveCount} holder(s).
              </p>
            </div>
          )}

          <DialogFooter className="gap-2 pt-2 border-t border-white/[0.08]">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setIsBulkDialogOpen(false);
                setBulkResult(null);
              }}
              className="text-xs text-white/70 h-8"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={isSendingBulk || !!bulkResult || validEmailCount === 0}
              onClick={handleExecuteBulkSend}
              className="text-xs h-8 bg-amber-500 hover:bg-amber-400 text-black font-semibold gap-1.5"
            >
              {isSendingBulk ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" /> Preparing Bulk Preview...
                </>
              ) : bulkResult ? (
                <>
                  <Check className="size-3.5" /> Bulk Preview Generated
                </>
              ) : (
                <>
                  <Sparkles className="size-3.5" /> Simulate Send to All ({validEmailCount})
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

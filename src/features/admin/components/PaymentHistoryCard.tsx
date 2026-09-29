import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AdminPayment } from "@/types/admin";
import {
  parsePaymentHistory,
  formatPaymentDateTime,
  type PaymentAttempt,
} from "@/lib/payment-history";
import {
  History,
  CheckCircle,
  Clock,
  XCircle,
  Ban,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Hash,
  AlertCircle,
  Check,
  Copy,
} from "lucide-react";

interface PaymentHistoryCardProps {
  payment?: (AdminPayment & { gatewayResponse?: any }) | null;
  fallbackCreatedAt?: string;
  defaultExpanded?: boolean;
}

export function PaymentHistoryCard({
  payment,
  fallbackCreatedAt,
  defaultExpanded = true,
}: PaymentHistoryCardProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [copiedTxn, setCopiedTxn] = useState<string | null>(null);

  const parsed = parsePaymentHistory(payment, fallbackCreatedAt);
  const { history } = parsed;

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedTxn(text);
    setTimeout(() => setCopiedTxn(null), 2000);
  };

  const renderStatusBadge = (status: string) => {
    switch (status) {
      case "SUCCESS":
        return (
          <Badge className="bg-emerald-500/15 text-emerald-300 border-emerald-500/30 gap-1 text-[11px] font-semibold">
            <CheckCircle className="size-3" /> Paid (Success)
          </Badge>
        );
      case "PENDING":
        return (
          <Badge className="bg-amber-500/15 text-amber-300 border-amber-500/30 gap-1 text-[11px] font-semibold">
            <Clock className="size-3" /> Pending
          </Badge>
        );
      case "CANCELLED":
        return (
          <Badge className="bg-rose-500/15 text-rose-300 border-rose-500/30 gap-1 text-[11px] font-semibold">
            <XCircle className="size-3" /> Cancelled
          </Badge>
        );
      case "FAILED":
        return (
          <Badge className="bg-rose-500/15 text-rose-300 border-rose-500/30 gap-1 text-[11px] font-semibold">
            <Ban className="size-3" /> Failed
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="border-white/[0.12] text-white/80 text-[11px]">
            {status}
          </Badge>
        );
    }
  };

  return (
    <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] overflow-hidden">
      {/* Header bar with toggle */}
      <div className="p-3 sm:p-3.5 flex items-center justify-between gap-2 border-b border-white/[0.06] bg-white/[0.02]">
        <div className="flex items-center gap-2">
          <History className="size-4 text-euphoria-aqua" />
          <span className="text-xs font-semibold uppercase tracking-wider text-white/80">
            Payment History
          </span>
          <Badge
            variant="secondary"
            className="text-[10px] bg-white/[0.08] text-white/80 border border-white/[0.1] px-1.5 py-0"
          >
            {history.length} {history.length === 1 ? "Attempt" : "Attempts"}
          </Badge>
        </div>

        {history.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setIsExpanded(!isExpanded)}
            className="h-7 text-xs text-white/60 hover:text-white hover:bg-white/[0.06] px-2 gap-1"
          >
            {isExpanded ? (
              <>
                Hide Details <ChevronUp className="size-3" />
              </>
            ) : (
              <>
                View History <ChevronDown className="size-3" />
              </>
            )}
          </Button>
        )}
      </div>

      {/* Body / Attempts List */}
      {isExpanded && (
        <div className="p-3 sm:p-3.5 space-y-3">
          {history.length === 0 ? (
            <p className="text-xs text-white/40 italic py-1">
              No payment attempts recorded for this record.
            </p>
          ) : (
            <div className="space-y-2.5">
              {history.map((attempt: PaymentAttempt) => (
                <div
                  key={attempt.attemptNumber}
                  className={`p-3 rounded-lg border text-xs transition-colors ${
                    attempt.isLatest
                      ? "bg-white/[0.04] border-white/[0.12] shadow-sm"
                      : "bg-white/[0.015] border-white/[0.06] opacity-80"
                  }`}
                >
                  {/* Top row: Attempt number badge + date + status */}
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2 pb-2 border-b border-white/[0.04]">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider ${
                          attempt.isLatest
                            ? "bg-euphoria-aqua/15 text-euphoria-aqua border border-euphoria-aqua/30"
                            : "bg-white/[0.06] text-white/60 border border-white/[0.08]"
                        }`}
                      >
                        Attempt #{attempt.attemptNumber}
                        {attempt.isLatest && " · Latest"}
                      </span>
                      <span className="text-xs text-white/80 font-medium">
                        {formatPaymentDateTime(attempt.timestamp)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-bold text-white text-xs">
                        ₹{attempt.amount}
                      </span>
                      {renderStatusBadge(attempt.status)}
                    </div>
                  </div>

                  {/* Details grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-white/70">
                    {attempt.transactionId && (
                      <div className="flex items-center justify-between gap-2 bg-black/20 px-2 py-1 rounded">
                        <span className="text-white/40 flex items-center gap-1 shrink-0">
                          <Hash className="size-3" /> Transaction ID:
                        </span>
                        <div className="flex items-center gap-1 min-w-0">
                          <code className="font-mono text-white/90 truncate">
                            {attempt.transactionId}
                          </code>
                          <button
                            type="button"
                            onClick={() => handleCopy(attempt.transactionId!)}
                            className="text-white/40 hover:text-white p-0.5 rounded transition-colors"
                            title="Copy Transaction ID"
                          >
                            {copiedTxn === attempt.transactionId ? (
                              <Check className="size-3 text-emerald-400" />
                            ) : (
                              <Copy className="size-3" />
                            )}
                          </button>
                        </div>
                      </div>
                    )}

                    {attempt.gatewayReference && (
                      <div className="flex items-center justify-between gap-2 bg-black/20 px-2 py-1 rounded">
                        <span className="text-white/40 shrink-0">Gateway Ref:</span>
                        <code className="font-mono text-white/90 truncate">
                          {attempt.gatewayReference}
                        </code>
                      </div>
                    )}

                    {attempt.method && (
                      <div className="flex items-center justify-between gap-2 bg-black/20 px-2 py-1 rounded">
                        <span className="text-white/40 flex items-center gap-1 shrink-0">
                          <CreditCard className="size-3" /> Method:
                        </span>
                        <span className="font-medium text-white/90 uppercase">
                          {attempt.method}
                        </span>
                      </div>
                    )}

                    {attempt.error && (
                      <div className="sm:col-span-2 flex items-start gap-1.5 p-1.5 rounded bg-rose-500/10 border border-rose-500/20 text-rose-300 text-[11px] mt-1">
                        <AlertCircle className="size-3.5 shrink-0 mt-0.5" />
                        <span>{attempt.error}</span>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

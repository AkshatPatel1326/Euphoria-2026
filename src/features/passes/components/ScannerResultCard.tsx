import React from "react";
import {
  CheckCircle2,
  XCircle,
  Clock,
  Ban,
  AlertTriangle,
  RotateCcw,
  User,
  Ticket,
  Calendar,
  MapPin,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export interface ScannerResultData {
  status:
    | "VALID"
    | "ALREADY_USED"
    | "INVALID"
    | "INACTIVE"
    | "UNCONFIRMED"
    | "DAY_DISABLED"
    | "INVALID_DAY"
    | string;
  message?: string;
  entryAllowed?: boolean;
  holder?: {
    id?: string;
    fullName: string;
    ticketNumber?: string | null;
    holderIndex?: number;
    passNumber?: string;
    isActive?: boolean;
    orderStatus?: string;
  };
  day?: number;
  dayName?: string;
  gate?: string;
  previousEntry?: {
    enteredAt: string | Date;
    gate?: string | null;
    scannedBy?: string | null;
  };
  entry?: {
    id?: string;
    enteredAt: string | Date;
    gate?: string | null;
    scannedBy?: string | null;
  };
}

interface ScannerResultCardProps {
  result: ScannerResultData;
  onReset: () => void;
  activeGate?: string;
}

export const ScannerResultCard: React.FC<ScannerResultCardProps> = ({
  result,
  onReset,
  activeGate,
}) => {
  const isAllowed = result.status === "VALID" || result.entryAllowed === true;

  const getFestivalDateLabel = (day?: number, dayName?: string) => {
    if (day === 1 || dayName?.includes("28") || dayName?.toLowerCase().includes("day 1")) return "28 OCT 2026";
    if (day === 2 || dayName?.includes("29") || dayName?.toLowerCase().includes("day 2")) return "29 OCT 2026";
    if (day === 3 || dayName?.includes("30") || dayName?.toLowerCase().includes("day 3")) return "30 OCT 2026";
    return dayName || (day ? `Festival Day ${day}` : "Festival Pass");
  };

  const festivalDate = getFestivalDateLabel(result.day, result.dayName);

  // Configuration per status
  const getStatusConfig = () => {
    switch (result.status) {
      case "VALID":
        return {
          title: "ENTRY ALLOWED",
          subtitle: "Valid Festival Pass",
          badgeText: "ENTRY ALLOWED",
          theme: "allowed" as const,
          icon: <CheckCircle2 className="size-8 sm:size-10 text-emerald-400 shrink-0" />,
          cardBorder: "border-emerald-500/60",
          cardBg: "bg-[#0c1a14]",
          bannerBg: "bg-emerald-500 text-black",
          bannerText: "text-black",
          headerTitleColor: "text-emerald-400",
          accentColor: "text-emerald-300",
        };
      case "ALREADY_USED":
        return {
          title: "ALREADY USED",
          subtitle: "This pass has already been used for entry on this date.",
          badgeText: "ENTRY DENIED",
          theme: "rejected" as const,
          icon: <Clock className="size-8 sm:size-10 text-red-400 shrink-0" />,
          cardBorder: "border-red-500/60",
          cardBg: "bg-[#1f0d11]",
          bannerBg: "bg-red-500 text-white",
          bannerText: "text-white",
          headerTitleColor: "text-red-400",
          accentColor: "text-red-300",
        };
      case "INVALID":
        return {
          title: "INVALID PASS",
          subtitle: "The QR or ticket number could not be verified.",
          badgeText: "ENTRY DENIED",
          theme: "rejected" as const,
          icon: <XCircle className="size-8 sm:size-10 text-red-400 shrink-0" />,
          cardBorder: "border-red-500/60",
          cardBg: "bg-[#1f0d11]",
          bannerBg: "bg-red-500 text-white",
          bannerText: "text-white",
          headerTitleColor: "text-red-400",
          accentColor: "text-red-300",
        };
      case "INACTIVE":
        return {
          title: "PASS INACTIVE",
          subtitle: "This pass is not active.",
          badgeText: "ENTRY DENIED",
          theme: "warning" as const,
          icon: <AlertTriangle className="size-8 sm:size-10 text-amber-400 shrink-0" />,
          cardBorder: "border-amber-500/60",
          cardBg: "bg-[#1f150b]",
          bannerBg: "bg-amber-500 text-black",
          bannerText: "text-black",
          headerTitleColor: "text-amber-400",
          accentColor: "text-amber-300",
        };
      case "UNCONFIRMED":
        return {
          title: "PASS NOT CONFIRMED",
          subtitle: "This pass does not have a confirmed purchase.",
          badgeText: "ENTRY DENIED",
          theme: "warning" as const,
          icon: <AlertTriangle className="size-8 sm:size-10 text-amber-400 shrink-0" />,
          cardBorder: "border-amber-500/60",
          cardBg: "bg-[#1f150b]",
          bannerBg: "bg-amber-500 text-black",
          bannerText: "text-black",
          headerTitleColor: "text-amber-400",
          accentColor: "text-amber-300",
        };
      case "DAY_DISABLED":
        return {
          title: "DATE DISABLED",
          subtitle: `${festivalDate} is currently not enabled for festival entry.`,
          badgeText: "ENTRY DENIED",
          theme: "rejected" as const,
          icon: <Ban className="size-8 sm:size-10 text-red-400 shrink-0" />,
          cardBorder: "border-red-500/50",
          cardBg: "bg-[#1f0d11]",
          bannerBg: "bg-red-500 text-white",
          bannerText: "text-white",
          headerTitleColor: "text-red-400",
          accentColor: "text-red-300",
        };
      case "INVALID_DAY":
      default:
        return {
          title: isAllowed ? "ENTRY ALLOWED" : "ENTRY NOT ALLOWED",
          subtitle: result.message || "Festival pass validation complete.",
          badgeText: isAllowed ? "ENTRY ALLOWED" : "ENTRY DENIED",
          theme: isAllowed ? ("allowed" as const) : ("rejected" as const),
          icon: isAllowed ? (
            <CheckCircle2 className="size-8 sm:size-10 text-emerald-400 shrink-0" />
          ) : (
            <XCircle className="size-8 sm:size-10 text-red-400 shrink-0" />
          ),
          cardBorder: isAllowed ? "border-emerald-500/60" : "border-red-500/60",
          cardBg: isAllowed ? "bg-[#0c1a14]" : "bg-[#1f0d11]",
          bannerBg: isAllowed ? "bg-emerald-500 text-black" : "bg-red-500 text-white",
          bannerText: isAllowed ? "text-black" : "text-white",
          headerTitleColor: isAllowed ? "text-emerald-400" : "text-red-400",
          accentColor: isAllowed ? "text-emerald-300" : "text-red-300",
        };
    }
  };

  const config = getStatusConfig();
  const dayDisplay = festivalDate;
  const gateDisplay = result.gate || activeGate || "Main Gate";

  return (
    <div
      className={`rounded-2xl border ${config.cardBorder} ${config.cardBg} overflow-hidden shadow-2xl transition-all animate-in fade-in zoom-in-95 duration-200`}
    >
      {/* High-Visibility Status Banner Header */}
      <div className={`px-4 py-2.5 flex items-center justify-between font-bold text-xs uppercase tracking-wider ${config.bannerBg}`}>
        <span className="flex items-center gap-1.5 font-extrabold tracking-widest text-[11px] sm:text-xs">
          {isAllowed ? "✓ ADMIT ATTENDEE" : "✕ DO NOT ADMIT"}
        </span>
        <span className="font-mono text-[10px] sm:text-[11px] tracking-wide px-2 py-0.5 rounded bg-black/20 text-current font-bold">
          {config.badgeText}
        </span>
      </div>

      <div className="p-4 sm:p-5 space-y-4">
        {/* Main Status Headline */}
        <div className="flex items-start gap-3.5 sm:gap-4">
          {config.icon}
          <div className="flex-1 min-w-0">
            <h3
              className={`text-2xl sm:text-3xl font-black tracking-tight leading-tight ${config.headerTitleColor}`}
            >
              {config.title}
            </h3>
            {festivalDate && (
              <div className="mt-1.5 flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md font-mono font-bold text-xs sm:text-sm bg-white/10 text-white border border-white/15">
                  <Calendar className="size-3.5 text-cyan-300" />
                  {festivalDate}
                </span>
              </div>
            )}
            <p className="text-xs sm:text-sm text-white/80 font-medium mt-1.5 leading-snug">
              {config.subtitle}
            </p>
          </div>
        </div>

        {/* Credential Details Box (Holder & Ticket Info) */}
        {result.holder ? (
          <div className="rounded-xl bg-black/40 border border-white/10 p-3.5 space-y-2.5 text-xs">
            {/* Festival Day & Gate Tag */}
            <div className="flex items-center justify-between pb-2 border-b border-white/[0.08] text-[11px]">
              <span className="flex items-center gap-1 text-white/70 font-semibold uppercase tracking-wider">
                <Calendar className="size-3.5 text-purple-300" />
                {dayDisplay}
              </span>
              <span className="flex items-center gap-1 text-white/60 font-mono">
                <MapPin className="size-3 text-cyan-300" />
                {gateDisplay}
              </span>
            </div>

            {/* Holder Name */}
            <div>
              <span className="text-white/40 block text-[10px] uppercase font-bold tracking-wider">
                Pass Holder
              </span>
              <span className="text-white font-extrabold text-base sm:text-lg tracking-tight block truncate">
                {result.holder.fullName}
              </span>
            </div>

            {/* Ticket Number & Pass Number */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <div>
                <span className="text-white/40 block text-[10px] uppercase font-bold tracking-wider">
                  Ticket Number
                </span>
                <span className="text-cyan-300 font-mono font-bold text-sm tracking-wide block select-all">
                  {result.holder.ticketNumber || "N/A"}
                </span>
              </div>
              <div>
                <span className="text-white/40 block text-[10px] uppercase font-bold tracking-wider">
                  Pass Order
                </span>
                <span className="text-white/70 font-mono text-xs block truncate">
                  {result.holder.passNumber}
                </span>
              </div>
            </div>
          </div>
        ) : (
          /* When Holder is not available (e.g. INVALID scan) */
          <div className="rounded-xl bg-black/40 border border-white/10 p-3 space-y-1.5 text-xs text-white/70">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-white/40 uppercase font-bold tracking-wider">Station</span>
              <span className="font-mono text-white/80">{dayDisplay} · {gateDisplay}</span>
            </div>
            <p className="text-[11px] text-white/60">
              Please ask the attendee for their confirmed Festival Pass QR or check their ticket number with an administrator.
            </p>
          </div>
        )}

        {/* Prior Entry Notice for ALREADY_USED */}
        {result.status === "ALREADY_USED" && result.previousEntry && (
          <div className="rounded-xl bg-red-950/60 border border-red-500/40 p-3 text-xs text-red-200 space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-red-300 uppercase tracking-wide text-[11px]">
              <Clock className="size-3.5" />
              Prior Entry Recorded Today
            </div>
            <div className="text-[11px] text-white/80 space-y-0.5 pt-0.5">
              <p>
                <span className="text-white/50">Time:</span>{" "}
                <span className="font-mono font-semibold text-white">
                  {new Date(result.previousEntry.enteredAt).toLocaleTimeString("en-IN", {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                  })}
                </span>
                {result.previousEntry.gate && (
                  <> · <span className="text-white/50">Gate:</span> <span className="text-white">{result.previousEntry.gate}</span></>
                )}
              </p>
              {result.previousEntry.scannedBy && (
                <p>
                  <span className="text-white/50">Scanned By:</span>{" "}
                  <span className="text-white/90">{result.previousEntry.scannedBy}</span>
                </p>
              )}
            </div>
          </div>
        )}

        {/* Entry Recorded Confirmation for VALID */}
        {isAllowed && result.entry && (
          <div className="rounded-xl bg-emerald-950/60 border border-emerald-500/40 px-3 py-2 text-xs text-emerald-200 flex items-center justify-between">
            <span className="flex items-center gap-1.5 font-medium text-[11px]">
              <CheckCircle2 className="size-3.5 text-emerald-400" />
              Gate entry recorded in system
            </span>
            <span className="font-mono text-[11px] text-emerald-300 font-semibold">
              {new Date(result.entry.enteredAt).toLocaleTimeString("en-IN", {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </div>
        )}

        {/* "Scan Another" Reset Action */}
        <Button
          type="button"
          onClick={onReset}
          className="w-full h-11 cursor-pointer bg-white/10 hover:bg-white/20 active:bg-white/25 text-white font-semibold text-xs sm:text-sm tracking-wide border border-white/20 rounded-xl transition-all flex items-center justify-center gap-2 shadow-lg"
        >
          <RotateCcw className="size-4 text-cyan-300" />
          Scan Another Pass
        </Button>
      </div>
    </div>
  );
};

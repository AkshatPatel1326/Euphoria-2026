import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  CheckCircle2,
  XCircle,
  Clock,
  Ban,
  AlertTriangle,
  RotateCcw,
  Calendar,
  MapPin,
  Ticket,
  User,
  ShieldAlert,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { getFestivalPassValidityDays } from "@/config/festivalPassConfig";

export interface ScannerResultData {
  status:
    | "VALID"
    | "ALREADY_USED"
    | "INVALID"
    | "INVALID_EVENT"
    | "EVENT_DATE_INACTIVE"
    | "EVENT_EXPIRED"
    | "UNSUPPORTED_GATE_EVENT"
    | "INACTIVE"
    | "UNCONFIRMED"
    | "DAY_DISABLED"
    | "INVALID_DAY"
    | "MANUAL_VERIFICATION"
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
  registration?: {
    id?: string;
    registrationNumber: string;
    fullName: string;
    email?: string;
    eventId?: string;
    eventName: string;
    eventDate?: string;
    status?: string;
    isActive?: boolean;
  };
  targetEvent?: {
    id?: string;
    name: string;
    date?: string;
    venue?: string;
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
    scannerId?: string | null;
  };
}

interface ScannerResultCardProps {
  result: ScannerResultData;
  onReset: () => void;
  activeGate?: string;
  autoResetDelay?: number; // In milliseconds, default 4000 (4 seconds). Pass 0 to disable.
  isOverlay?: boolean; // When true, renders as high-visibility modal takeover
}

export const ScannerResultCard: React.FC<ScannerResultCardProps> = ({
  result,
  onReset,
  activeGate,
  autoResetDelay = 4000,
  isOverlay = false,
}) => {
  const isAllowed = result.status === "VALID" || result.entryAllowed === true;

  // Auto-reset timer state
  const [timeLeftMs, setTimeLeftMs] = useState<number>(autoResetDelay);
  const resetFiredRef = useRef<boolean>(false);

  // Derive configured festival date label
  const getFestivalDateLabel = (day?: number, dayName?: string) => {
    if (dayName) return dayName;
    if (day) {
      const validityDay = getFestivalPassValidityDays().find((d) => d.day === day);
      if (validityDay) return validityDay.name;
      return `Festival Day ${day}`;
    }
    return "Festival Pass";
  };

  const festivalDate = getFestivalDateLabel(result.day, result.dayName);
  const gateDisplay = result.gate || activeGate || "Gate 1 (Main Entrance)";

  // Format timestamp helper
  const formatTime = (dateInput?: string | Date) => {
    if (!dateInput) return "";
    try {
      return new Date(dateInput).toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    } catch {
      return "";
    }
  };

  // Keyboard shortcut listener (Space, Enter, Escape resets scanner immediately)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === " " || e.key === "Enter" || e.key === "Escape") {
        e.preventDefault();
        onReset();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onReset]);

  // Auto-reset countdown effect
  useEffect(() => {
    if (autoResetDelay <= 0) return;

    setTimeLeftMs(autoResetDelay);
    resetFiredRef.current = false;
    const intervalMs = 50;

    const timer = setInterval(() => {
      setTimeLeftMs((prev) => {
        const next = prev - intervalMs;
        if (next <= 0 && !resetFiredRef.current) {
          resetFiredRef.current = true;
          clearInterval(timer);
          onReset();
          return 0;
        }
        return next;
      });
    }, intervalMs);

    return () => clearInterval(timer);
  }, [result, autoResetDelay, onReset]);

  // Visual Theme Configuration per Status
  const getThemeConfig = () => {
    switch (result.status) {
      case "VALID":
        return {
          title: "ENTRY ALLOWED",
          badgeBanner: result.registration
            ? `✓ ENTRY ALLOWED — ${result.registration.eventName.toUpperCase()}`
            : "✓ ENTRY ALLOWED — VALID PASS",
          badgePill: "ADMIT ATTENDEE",
          subtitle: result.registration
            ? `Valid ${result.registration.eventName} Pass`
            : "Valid Euphoria 2026 Festival Pass",
          themeColor: "emerald",
          headerBg: "bg-emerald-600",
          headerBorder: "border-emerald-400",
          headerText: "text-white",
          cardBg: "bg-[#0b1f14]",
          cardBorder: "border-emerald-500",
          iconBg: "bg-emerald-500/20 border border-emerald-400/40 text-emerald-400",
          icon: <CheckCircle2 className="size-16 sm:size-20 md:size-24 text-emerald-400 shrink-0" />,
          buttonBg: "bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-black",
          progressBg: "bg-emerald-400",
        };

      case "ALREADY_USED":
        return {
          title: result.registration ? "ALREADY USED" : "ALREADY USED TODAY",
          badgeBanner: result.registration
            ? "✕ ENTRY DENIED — TICKET ALREADY USED"
            : "✕ ENTRY DENIED — ALREADY SCANNED TODAY",
          badgePill: "DO NOT ADMIT",
          subtitle: result.registration
            ? (result.message || "This event ticket has already been used for entry.")
            : `This pass has already been used for entry on ${festivalDate}.`,
          themeColor: "red",
          headerBg: "bg-red-600",
          headerBorder: "border-red-400",
          headerText: "text-white",
          cardBg: "bg-[#200b0f]",
          cardBorder: "border-red-500",
          iconBg: "bg-red-500/20 border border-red-400/40 text-red-400",
          icon: <Clock className="size-16 sm:size-20 md:size-24 text-red-400 shrink-0" />,
          buttonBg: "bg-red-600 hover:bg-red-500 active:bg-red-700 text-white",
          progressBg: "bg-red-400",
        };

      case "INVALID":
        return {
          title: "INVALID PASS",
          badgeBanner: "✕ ENTRY DENIED — UNRECOGNIZED PASS",
          badgePill: "DO NOT ADMIT",
          subtitle: "The QR code or ticket number could not be verified in the database.",
          themeColor: "red",
          headerBg: "bg-red-600",
          headerBorder: "border-red-400",
          headerText: "text-white",
          cardBg: "bg-[#200b0f]",
          cardBorder: "border-red-500",
          iconBg: "bg-red-500/20 border border-red-400/40 text-red-400",
          icon: <XCircle className="size-16 sm:size-20 md:size-24 text-red-400 shrink-0" />,
          buttonBg: "bg-red-600 hover:bg-red-500 active:bg-red-700 text-white",
          progressBg: "bg-red-400",
        };

      case "INVALID_EVENT":
        return {
          title: "INVALID EVENT",
          badgeBanner: "✕ ENTRY DENIED — WRONG EVENT GATE",
          badgePill: "DO NOT ADMIT",
          subtitle: result.message || "This pass was registered for a different event.",
          themeColor: "red",
          headerBg: "bg-red-600",
          headerBorder: "border-red-400",
          headerText: "text-white",
          cardBg: "bg-[#200b0f]",
          cardBorder: "border-red-500",
          iconBg: "bg-red-500/20 border border-red-400/40 text-red-400",
          icon: <Ban className="size-16 sm:size-20 md:size-24 text-red-400 shrink-0" />,
          buttonBg: "bg-red-600 hover:bg-red-500 active:bg-red-700 text-white",
          progressBg: "bg-red-400",
        };

      case "EVENT_DATE_INACTIVE":
        return {
          title: "DATE NOT ACTIVE",
          badgeBanner: "✕ ENTRY DENIED — EVENT DATE INACTIVE",
          badgePill: "DO NOT ADMIT",
          subtitle: result.message || "This event is scheduled for a different date. Entry is not permitted today.",
          themeColor: "red",
          headerBg: "bg-red-600",
          headerBorder: "border-red-400",
          headerText: "text-white",
          cardBg: "bg-[#200b0f]",
          cardBorder: "border-red-500",
          iconBg: "bg-red-500/20 border border-red-400/40 text-red-400",
          icon: <Calendar className="size-16 sm:size-20 md:size-24 text-red-400 shrink-0" />,
          buttonBg: "bg-red-600 hover:bg-red-500 active:bg-red-700 text-white",
          progressBg: "bg-red-400",
        };

      case "EVENT_EXPIRED":
        return {
          title: "EVENT EXPIRED",
          badgeBanner: "✕ ENTRY DENIED — EVENT HAS CONCLUDED",
          badgePill: "DO NOT ADMIT",
          subtitle: result.message || "This event has already taken place and has concluded.",
          themeColor: "red",
          headerBg: "bg-red-600",
          headerBorder: "border-red-400",
          headerText: "text-white",
          cardBg: "bg-[#200b0f]",
          cardBorder: "border-red-500",
          iconBg: "bg-red-500/20 border border-red-400/40 text-red-400",
          icon: <Ban className="size-16 sm:size-20 md:size-24 text-red-400 shrink-0" />,
          buttonBg: "bg-red-600 hover:bg-red-500 active:bg-red-700 text-white",
          progressBg: "bg-red-400",
        };

      case "UNSUPPORTED_GATE_EVENT":
        return {
          title: "UNSUPPORTED PASS",
          badgeBanner: "✕ ENTRY DENIED — NOT A GATE PASS",
          badgePill: "DO NOT ADMIT",
          subtitle: result.message || "This registration does not use gate QR entry scanning.",
          themeColor: "amber",
          headerBg: "bg-amber-600",
          headerBorder: "border-amber-400",
          headerText: "text-black",
          cardBg: "bg-[#241304]",
          cardBorder: "border-amber-500",
          iconBg: "bg-amber-500/20 border border-amber-400/40 text-amber-400",
          icon: <ShieldAlert className="size-16 sm:size-20 md:size-24 text-amber-400 shrink-0" />,
          buttonBg: "bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-black",
          progressBg: "bg-amber-400",
        };

      case "INACTIVE":
        return {
          title: "PASS INACTIVE",
          badgeBanner: "✕ ENTRY DENIED — PASS DEACTIVATED",
          badgePill: "DO NOT ADMIT",
          subtitle: "This pass has been deactivated or suspended.",
          themeColor: "amber",
          headerBg: "bg-amber-600",
          headerBorder: "border-amber-400",
          headerText: "text-black",
          cardBg: "bg-[#241304]",
          cardBorder: "border-amber-500",
          iconBg: "bg-amber-500/20 border border-amber-400/40 text-amber-400",
          icon: <AlertTriangle className="size-16 sm:size-20 md:size-24 text-amber-400 shrink-0" />,
          buttonBg: "bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-black",
          progressBg: "bg-amber-400",
        };

      case "UNCONFIRMED":
        return {
          title: "PASS NOT CONFIRMED",
          badgeBanner: "✕ ENTRY DENIED — UNCONFIRMED PURCHASE",
          badgePill: "DO NOT ADMIT",
          subtitle: "This pass does not have a confirmed payment or registration.",
          themeColor: "amber",
          headerBg: "bg-amber-600",
          headerBorder: "border-amber-400",
          headerText: "text-black",
          cardBg: "bg-[#241304]",
          cardBorder: "border-amber-500",
          iconBg: "bg-amber-500/20 border border-amber-400/40 text-amber-400",
          icon: <AlertTriangle className="size-16 sm:size-20 md:size-24 text-amber-400 shrink-0" />,
          buttonBg: "bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-black",
          progressBg: "bg-amber-400",
        };

      case "DAY_DISABLED":
      case "INVALID_DAY":
        return {
          title: "DATE NOT ACTIVE",
          badgeBanner: "✕ ENTRY DENIED — FESTIVAL DATE INACTIVE",
          badgePill: "DO NOT ADMIT",
          subtitle: `${festivalDate} is currently not enabled for festival entry.`,
          themeColor: "red",
          headerBg: "bg-red-600",
          headerBorder: "border-red-400",
          headerText: "text-white",
          cardBg: "bg-[#200b0f]",
          cardBorder: "border-red-500",
          iconBg: "bg-red-500/20 border border-red-400/40 text-red-400",
          icon: <Ban className="size-16 sm:size-20 md:size-24 text-red-400 shrink-0" />,
          buttonBg: "bg-red-600 hover:bg-red-500 active:bg-red-700 text-white",
          progressBg: "bg-red-400",
        };

      case "MANUAL_VERIFICATION":
        return {
          title: "MANUAL VERIFICATION",
          badgeBanner: "⚠ MANUAL VERIFICATION REQUIRED",
          badgePill: "CHECK WITH ADMIN",
          subtitle: "Please verify attendee credentials manually with an administrator.",
          themeColor: "amber",
          headerBg: "bg-amber-600",
          headerBorder: "border-amber-400",
          headerText: "text-black",
          cardBg: "bg-[#241304]",
          cardBorder: "border-amber-500",
          iconBg: "bg-amber-500/20 border border-amber-400/40 text-amber-400",
          icon: <ShieldAlert className="size-16 sm:size-20 md:size-24 text-amber-400 shrink-0" />,
          buttonBg: "bg-amber-500 hover:bg-amber-400 active:bg-amber-600 text-black",
          progressBg: "bg-amber-400",
        };

      default:
        return {
          title: isAllowed ? "ENTRY ALLOWED" : "ENTRY DENIED",
          badgeBanner: isAllowed ? "✓ ENTRY ALLOWED" : "✕ ENTRY DENIED",
          badgePill: isAllowed ? "ADMIT ATTENDEE" : "DO NOT ADMIT",
          subtitle: result.message || "Festival pass verification complete.",
          themeColor: isAllowed ? "emerald" : "red",
          headerBg: isAllowed ? "bg-emerald-600" : "bg-red-600",
          headerBorder: isAllowed ? "border-emerald-400" : "border-red-400",
          headerText: "text-white",
          cardBg: isAllowed ? "bg-[#0b1f14]" : "bg-[#200b0f]",
          cardBorder: isAllowed ? "border-emerald-500" : "border-red-500",
          iconBg: isAllowed
            ? "bg-emerald-500/20 border border-emerald-400/40 text-emerald-400"
            : "bg-red-500/20 border border-red-400/40 text-red-400",
          icon: isAllowed ? (
            <CheckCircle2 className="size-16 sm:size-20 md:size-24 text-emerald-400 shrink-0" />
          ) : (
            <XCircle className="size-16 sm:size-20 md:size-24 text-red-400 shrink-0" />
          ),
          buttonBg: isAllowed
            ? "bg-emerald-500 hover:bg-emerald-400 active:bg-emerald-600 text-black"
            : "bg-red-600 hover:bg-red-500 active:bg-red-700 text-white",
          progressBg: isAllowed ? "bg-emerald-400" : "bg-red-400",
        };
    }
  };

  const theme = getThemeConfig();
  const progressPercent = autoResetDelay > 0 ? Math.max(0, (timeLeftMs / autoResetDelay) * 100) : 0;
  const secondsLeft = Math.ceil(timeLeftMs / 1000);

  // Main Card Content
  const cardContent = (
    <div
      className={`w-full rounded-2xl sm:rounded-3xl border-2 sm:border-4 ${theme.cardBorder} ${theme.cardBg} overflow-hidden shadow-2xl flex flex-col transition-all`}
    >
      {/* 1. TOP ULTRA-BOLD STATUS BANNER */}
      <div
        className={`px-4 sm:px-6 py-2.5 sm:py-3.5 flex items-center justify-between font-black uppercase tracking-wider text-xs sm:text-sm border-b ${theme.headerBg} ${theme.headerText}`}
      >
        <span className="flex items-center gap-2 font-black tracking-widest text-xs sm:text-sm">
          {theme.badgeBanner}
        </span>
        <span className="font-mono text-[10px] sm:text-xs tracking-wider px-2.5 py-1 rounded-md bg-black/25 text-current font-extrabold uppercase">
          {theme.badgePill}
        </span>
      </div>

      {/* 2. MAIN RESULT HERO SECTION (Extremely Large & Instantly Understandable) */}
      <div className="p-5 sm:p-7 md:p-8 flex flex-col items-center text-center space-y-3 sm:space-y-4">
        {/* Giant Status Icon */}
        <div className={`p-3 sm:p-4 rounded-3xl ${theme.iconBg} shadow-inner`}>
          {theme.icon}
        </div>

        {/* ULTRA-DOMINANT RESULT HEADING */}
        <div className="space-y-1">
          <h2 className="text-3xl sm:text-5xl md:text-6xl font-black text-white uppercase tracking-tight leading-none">
            {theme.title}
          </h2>
          <p className="text-xs sm:text-sm md:text-base font-semibold text-white/70 max-w-lg mx-auto">
            {theme.subtitle}
          </p>
        </div>

        {/* 3. CREDENTIAL DETAILS (Event Registration OR Festival Pass Holder) */}
        {result.registration ? (
          <div className="w-full max-w-xl bg-black/50 border border-white/10 rounded-2xl p-4 sm:p-5 text-left space-y-3 mt-2 shadow-inner">
            {/* Attendee Name Header */}
            <div>
              <span className="text-white/40 block text-[10px] sm:text-xs uppercase font-bold tracking-widest">
                Attendee Name
              </span>
              <span className="text-xl sm:text-2xl md:text-3xl font-black text-white tracking-tight block truncate">
                {result.registration.fullName}
              </span>
            </div>

            {/* Grid of Event Pass Details */}
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/10 text-xs sm:text-sm">
              <div>
                <span className="text-white/40 block text-[10px] uppercase font-bold tracking-wider">
                  Event
                </span>
                <span className="text-amber-300 font-extrabold block truncate">
                  {result.registration.eventName}
                </span>
              </div>

              <div>
                <span className="text-white/40 block text-[10px] uppercase font-bold tracking-wider">
                  Registration No.
                </span>
                <span className="text-cyan-300 font-mono font-bold tracking-wider block select-all truncate">
                  {result.registration.registrationNumber}
                </span>
              </div>

              <div>
                <span className="text-white/40 block text-[10px] uppercase font-bold tracking-wider">
                  Event Date
                </span>
                <span className="text-white font-bold inline-flex items-center gap-1.5 truncate">
                  <Calendar className="size-3 text-purple-400" />
                  {result.registration.eventDate || result.targetEvent?.date || "Event Date"}
                </span>
              </div>

              <div>
                <span className="text-white/40 block text-[10px] uppercase font-bold tracking-wider">
                  Gate / Venue
                </span>
                <span className="text-white/90 font-medium inline-flex items-center gap-1.5 truncate">
                  <MapPin className="size-3 text-cyan-400" />
                  {gateDisplay}
                </span>
              </div>
            </div>
          </div>
        ) : result.holder ? (
          <div className="w-full max-w-xl bg-black/50 border border-white/10 rounded-2xl p-4 sm:p-5 text-left space-y-3 mt-2 shadow-inner">
            {/* Attendee Name Header */}
            <div>
              <span className="text-white/40 block text-[10px] sm:text-xs uppercase font-bold tracking-widest">
                Attendee Name
              </span>
              <span className="text-xl sm:text-2xl md:text-3xl font-black text-white tracking-tight block truncate">
                {result.holder.fullName}
              </span>
            </div>

            {/* Grid of Pass Details */}
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/10 text-xs sm:text-sm">
              <div>
                <span className="text-white/40 block text-[10px] uppercase font-bold tracking-wider">
                  Pass Type
                </span>
                <span className="text-white font-extrabold block">
                  Festival Pass
                </span>
              </div>

              <div>
                <span className="text-white/40 block text-[10px] uppercase font-bold tracking-wider">
                  Ticket Number
                </span>
                <span className="text-cyan-300 font-mono font-bold tracking-wider block select-all">
                  {result.holder.ticketNumber || "N/A"}
                </span>
              </div>

              <div>
                <span className="text-white/40 block text-[10px] uppercase font-bold tracking-wider">
                  Actual Entry Date
                </span>
                <span className="text-white font-bold inline-flex items-center gap-1.5">
                  <Calendar className="size-3 text-purple-400" />
                  {festivalDate}
                </span>
              </div>

              <div>
                <span className="text-white/40 block text-[10px] uppercase font-bold tracking-wider">
                  Entry Station / Gate
                </span>
                <span className="text-white/90 font-medium inline-flex items-center gap-1.5">
                  <MapPin className="size-3 text-cyan-400" />
                  {gateDisplay}
                </span>
              </div>
            </div>
          </div>
        ) : (
          /* When neither holder nor registration available (e.g. INVALID scan) */
          <div className="w-full max-w-xl bg-black/50 border border-white/10 rounded-2xl p-4 sm:p-5 text-center text-xs sm:text-sm text-white/70 space-y-1">
            <span className="font-mono text-white/90 font-bold block">
              {festivalDate} · {gateDisplay}
            </span>
            <p className="text-[11px] sm:text-xs text-white/50">
              {result.message || "Pass identification failed. Please verify attendee manually."}
            </p>
          </div>
        )}

        {/* 4. ALREADY USED TODAY: Prior Entry Information Callout */}
        {result.status === "ALREADY_USED" && result.previousEntry && (
          <div className="w-full max-w-xl bg-red-950/80 border-2 border-red-500/60 rounded-2xl p-3.5 sm:p-4 text-left space-y-1 text-xs sm:text-sm shadow-lg">
            <div className="flex items-center gap-2 font-black text-red-300 uppercase tracking-wider text-xs sm:text-sm">
              <Clock className="size-4 text-red-400" />
              Prior Entry Recorded Today
            </div>
            <div className="text-white/80 space-y-1 pt-1 font-medium text-xs sm:text-sm">
              <div className="flex items-center justify-between">
                <span className="text-white/50">First Entry Time:</span>
                <span className="font-mono font-bold text-white text-sm sm:text-base">
                  {formatTime(result.previousEntry.enteredAt) || "Recorded Today"}
                </span>
              </div>
              {result.previousEntry.gate && (
                <div className="flex items-center justify-between">
                  <span className="text-white/50">Entry Gate:</span>
                  <span className="text-white font-semibold">{result.previousEntry.gate}</span>
                </div>
              )}
              {result.previousEntry.scannedBy && (
                <div className="flex items-center justify-between">
                  <span className="text-white/50">Recorded By:</span>
                  <span className="text-white/80">{result.previousEntry.scannedBy}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 5. SUCCESSFUL ENTRY: Confirmation Tag */}
        {isAllowed && result.entry && (
          <div className="w-full max-w-xl bg-emerald-950/70 border border-emerald-500/50 rounded-xl px-4 py-2 text-xs sm:text-sm text-emerald-200 flex items-center justify-between">
            <span className="flex items-center gap-2 font-bold">
              <CheckCircle2 className="size-4 text-emerald-400" />
              Gate Admission Recorded
            </span>
            <span className="font-mono text-emerald-300 font-bold text-xs sm:text-sm">
              {formatTime(result.entry.enteredAt)}
            </span>
          </div>
        )}

        {/* 6. RESET CONTROLS & AUTO-RESET COUNTDOWN */}
        <div className="w-full max-w-xl pt-2 space-y-2.5">
          {/* Main Large Reset Action Button */}
          <Button
            type="button"
            onClick={onReset}
            className={`w-full h-12 sm:h-14 cursor-pointer font-black text-sm sm:text-base uppercase tracking-wider rounded-xl sm:rounded-2xl transition-all shadow-xl flex items-center justify-center gap-2.5 ${theme.buttonBg}`}
          >
            <span>Scan Next Pass</span>
            <ArrowRight className="size-5" />
            <span className="text-[11px] font-mono opacity-60 normal-case tracking-normal">
              (Space / Tap)
            </span>
          </Button>

          {/* Auto-reset Progress Bar & Timer */}
          {autoResetDelay > 0 && (
            <div className="space-y-1">
              <div className="w-full bg-white/10 h-1.5 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-75 ${theme.progressBg}`}
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-white/40 font-mono px-1">
                <span>Auto-reset active</span>
                <span>Ready in {secondsLeft}s</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  // If overlay modal mode is requested (e.g. Full-viewport takeover on phone/tablet/laptop)
  if (isOverlay) {
    return (
      <div
        className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto animate-in fade-in duration-150"
        onClick={(e) => {
          // Clicking outer backdrop immediately resets to scanning
          if (e.target === e.currentTarget) {
            onReset();
          }
        }}
      >
        <div className="w-full max-w-2xl my-auto animate-in zoom-in-95 duration-150">
          {cardContent}
        </div>
      </div>
    );
  }

  // Embedded mode (e.g. inside Admin Scanner tab or inline card)
  return (
    <div className="w-full animate-in fade-in zoom-in-95 duration-150">
      {cardContent}
    </div>
  );
};

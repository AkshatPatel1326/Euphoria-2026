import React, { useState } from "react";
import { Check, Copy, Download, CheckCircle2, XCircle } from "lucide-react";
import {
  FESTIVAL_NAME,
  FESTIVAL_HERO_LINE,
  FESTIVAL_PASS_BADGE,
  FESTIVAL_UNIVERSITY,
  FESTIVAL_ENTRY_INSTRUCTION,
  FESTIVAL_PASS_VALIDITY_DAYS,
} from "../../../config/festivalPassConfig";

export interface MobileFestivalPassHolder {
  fullName: string;
  ticketNumber?: string | null;
  passType?: string;
  holderIndex?: number;
  passNumber?: string;
}

export interface MobileFestivalPassProps {
  holder: MobileFestivalPassHolder;
  qrDataUrl?: string;
  isLoadingQr?: boolean;
  onDownloadQr?: () => void;
  className?: string;
  showActions?: boolean;
}

/**
 * SAGE EUPHORIA 2026 — Synchronized Mobile Festival Pass
 *
 * Visual theme synchronized with the official Euphoria 2026 transactional email system:
 * - Deep near-black & dark charcoal-purple palette (#06030a, #0c0612, #140b1e)
 * - Gold/amber (#F59E0B) restrained eyebrow & badge accents
 * - Emerald green (#34D399 / #10B981) for confirmed entry instruction and active days
 * - High-contrast #ffffff clean QR surface for instantaneous gate scanability
 * - Zero star/sparkle symbols or gaming UI clutter
 */
export const MobileFestivalPass: React.FC<MobileFestivalPassProps> = ({
  holder,
  qrDataUrl,
  isLoadingQr = false,
  onDownloadQr,
  className = "",
  showActions = true,
}) => {
  const [copied, setCopied] = useState(false);

  const passTypeDisplay =
    holder.passType && holder.passType.trim() !== ""
      ? holder.passType
      : "All Access Festival Pass";

  const handleCopyTicket = () => {
    if (holder.ticketNumber) {
      navigator.clipboard.writeText(holder.ticketNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className={`flex flex-col items-center w-full max-w-[360px] mx-auto select-none ${className}`}>
      {/* ─────────────────────────────────────────────────────────────
          CREDENTIAL CARD (Dark Euphoria Transactional Theme)
          ───────────────────────────────────────────────────────────── */}
      <div className="w-full relative rounded-2xl p-4 sm:p-5 bg-[#0c0612] bg-gradient-to-b from-[#140b1e] via-[#100818] to-[#0c0612] border border-white/[0.12] shadow-2xl shadow-black/80 text-white flex flex-col items-center">
        
        {/* HEADER SECTION */}
        <div className="text-center w-full">
          <h1 className="text-2xl font-black tracking-[0.14em] text-white uppercase">
            {FESTIVAL_NAME}
          </h1>

          <p className="text-[9px] tracking-[0.22em] font-semibold text-[#CBD5E1] uppercase mt-0.5">
            {FESTIVAL_HERO_LINE}
          </p>

          <div className="w-10 h-[1.5px] bg-[#F59E0B]/50 mx-auto my-2 rounded-full" />

          <div className="text-[11px] font-bold tracking-[0.18em] text-[#F59E0B] uppercase">
            {FESTIVAL_PASS_BADGE}
          </div>
        </div>

        {/* PASS HOLDER INFO */}
        <div className="w-full text-center mt-3 mb-2 px-1">
          <div className="text-[9px] font-semibold tracking-wider text-[#94A3B8] uppercase">
            Pass Holder
          </div>
          <div className="text-xl font-bold text-white tracking-tight capitalize truncate mt-0.5">
            {holder.fullName || "Festival Guest"}
          </div>
          <div className="text-xs font-medium text-[#D8B4FE] mt-0.5">
            {passTypeDisplay}
          </div>
        </div>

        {/* QR CODE — PRIMARY FUNCTIONAL ELEMENT */}
        <div className="w-full flex flex-col items-center justify-center my-2">
          <div className="w-56 h-56 sm:w-60 sm:h-60 bg-white rounded-xl p-2.5 border border-white/20 shadow-md flex items-center justify-center relative">
            {isLoadingQr ? (
              <div className="flex flex-col items-center justify-center gap-2">
                <div className="size-8 border-2 border-[#A855F7] border-t-transparent rounded-full animate-spin" />
                <span className="text-[11px] font-medium text-slate-600">Preparing QR...</span>
              </div>
            ) : qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`Entry QR for ${holder.ticketNumber || holder.fullName}`}
                className="w-full h-full object-contain"
                style={{ imageRendering: "pixelated" }}
              />
            ) : (
              <div className="text-center p-3">
                <XCircle className="size-7 text-rose-500 mx-auto mb-1" />
                <span className="text-xs font-medium text-slate-600">QR Unavailable</span>
              </div>
            )}
          </div>

          {/* SHORT INSTRUCTION */}
          <div className="mt-2.5 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[#34D399] text-[11px] font-semibold tracking-wide">
            <CheckCircle2 className="size-3 text-[#34D399]" />
            {FESTIVAL_ENTRY_INSTRUCTION}
          </div>
        </div>

        {/* TICKET NUMBER */}
        {holder.ticketNumber && (
          <div className="w-full my-2 px-1">
            <div className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-[#181126] border border-white/[0.12]">
              <div className="flex flex-col text-left">
                <span className="text-[8.5px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Ticket Number
                </span>
                <span className="font-mono text-xs font-bold text-[#F8FAFC] tracking-wider">
                  {holder.ticketNumber}
                </span>
              </div>
              <button
                type="button"
                onClick={handleCopyTicket}
                title="Copy Ticket Number"
                className="p-1.5 rounded-md text-[#94A3B8] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                {copied ? <Check className="size-3.5 text-[#34D399]" /> : <Copy className="size-3.5" />}
              </button>
            </div>
          </div>
        )}

        {/* FESTIVAL PASS VALIDITY (DATA-DRIVEN) */}
        <div className="w-full my-1.5 pt-2 border-t border-white/[0.08]">
          <div className="text-[8.5px] font-semibold text-[#94A3B8] tracking-wider text-center uppercase mb-1.5">
            Festival Pass Validity
          </div>
          <div className="grid grid-cols-3 gap-1.5 w-full">
            {FESTIVAL_PASS_VALIDITY_DAYS.map((dayCfg) => (
              <div
                key={dayCfg.day}
                className={`flex flex-col items-center justify-center p-1.5 rounded-lg border text-center ${
                  dayCfg.isActive
                    ? "bg-[#181126] border-emerald-500/35 text-white"
                    : "bg-[#120d1c]/60 border-white/[0.06] text-[#64748B] opacity-50"
                }`}
              >
                <span
                  className={`text-[9.5px] font-bold uppercase tracking-tight ${
                    dayCfg.isActive ? "text-white" : "line-through text-[#64748B]"
                  }`}
                >
                  {dayCfg.name}
                </span>
                <span
                  className={`text-[7.5px] font-semibold uppercase tracking-wider mt-0.5 ${
                    dayCfg.isActive ? "text-[#34D399]" : "text-[#64748B]"
                  }`}
                >
                  {dayCfg.statusLabel}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* FOOTER: UNIVERSITY BRANDING */}
        <div className="w-full text-center pt-2.5 mt-1 border-t border-white/[0.08]">
          <span className="text-[9.5px] font-bold tracking-[0.18em] text-[#94A3B8] uppercase">
            {FESTIVAL_UNIVERSITY}
          </span>
        </div>
      </div>

      {/* ACTION CONTROLS (DOWNLOAD / COPY) */}
      {showActions && (
        <div className="w-full flex items-center justify-center gap-2 mt-3 px-1">
          {onDownloadQr && (
            <button
              type="button"
              onClick={onDownloadQr}
              disabled={!qrDataUrl || isLoadingQr}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#4A154B] to-[#5B1B52] hover:from-[#5B1B52] hover:to-[#6E2163] border border-white/10 shadow-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <Download className="size-3.5" />
              Download Pass QR
            </button>
          )}

          {holder.ticketNumber && (
            <button
              type="button"
              onClick={handleCopyTicket}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-[#E2E8F0] bg-[#181126] border border-white/10 hover:bg-[#201733] transition-colors cursor-pointer shadow-sm"
            >
              {copied ? (
                <>
                  <Check className="size-3.5 text-[#34D399]" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="size-3.5 text-[#94A3B8]" />
                  Copy Ticket
                </>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default MobileFestivalPass;

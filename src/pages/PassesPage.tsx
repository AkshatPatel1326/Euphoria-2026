import { useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  Ticket,
  Check,
  ShieldCheck,
  Music,
  Trophy,
  Calendar,
  MapPin,
  ArrowRight,
  Users,
  Lock,
  Zap,
} from "lucide-react";
import { Navbar } from "@/components/layout/Navbar";
import { SmoothCursor } from "@/components/magicui/smooth-cursor";
import { PassPurchaseModal } from "@/features/passes/components/PassPurchaseModal";
import { apiGet } from "@/lib/api";
import { FEST_DATES_LINE } from "@/data/festival";

/* ─── Default Pass Data (reused from existing flow) ─── */
interface PassData {
  id: string;
  name: string;
  subtitle?: string | null;
  price: number | null;
  status?: "available" | "coming-soon";
  tagline?: string;
  features?: string[];
  audiences?: string[];
}

const defaultPass: PassData = {
  id: "euphoria-2026-general",
  name: "EUPHORIA 2026",
  subtitle: "GENERAL PASS",
  tagline: "Your entry into Central India's biggest university festival.",
  price: null,
  status: "available",
  audiences: [
    "SAGE University students",
    "Students from other colleges & schools",
    "Open to all festival enthusiasts",
  ],
  features: [
    "Complete 3-day access to Euphoria 2026 (28–30 October 2026)",
    "Entry to all Star Pro Nights and celebrity live concerts",
    "Access to festival stage areas, cultural exhibitions, and food carnivals",
    "Access to open gaming arenas, youth zones, and photo installations",
    "Fast-track RFID / Digital QR code wristband or e-pass",
  ],
};

const fadeUp = {
  hidden: { opacity: 0, y: 16 },
  visible: (i: number = 0) => ({
    opacity: 1,
    y: 0,
    transition: {
      delay: i * 0.08,
      duration: 0.4,
      ease: [0.22, 0.61, 0.36, 1] as [number, number, number, number],
    },
  }),
};

export default function PassesPage() {
  const [searchParams] = useSearchParams();
  const [passData, setPassData] = useState<PassData>(defaultPass);
  const [isPurchaseOpen, setIsPurchaseOpen] = useState(false);
  const [isLoadingPrice, setIsLoadingPrice] = useState(true);

  // Scroll to top and fetch latest dynamic pass details
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });

    apiGet<{ status: string; data: { passes: any[] } }>("/passes")
      .then((res) => {
        if (res.data?.passes?.[0]) {
          const p = res.data.passes[0];
          setPassData((prev) => ({
            ...prev,
            id: p.id,
            name: p.name,
            subtitle: p.subtitle || prev.subtitle,
            price: p.price,
            status: p.status === "AVAILABLE" ? "available" : "coming-soon",
            tagline: p.tagline || prev.tagline,
            features: p.features || prev.features,
            audiences: p.audiences || prev.audiences,
          }));
        }
      })
      .catch((err) => {
        console.warn("Could not load dynamic pass details, using fallback:", err);
      })
      .finally(() => {
        setIsLoadingPrice(false);
      });
  }, []);

  // Support direct buy intent via ?buy=true query parameter
  useEffect(() => {
    if (searchParams.get("buy") === "true") {
      setIsPurchaseOpen(true);
    }
  }, [searchParams]);

  // Document title for SEO and shareability
  useEffect(() => {
    document.title = "Festival Passes | SAGE Euphoria 2026";
    return () => {
      document.title = "SAGE Euphoria 2026 — The Defining Campus Experience";
    };
  }, []);

  return (
    <div className="min-h-screen bg-euphoria-dark text-white selection:bg-euphoria-aqua/30 selection:text-white flex flex-col relative overflow-x-hidden">
      <SmoothCursor />
      <Navbar />

      {/* Atmospheric ambient glows */}
      <div className="fixed inset-0 pointer-events-none -z-10 overflow-hidden" aria-hidden="true">
        <div className="absolute top-16 left-1/4 w-[500px] h-[500px] rounded-full bg-euphoria-purple/[0.08] blur-[160px]" />
        <div className="absolute top-1/3 right-1/4 w-[450px] h-[450px] rounded-full bg-euphoria-aqua/[0.06] blur-[150px]" />
        <div className="absolute bottom-1/4 left-1/2 -translate-x-1/2 w-[700px] h-[350px] rounded-full bg-euphoria-gold/[0.035] blur-[180px]" />
        <div
          className="absolute inset-0 opacity-[0.025]"
          style={{
            backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`,
          }}
        />
      </div>

      <main className="flex-1 pt-24 min-[400px]:pt-28 sm:pt-32 pb-16 sm:pb-24 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto w-full">
        {/* Back / Home navigation */}
        <motion.div
          variants={fadeUp}
          initial="hidden"
          animate="visible"
          custom={0}
          className="mb-6 sm:mb-8"
        >
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold tracking-wider text-white/70 hover:text-white transition-colors group cursor-pointer"
          >
            <ArrowLeft className="size-4 text-euphoria-aqua group-hover:-translate-x-1 transition-transform" />
            <span>Back to Euphoria Home</span>
          </Link>
        </motion.div>

        {/* ─── Hero Header & Identity ─── */}
        <div className="text-center sm:text-left mb-8 sm:mb-10">
          <motion.div
            variants={fadeUp}
            initial="hidden"
            animate="visible"
            custom={1}
            className="inline-flex flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-2 px-4 py-2 sm:px-4 sm:py-1.5 rounded-2xl sm:rounded-full border border-euphoria-gold/40 bg-euphoria-gold/10 backdrop-blur-md mb-3 sm:mb-4 text-center max-w-full"
          >
            <div className="inline-flex items-center gap-2">
              <span className="size-2 rounded-full bg-euphoria-gold animate-pulse shrink-0" />
              <span className="text-xs sm:text-xs font-black tracking-[0.18em] sm:tracking-[0.2em] uppercase text-euphoria-gold whitespace-nowrap">
                EUPHORIA 2026
              </span>
            </div>
            <span className="hidden sm:inline text-euphoria-gold/50 text-xs" aria-hidden="true">
              •
            </span>
            <span className="text-[10px] sm:text-xs font-bold sm:font-extrabold tracking-[0.12em] sm:tracking-[0.2em] uppercase text-euphoria-gold/90 whitespace-nowrap">
              {FEST_DATES_LINE}
            </span>
          </motion.div>

          <motion.h1
            variants={fadeUp}
            initial="hidden"
            animate="visible"
            custom={2}
            className="text-3xl min-[380px]:text-4xl sm:text-5xl md:text-6xl font-black tracking-tight uppercase leading-[1.08] text-white"
          >
            FESTIVAL{" "}
            <span className="bg-gradient-to-r from-euphoria-gold via-euphoria-purple to-euphoria-aqua bg-clip-text text-transparent">
              PASS
            </span>
          </motion.h1>

          <motion.p
            variants={fadeUp}
            initial="hidden"
            animate="visible"
            custom={3}
            className="mt-3 text-sm sm:text-base text-white/80 max-w-2xl leading-relaxed"
          >
            Your all-inclusive gateway to SAGE Euphoria 2026. Experience Central
            India&apos;s most electrifying 3-day university festival — featuring
            celebrity Pro Nights, cultural battles, gaming arenas, and carnival zones.
          </motion.p>
        </div>

        {/* ─── Primary Purchase Destination Card (Mobile-First & Concise) ─── */}
        <motion.div
          variants={fadeUp}
          initial="hidden"
          animate="visible"
          custom={4}
          className="relative rounded-3xl border border-white/[0.08] bg-gradient-to-b from-white/[0.04] to-white/[0.01] backdrop-blur-xl p-5 min-[400px]:p-6 sm:p-8 lg:p-10 shadow-2xl mb-10 overflow-hidden"
        >
          {/* Subtle top border accent */}
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-euphoria-gold via-euphoria-purple to-euphoria-aqua opacity-80" />

          {/* Header Strip */}
          <div className="flex items-center justify-between gap-2.5 pb-6 border-b border-white/[0.08]">
            <div className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-bold tracking-wider uppercase text-euphoria-gold">
              <Ticket className="size-3.5 text-euphoria-gold" />
              <span>All-Access Festival Pass</span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-white/60 tracking-wider">
              <MapPin className="size-3 text-euphoria-gold" />
              <span>SAGE University Indore</span>
            </div>
          </div>

          {/* Price & Primary CTA Block */}
          <div className="py-6 sm:py-8 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div>
              <span className="text-[11px] sm:text-xs font-semibold tracking-[0.25em] uppercase text-white/50 block mb-1">
                All-Inclusive 3-Day Pass
              </span>
              {isLoadingPrice ? (
                <div className="h-12 w-48 bg-white/10 animate-pulse rounded-lg" />
              ) : passData.price !== null ? (
                <div className="flex items-baseline gap-2.5">
                  <span className="text-4xl min-[400px]:text-5xl font-black text-euphoria-gold tracking-tight drop-shadow-[0_2px_12px_rgba(212,175,55,0.25)]">
                    ₹{passData.price.toLocaleString("en-IN")}
                  </span>
                  <span className="text-xs text-white/60 tracking-wide">
                    / person (all 3 days)
                  </span>
                </div>
              ) : (
                <div className="text-xl sm:text-2xl font-black text-euphoria-gold tracking-wider uppercase">
                  Price To Be Announced
                </div>
              )}
              <p className="text-xs text-white/60 mt-1">
                Includes campus entry, stage arenas, exhibitions, and all Star Pro Nights.
              </p>
            </div>

            {/* Primary Action Button */}
            <div className="w-full md:w-auto shrink-0">
              {passData.status === "available" ? (
                <button
                  id="buy-pass-cta"
                  onClick={() => setIsPurchaseOpen(true)}
                  className="w-full sm:w-auto min-w-[240px] px-8 py-4 rounded-xl bg-gradient-to-r from-amber-400 via-amber-300 to-amber-400 text-neutral-950 font-black tracking-wider uppercase text-sm sm:text-base border border-amber-300/50 shadow-xl shadow-amber-500/25 hover:brightness-105 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:outline-none transition-all duration-300 flex items-center justify-center gap-2.5 cursor-pointer"
                >
                  <Ticket className="size-5 text-neutral-950 shrink-0" />
                  <span>BUY PASS</span>
                  <ArrowRight className="size-4 text-neutral-950 shrink-0" />
                </button>
              ) : (
                <button
                  disabled
                  className="w-full sm:w-auto min-w-[240px] px-8 py-4 rounded-xl bg-white/[0.06] text-white/50 font-bold tracking-wider uppercase text-sm border border-white/[0.08] cursor-not-allowed flex items-center justify-center gap-2"
                >
                  <Lock className="size-4 shrink-0" />
                  <span>COMING SOON</span>
                </button>
              )}
            </div>
          </div>

          {/* Quick Trust Badges */}
          <div className="pt-4 border-t border-white/[0.06] flex flex-wrap items-center justify-center sm:justify-start gap-x-6 gap-y-2 text-[11px] sm:text-xs text-white/60">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="size-3.5 text-euphoria-aqua" />
              <span>Instant Digital QR E-Pass</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="size-3.5 text-euphoria-purple" />
              <span>Valid for All 3 Days</span>
            </span>
          </div>
        </motion.div>

        {/* ─── What The Festival Pass Provides ─── */}
        <motion.div
          variants={fadeUp}
          initial="hidden"
          animate="visible"
          custom={5}
          className="mb-10"
        >
          <div className="flex items-center gap-2 mb-4">
            <Ticket className="size-4 text-euphoria-gold" />
            <h2 className="text-base sm:text-lg font-bold tracking-wider uppercase text-white/95">
              What Your Pass Includes
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
            <div className="p-4 rounded-2xl bg-white/[0.025] border border-white/[0.06] flex items-start gap-3">
              <div className="size-9 rounded-xl bg-euphoria-purple/15 border border-euphoria-purple/30 flex items-center justify-center shrink-0 text-euphoria-purple">
                <Music className="size-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">All Star Pro Nights</h3>
                <p className="text-xs text-white/60 mt-0.5 leading-relaxed">
                  Entry to all evening celebrity concerts, DJ arenas, and live musical spectacles.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white/[0.025] border border-white/[0.06] flex items-start gap-3">
              <div className="size-9 rounded-xl bg-euphoria-aqua/15 border border-euphoria-aqua/30 flex items-center justify-center shrink-0 text-euphoria-aqua">
                <Calendar className="size-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">Full 3-Day Fest Access</h3>
                <p className="text-xs text-white/60 mt-0.5 leading-relaxed">
                  Valid across 28, 29, and 30 October 2026 at SAGE University Indore campus.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white/[0.025] border border-white/[0.06] flex items-start gap-3">
              <div className="size-9 rounded-xl bg-euphoria-gold/15 border border-euphoria-gold/30 flex items-center justify-center shrink-0 text-euphoria-gold">
                <Ticket className="size-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">Festival Grounds & Arenas</h3>
                <p className="text-xs text-white/60 mt-0.5 leading-relaxed">
                  Explore gaming zones, cultural showcases, food carnivals, and interactive installations.
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white/[0.025] border border-white/[0.06] flex items-start gap-3">
              <div className="size-9 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0 text-white/80">
                <Check className="size-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-white">Fast-Track Entry</h3>
                <p className="text-xs text-white/60 mt-0.5 leading-relaxed">
                  Quick digital QR scanning at gates with wristband collection on arrival.
                </p>
              </div>
            </div>
          </div>
        </motion.div>

        {/* ─── Important Clarification: Pass vs. Individual Events ─── */}
        <motion.div
          variants={fadeUp}
          initial="hidden"
          animate="visible"
          custom={6}
          className="rounded-2xl border border-euphoria-aqua/25 bg-euphoria-aqua/[0.03] p-5 sm:p-6 mb-10"
        >
          <div className="flex items-start gap-3">
            <div className="size-8 rounded-lg bg-euphoria-aqua/15 border border-euphoria-aqua/30 flex items-center justify-center shrink-0 text-euphoria-aqua mt-0.5">
              <Trophy className="size-4" />
            </div>
            <div className="space-y-2">
              <h2 className="text-sm sm:text-base font-bold text-white tracking-wide">
                Festival Pass vs. Competition Registrations
              </h2>
              <p className="text-xs sm:text-sm text-white/75 leading-relaxed">
                <strong className="text-white">Festival Pass:</strong> Provides entry to the campus, festival zones, and all Star Pro Nights for attendees and music enthusiasts.
              </p>
              <p className="text-xs sm:text-sm text-white/75 leading-relaxed">
                <strong className="text-white">Competition Events:</strong> If you wish to compete as a participant in specific contests (such as Dance, Battle of Bands, Coding Hackathons, Cricket, Gaming, etc.), individual event registration is required.
              </p>
              <div className="pt-2">
                <Link
                  to="/#events"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-euphoria-aqua hover:underline underline-offset-4 cursor-pointer"
                >
                  <span>Explore Competition Events</span>
                  <ArrowRight className="size-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </motion.div>

        {/* ─── Existing Registrations / Quick Help ─── */}
        <motion.div
          variants={fadeUp}
          initial="hidden"
          animate="visible"
          custom={7}
          className="text-center p-6 rounded-2xl border border-white/[0.06] bg-white/[0.015]"
        >
          <p className="text-xs sm:text-sm text-white/70">
            Already bought a pass or registered for events?
          </p>
          <div className="mt-2">
            <Link
              to="/my-registrations"
              className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-euphoria-gold hover:text-white transition-colors underline underline-offset-4 decoration-euphoria-gold/50 cursor-pointer"
            >
              <span>Look up your pass under My Tickets</span>
              <ArrowRight className="size-3.5" />
            </Link>
          </div>
        </motion.div>
      </main>

      {/* Existing Pass Purchase Modal (preserves full OTP, data validation & Easebuzz flow) */}
      <PassPurchaseModal
        isOpen={isPurchaseOpen}
        onClose={() => setIsPurchaseOpen(false)}
        pass={passData}
      />

      {/* Subtle minimalist bottom note */}
      <div className="py-8 text-center text-xs text-white/35 border-t border-white/[0.06]">
        &copy; 2026 SAGE Euphoria · SAGE University Indore
      </div>
    </div>
  );
}

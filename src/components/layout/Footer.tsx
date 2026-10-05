import { useRef } from "react";
import { useNavigate, useLocation } from "react-router";
import { motion, useInView } from "framer-motion";
import { ExternalLink, Instagram, MapPin } from "lucide-react";
import { BlurFade } from "@/components/magicui/blur-fade";
import { Marquee, MarqueeItem } from "@/components/magicui/marquee";

interface FooterLinkItem {
  label: string;
  href: string;
  isRoute?: boolean;
}

const footerLinks: FooterLinkItem[] = [
  { label: "Home", href: "#home" },
  { label: "About", href: "#about" },
  { label: "Events", href: "/events", isRoute: true },
  { label: "Passes", href: "/passes", isRoute: true },
  { label: "Sponsors", href: "#sponsors" },
  { label: "FAQ", href: "#faq" },
  { label: "Contact", href: "#contact" },
];

/* ── Closing statement lines ──────────────────────────────── */
const closingLines = [
  { text: "MORE HUES", delay: 0 },
  { text: "MORE PASSION", delay: 0.25 },
  { text: "MORE POWER", delay: 0.5 },
];

/* ── Cinematic background ─────────────────────────────────── */
function FooterBackground() {
  return (
    <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
      <div className="absolute inset-0 bg-euphoria-darker" />

      {/* Deep plum glow — bottom center */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 65% 45% at 50% 100%, rgba(91,27,82,0.18) 0%, transparent 55%)",
        }}
      />

      {/* Teal glow — bottom right */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 35% 30% at 80% 90%, rgba(23,111,99,0.10) 0%, transparent 50%)",
        }}
      />

      {/* Purple atmospheric — left */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 30% 35% at 15% 70%, rgba(162,50,160,0.06) 0%, transparent 50%)",
        }}
      />

      {/* Gold accent — center */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 25% 20% at 50% 60%, rgba(175,153,71,0.04) 0%, transparent 40%)",
        }}
      />

      {/* Subtle grain */}
      <div
        className="absolute inset-0 opacity-[0.02]"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />
    </div>
  );
}

/* ── Large background marquee ─────────────────────────────── */
function FooterMarquee() {
  const text = "EUPHORIA  ·  ";

  return (
    <div
      className="absolute inset-0 flex items-center overflow-hidden pointer-events-none select-none"
      aria-hidden="true"
      style={{ opacity: 0.025 }}
    >
      <Marquee speed={12} direction="left" pauseOnHover={false}>
        {Array.from({ length: 8 }).map((_, i) => (
          <MarqueeItem key={i}>
            <span
              className="text-[11vw] sm:text-[9vw] md:text-[7.5vw] font-black tracking-wider mx-0"
              style={{
                WebkitTextStroke: "1.5px rgba(162, 50, 160, 0.22)",
                color: "transparent",
                textShadow: "0 0 60px rgba(162, 50, 160, 0.04)",
              }}
            >
              {text}
            </span>
          </MarqueeItem>
        ))}
      </Marquee>
    </div>
  );
}

/* ── Animated gradient divider ─────────────────────────────── */
function GradientDivider() {
  return (
    <div className="relative w-full h-px mb-8 sm:mb-10 lg:mb-12 overflow-hidden">
      <div
        className="absolute inset-0 animate-gradient-shift"
        style={{
          background:
            "linear-gradient(90deg, transparent, rgba(162,50,160,0.3), rgba(175,153,71,0.4), rgba(23,111,99,0.3), transparent)",
          backgroundSize: "200% 100%",
        }}
      />
    </div>
  );
}

/* ── Main Footer ──────────────────────────────────────────── */
export function Footer() {
  const footerRef = useRef<HTMLElement>(null);
  const inView = useInView(footerRef, { once: true, margin: "-20px" });
  const navigate = useNavigate();
  const location = useLocation();

  const handleFooterClick = (link: FooterLinkItem) => {
    if (link.href === "/events") {
      if (location.pathname === "/events") {
        document.getElementById("events")?.scrollIntoView({ behavior: "smooth" });
      } else {
        navigate("/events");
        if (["/", "/pro-night"].includes(location.pathname)) {
          document.getElementById("events")?.scrollIntoView({ behavior: "smooth" });
        }
      }
      return;
    }

    if (link.href === "#home") {
      if (location.pathname === "/") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else if (["/events", "/pro-night"].includes(location.pathname)) {
        navigate("/");
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        navigate("/");
        setTimeout(() => window.scrollTo({ top: 0, behavior: "instant" }), 50);
      }
      return;
    }

    if (link.isRoute || link.href.startsWith("/")) {
      if (location.pathname !== link.href) {
        navigate(link.href);
      }
      window.scrollTo({ top: 0, behavior: "instant" });
      return;
    }

    if (["/", "/events", "/pro-night"].includes(location.pathname)) {
      document.querySelector(link.href)?.scrollIntoView({ behavior: "smooth" });
    } else {
      navigate("/" + link.href);
    }
  };

  return (
    <footer
      id="contact"
      ref={footerRef}
      className="relative overflow-hidden"
    >
      <FooterBackground />
      <FooterMarquee />

      {/* ═══ CINEMATIC CLOSING STATEMENT ═══════════════════════ */}
      <div className="relative z-10 flex flex-col items-center justify-center py-12 sm:py-16 lg:py-20">
        <div className="flex flex-col items-center gap-3 sm:gap-4">
          {closingLines.map((line, i) => (
            <motion.div
              key={line.text}
              initial={{ opacity: 0, y: 16, filter: "blur(6px)" }}
              animate={
                inView
                  ? { opacity: 1, y: 0, filter: "blur(0px)" }
                  : { opacity: 0, y: 16, filter: "blur(6px)" }
              }
              transition={{
                duration: 0.45,
                delay: 0.1 + line.delay * 0.5,
                ease: [0.25, 0.1, 0.25, 1],
              }}
            >
              <span
                className="block font-black tracking-[0.08em] text-center"
                style={{
                  fontSize: "clamp(1.8rem, 5.5vw, 4.5rem)",
                  background:
                    i === 0
                      ? "linear-gradient(90deg, #AF9947, #d4af37)"
                      : i === 1
                        ? "linear-gradient(90deg, #A232A0, #c94dc9)"
                        : "linear-gradient(90deg, #176F63, #3EEED5)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                  backgroundClip: "text",
                }}
              >
                {line.text}
              </span>
            </motion.div>
          ))}
        </div>

        {/* Subtle atmospheric glow behind closing text */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={inView ? { opacity: 1 } : { opacity: 0 }}
          transition={{ duration: 2, delay: 0.5 }}
          className="absolute inset-0 flex items-center justify-center pointer-events-none"
          aria-hidden="true"
        >
          <div
            className="w-[400px] h-[300px] sm:w-[600px] sm:h-[400px] rounded-full"
            style={{
              background:
                "radial-gradient(circle, rgba(162,50,160,0.06) 0%, rgba(175,153,71,0.04) 40%, transparent 70%)",
              filter: "blur(60px)",
            }}
          />
        </motion.div>
      </div>

      {/* ═══ MINIMAL PRACTICAL FOOTER ═════════════════════════ */}
      <div className="relative z-10 mx-auto max-w-[1536px] px-4 sm:px-6 lg:px-8">
        <GradientDivider />

        <BlurFade inViewMargin="-30px" className="pb-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-8">
            {/* Brand & Official Link */}
            <div className="lg:col-span-3 space-y-3">
              <div className="flex items-center gap-3">
                <span className="text-lg font-bold tracking-widest text-euphoria-aqua/75">
                  SAGE
                </span>
                <span className="text-lg font-light tracking-widest text-white/70">
                  Euphoria
                </span>
                <span className="text-[8px] font-semibold tracking-wider text-euphoria-gold/70 border border-euphoria-gold/35 rounded px-1.5 py-0.5">
                  2026
                </span>
              </div>
              <p className="text-xs text-white/65 sm:text-white/50 max-w-sm leading-relaxed">
                SAGE University Indore&apos;s flagship annual festival — a
                three-day celebration of culture, innovation, and sport.
              </p>
              <div className="pt-1">
                <a
                  href="https://sageuniversity.in/"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="SAGE University official website (opens in new tab)"
                  className="inline-flex items-center gap-1.5 text-xs text-white/70 hover:text-euphoria-aqua transition-colors duration-200 group focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-euphoria-aqua/50 rounded"
                >
                  <span className="underline underline-offset-4 decoration-white/30 group-hover:decoration-euphoria-aqua">
                    sageuniversity.in
                  </span>
                  <ExternalLink className="size-3 text-white/50 group-hover:text-euphoria-aqua transition-colors" />
                </a>
              </div>
            </div>

            {/* Navigation */}
            <div className="lg:col-span-2">
              <span className="text-xs sm:text-[13px] tracking-[0.25em] uppercase text-white/90 font-bold block mb-3">
                Navigation
              </span>
              <nav className="flex flex-col space-y-1 sm:space-y-2">
                {footerLinks.map((link) => (
                  <button
                    key={link.href}
                    onClick={() => handleFooterClick(link)}
                    className="relative min-h-[36px] flex items-center py-1 sm:py-0.5 text-xs sm:text-[11px] text-white/75 sm:text-white/60 tracking-[0.15em] uppercase transition-colors duration-200 hover:text-euphoria-aqua group focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-euphoria-aqua/50 rounded text-left w-fit cursor-pointer"
                  >
                    <span>{link.label}</span>
                    <span className="absolute bottom-0 left-0 h-px w-0 bg-euphoria-aqua/60 transition-all duration-200 group-hover:w-full" />
                  </button>
                ))}
              </nav>
            </div>

            {/* Contact */}
            <div className="lg:col-span-4">
              <span className="text-xs sm:text-[13px] tracking-[0.25em] uppercase text-white/90 font-bold block mb-3">
                Contact
              </span>
              <div className="space-y-3.5 text-xs text-white/70">
                <div>
                  <span className="text-[10px] sm:text-[11px] font-bold tracking-[0.15em] uppercase text-euphoria-aqua block mb-1">
                    Student Coordinators
                  </span>
                  <div className="space-y-1 text-white/80">
                    <p className="flex flex-wrap items-center gap-1.5">
                      <span>Mr. Krishna Goyal:</span>
                      <a
                        href="tel:7049019960"
                        className="text-white hover:text-euphoria-aqua transition-colors font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-euphoria-aqua/50 rounded"
                      >
                        7049019960
                      </a>
                    </p>
                    <p className="flex flex-wrap items-center gap-1.5">
                      <span>Ms. Era Jain:</span>
                      <a
                        href="tel:8887901832"
                        className="text-white hover:text-euphoria-aqua transition-colors font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-euphoria-aqua/50 rounded"
                      >
                        8887901832
                      </a>
                    </p>
                  </div>
                </div>

                <div>
                  <span className="text-[10px] sm:text-[11px] font-bold tracking-[0.15em] uppercase text-euphoria-gold block mb-1">
                    Sponsorship Queries
                  </span>
                  <div className="space-y-1 text-white/80">
                    <p className="flex flex-wrap items-center gap-1.5">
                      <span>Dr. Ragvendra Dubey:</span>
                      <a
                        href="tel:9893422022"
                        className="text-white hover:text-euphoria-gold transition-colors font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-euphoria-gold/50 rounded"
                      >
                        9893422022
                      </a>
                    </p>
                    <p className="flex flex-wrap items-center gap-1.5">
                      <span>Prof. Sanket Jain:</span>
                      <a
                        href="tel:9977370767"
                        className="text-white hover:text-euphoria-gold transition-colors font-medium focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-euphoria-gold/50 rounded"
                      >
                        9977370767
                      </a>
                    </p>
                  </div>
                </div>

                <div className="pt-1.5 border-t border-white/[0.08] space-y-1 text-white/70">
                  <a
                    href="mailto:sage.euphoria@sageuniversity.in"
                    className="block hover:text-euphoria-aqua transition-colors font-medium break-all focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-euphoria-aqua/50 rounded"
                  >
                    sage.euphoria@sageuniversity.in
                  </a>
                  <a
                    href="mailto:sponsorship@sageuniversity.in"
                    className="block hover:text-euphoria-gold transition-colors font-medium break-all focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-euphoria-gold/50 rounded"
                  >
                    sponsorship@sageuniversity.in
                  </a>
                </div>
              </div>
            </div>

            {/* Our Location & Follow Us */}
            <div className="lg:col-span-3 space-y-4">
              <div>
                <span className="text-xs sm:text-[13px] tracking-[0.25em] uppercase text-white/90 font-bold block mb-3">
                  Our Location
                </span>
                <a
                  href="https://www.google.com/maps/search/?api=1&query=SAGE+University+Indore"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="View SAGE University Indore location on Google Maps (opens in new tab)"
                  className="group relative block w-full max-w-[260px] h-[148px] rounded-xl overflow-hidden border border-white/10 bg-euphoria-dark/80 hover:border-euphoria-aqua/40 transition-all duration-300 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-euphoria-aqua/50"
                >
                  {/* Styled vector map background */}
                  <div className="absolute inset-0 bg-[#0c0a17]">
                    <svg
                      className="absolute inset-0 w-full h-full opacity-40 group-hover:opacity-50 transition-opacity duration-300"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 260 150"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      <defs>
                        <linearGradient id="mapGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                          <stop offset="0%" stopColor="#176F63" stopOpacity="0.3" />
                          <stop offset="50%" stopColor="#5B1B52" stopOpacity="0.2" />
                          <stop offset="100%" stopColor="#0c0a17" stopOpacity="0.9" />
                        </linearGradient>
                        <pattern id="mapGrid" width="20" height="20" patternUnits="userSpaceOnUse">
                          <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="0.5" />
                        </pattern>
                      </defs>
                      <rect width="100%" height="100%" fill="url(#mapGrad)" />
                      <rect width="100%" height="100%" fill="url(#mapGrid)" />
                      
                      {/* Stylized arterial roads representing Indore Bypass Road & Campus entrance */}
                      <path d="M -20 110 Q 70 80 130 90 T 280 40" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="3" strokeLinecap="round" />
                      <path d="M 130 -10 Q 135 50 130 90 T 115 160" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="2.5" strokeLinecap="round" />
                      <path d="M -10 45 Q 80 55 130 90 T 270 120" fill="none" stroke="rgba(62,238,213,0.22)" strokeWidth="1.5" strokeDasharray="3 3" />
                      <path d="M 40 160 Q 90 120 130 90 T 210 -10" fill="none" stroke="rgba(175,153,71,0.22)" strokeWidth="1.5" />
                      
                      {/* Road label */}
                      <text x="14" y="128" fill="rgba(255,255,255,0.25)" fontSize="7" fontFamily="sans-serif" letterSpacing="0.5">Indore Bypass Rd</text>
                    </svg>

                    {/* Ambient glow at marker location */}
                    <div
                      className="absolute top-[46px] left-[130px] -translate-x-1/2 -translate-y-1/2 w-16 h-16 rounded-full pointer-events-none"
                      style={{
                        background: "radial-gradient(circle, rgba(62,238,213,0.25) 0%, rgba(162,50,160,0.12) 50%, transparent 75%)",
                      }}
                    />

                    {/* Animated Pulse Pin Beacon */}
                    <div className="absolute top-[46px] left-[130px] -translate-x-1/2 -translate-y-1/2 flex items-center justify-center pointer-events-none">
                      <span className="absolute size-8 rounded-full bg-euphoria-aqua/20 animate-ping opacity-60" />
                      <span className="absolute size-4 rounded-full bg-euphoria-aqua/40" />
                      <div className="relative size-6 rounded-full bg-euphoria-darker/90 border border-euphoria-aqua/60 flex items-center justify-center shadow-lg shadow-black/50">
                        <MapPin className="size-3.5 text-euphoria-aqua" />
                      </div>
                    </div>
                  </div>

                  {/* Card Overlay Content */}
                  <div className="relative z-10 h-full flex flex-col justify-between p-2.5">
                    <div className="flex items-start justify-between">
                      <span className="text-[9px] font-semibold tracking-wider uppercase px-1.5 py-0.5 rounded bg-black/60 backdrop-blur-xs border border-white/10 text-white/80">
                        Campus
                      </span>
                      <span className="text-[9px] text-euphoria-aqua flex items-center gap-0.5 font-medium group-hover:underline">
                        Directions
                        <ExternalLink className="size-2.5" />
                      </span>
                    </div>

                    <div className="bg-black/70 backdrop-blur-md rounded-lg p-2 border border-white/10 group-hover:border-white/20 transition-colors">
                      <p className="text-[11px] font-bold text-white tracking-wide truncate">
                        SAGE University, Indore
                      </p>
                      <p className="text-[9px] text-white/60 truncate">
                        Kailod Kartal, Indore Bypass Rd
                      </p>
                      <div className="mt-1 flex items-center justify-between pt-1 border-t border-white/[0.08]">
                        <span className="text-[9px] font-semibold tracking-wider text-euphoria-gold uppercase">
                          GET DIRECTIONS ↗
                        </span>
                        <span className="text-[8px] text-white/40">MP 452020</span>
                      </div>
                    </div>
                  </div>
                </a>
              </div>

              {/* Follow Us */}
              <div>
                <span className="text-[10px] sm:text-[11px] font-bold tracking-[0.15em] uppercase text-white/60 block mb-1.5">
                  Follow Us
                </span>
                <a
                  href="https://www.instagram.com/sage.euphoria/reels/"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="SAGE Euphoria on Instagram @sage.euphoria (opens in new tab)"
                  className="inline-flex items-center gap-2 text-xs text-white/80 hover:text-euphoria-aqua transition-colors duration-200 group focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-euphoria-aqua/50 rounded py-0.5"
                >
                  <Instagram className="size-4 text-white/70 group-hover:text-euphoria-aqua transition-colors shrink-0" />
                  <span className="underline underline-offset-4 decoration-white/30 group-hover:decoration-euphoria-aqua">
                    @sage.euphoria
                  </span>
                </a>
              </div>
            </div>
          </div>
        </BlurFade>

        {/* Bottom bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 py-6 border-t border-white/[0.06]">
          <p className="text-[11px] text-white/55 sm:text-white/40 tracking-wider">
            &copy; 2026 SAGE Euphoria. All rights reserved.
          </p>
          <p className="text-[11px] text-white/55 sm:text-white/40 tracking-wider">
            SAGE University, Indore
          </p>
        </div>
      </div>
    </footer>
  );
}

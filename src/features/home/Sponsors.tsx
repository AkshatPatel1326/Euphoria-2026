import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { motion, useInView } from "framer-motion";
import useEmblaCarousel from "embla-carousel-react";
import { BlurFade } from "@/components/magicui/blur-fade";
import { Mail } from "lucide-react";
import { apiGet } from "@/lib/api";

/* ── Current Sponsors Interface ─────────────────────────────── */
export interface CurrentSponsor {
  id: string;
  name: string;
  logo: string;
  logoUrl?: string;
  tier?: string | null;
  category?: string | null;
  displayOrder?: number;
  isActive?: boolean;
}

export const INITIAL_CURRENT_SPONSORS: CurrentSponsor[] = [
  {
    id: "sponsor-2026-programmers-point",
    name: "Programmers Point",
    logo: "/assets/Current Sponsor Programers Point.png",
    logoUrl: "/assets/Current Sponsor Programers Point.png",
    displayOrder: 1,
    isActive: true,
  },
  {
    id: "sponsor-2026-samatrix",
    name: "Samatrix.io",
    logo: "/assets/Current Sponsor Samatrix.png",
    logoUrl: "/assets/Current Sponsor Samatrix.png",
    displayOrder: 2,
    isActive: true,
  },
  {
    id: "sponsor-2026-sitabienceip",
    name: "SitaBienceIP",
    logo: "/assets/Current Sponsor Sitabienceip.png",
    logoUrl: "/assets/Current Sponsor Sitabienceip.png",
    displayOrder: 3,
    isActive: true,
  },
  {
    id: "sponsor-2026-universal-informatics",
    name: "Universal Informatics",
    logo: "/assets/Current Sponsor Universal Informatics.png",
    logoUrl: "/assets/Current Sponsor Universal Informatics.png",
    displayOrder: 4,
    isActive: true,
  },
];

// Backwards-compatible export for existing test fixtures
export const currentSponsors = INITIAL_CURRENT_SPONSORS;

/* ── Past sponsor logos (Strictly preserved from existing site) ─ */
export const pastSponsors = [
  { src: "/assets/Past_Sponsors__14_.png", alt: "Radio SAGE" },
  { src: "/assets/Past_Sponsors__7_.png", alt: "Partner" },
  { src: "/assets/Past_Sponsors__8_.png", alt: "Partner" },
  { src: "/assets/Past_Sponsors__9_.png", alt: "Partner" },
  { src: "/assets/Past_Sponsors__12_.png", alt: "Partner" },
  { src: "/assets/Past_Sponsors__21_.png", alt: "Partner" },
  { src: "/assets/Past_Sponsors__22_.png", alt: "Partner" },
  { src: "/assets/Past_Sponsors__23_.png", alt: "Partner" },
  { src: "/assets/Past_Sponsors__24_.png", alt: "Partner" },
  { src: "/assets/Past_Sponsors__26_.png", alt: "Partner" },
  { src: "/assets/Past_Sponsors__27_.png", alt: "Partner" },
  { src: "/assets/Past_Sponsors__29_.png", alt: "Partner" },
  { src: "/assets/Past_Sponsors__30_.png", alt: "Partner" },
  { src: "/assets/Past_Sponsors__39_.png", alt: "Partner" },
  { src: "/assets/JH.png", alt: "JH Partner" },
  { src: "/assets/RE.png", alt: "RE Partner" },
];

/* ── Atmospheric background ────────────────────────────────── */
function SponsorBackground() {
  return (
    <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
      <div className="absolute inset-0 bg-euphoria-dark" />

      {/* Deep plum glow */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 60% 40% at 50% 90%, rgba(91,27,82,0.14) 0%, transparent 60%)",
        }}
      />

      {/* Gold accent glow — center */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 45% 35% at 50% 35%, rgba(175,153,71,0.06) 0%, transparent 50%)",
        }}
      />

      {/* Teal accent — right */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 30% 25% at 85% 65%, rgba(23,111,99,0.07) 0%, transparent 50%)",
        }}
      />

      {/* Subtle grain */}
      <div
        className="absolute inset-0 opacity-[0.015]"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />
    </div>
  );
}

/* ── Animated gradient divider ──────────────────────────────── */
function GradientDivider() {
  return (
    <div className="relative w-full h-px mb-8 sm:mb-10 lg:mb-12 overflow-hidden">
      <div
        className="absolute inset-0 animate-gradient-shift"
        style={{
          background:
            "linear-gradient(90deg, transparent, rgba(162,50,160,0.25), rgba(175,153,71,0.35), rgba(23,111,99,0.25), transparent)",
          backgroundSize: "200% 100%",
        }}
      />
    </div>
  );
}

/* ── Main Sponsors Section ─────────────────────────────────── */
export function Sponsors() {
  const sectionRef = useRef<HTMLElement>(null);
  const inView = useInView(sectionRef, { once: true, margin: "-20px" });

  // Dynamic sponsor state loaded from public API
  const [sponsorsList, setSponsorsList] = useState<CurrentSponsor[]>(INITIAL_CURRENT_SPONSORS);
  const [isLoading, setIsLoading] = useState(true);

  // Fetch dynamic sponsors on mount
  useEffect(() => {
    let isMounted = true;
    async function fetchSponsors() {
      try {
        const res = await apiGet<{
          status: string;
          count: number;
          data: { sponsors: Array<any> };
        }>("/sponsors");

        if (isMounted && res.status === "success" && Array.isArray(res.data?.sponsors)) {
          if (res.data.sponsors.length > 0) {
            const mapped: CurrentSponsor[] = res.data.sponsors.map((s) => ({
              id: s.id,
              name: s.name,
              logo: s.logoUrl || s.logo,
              logoUrl: s.logoUrl || s.logo,
              tier: s.tier,
              category: s.category,
              displayOrder: s.displayOrder ?? s.order ?? 0,
              isActive: s.isActive ?? true,
            }));
            setSponsorsList(mapped);
          }
        }
      } catch {
        // Graceful fallback to static 2026 sponsors if API offline
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }
    fetchSponsors();
    return () => {
      isMounted = false;
    };
  }, []);

  const activeSponsors = useMemo(() => {
    return sponsorsList.filter((s) => s.isActive !== false);
  }, [sponsorsList]);

  // Seamless infinite loop: Calculate required slide repetition so Embla has enough items (>= 6)
  // to loop continuously without blank spaces on any viewport width (desktop displays 3 at once)
  const renderedSlides = useMemo(() => {
    if (activeSponsors.length === 0) return [];
    const minSlidesRequired = 6;
    const repeatCount = Math.max(1, Math.ceil(minSlidesRequired / activeSponsors.length));
    const result: Array<CurrentSponsor & { uniqueKey: string; originalIndex: number }> = [];

    for (let rep = 0; rep < repeatCount; rep++) {
      for (let i = 0; i < activeSponsors.length; i++) {
        const item = activeSponsors[i];
        result.push({
          ...item,
          uniqueKey: `${item.id}-loop-${rep}-${i}`,
          originalIndex: i,
        });
      }
    }
    return result;
  }, [activeSponsors]);

  /* Embla Carousel with Infinite Looping */
  const shouldLoop = activeSponsors.length > 1;
  const [emblaRef, emblaApi] = useEmblaCarousel({
    align: "start",
    loop: shouldLoop,
  });

  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const scrollPrev = useCallback(() => {
    if (emblaApi) emblaApi.scrollPrev();
  }, [emblaApi]);

  const scrollNext = useCallback(() => {
    if (emblaApi) emblaApi.scrollNext();
  }, [emblaApi]);

  const scrollTo = useCallback(
    (index: number) => {
      if (emblaApi) emblaApi.scrollTo(index);
    },
    [emblaApi]
  );

  const onSelect = useCallback(() => {
    if (!emblaApi) return;
    setSelectedIndex(emblaApi.selectedScrollSnap());
  }, [emblaApi]);

  useEffect(() => {
    if (!emblaApi) return;
    onSelect();
    emblaApi.on("select", onSelect);
    emblaApi.on("reInit", onSelect);
    return () => {
      emblaApi.off("select", onSelect);
      emblaApi.off("reInit", onSelect);
    };
  }, [emblaApi, onSelect]);

  /* ── Automatic Advance: Slides every ~3000ms, paused on hover/focus ── */
  useEffect(() => {
    if (!emblaApi || isPaused || activeSponsors.length <= 1) return;

    const timer = setInterval(() => {
      emblaApi.scrollNext();
    }, 3000);

    return () => clearInterval(timer);
  }, [emblaApi, isPaused, activeSponsors.length]);

  return (
    <section
      id="sponsors"
      ref={sectionRef}
      className="relative py-12 sm:py-16 lg:py-20 overflow-hidden"
    >
      <SponsorBackground />

      <div className="relative z-10 mx-auto max-w-[1536px] px-4 sm:px-6 lg:px-8">
        <GradientDivider />

        {/* ── Editorial Main Heading (Preserved) ──────────────── */}
        <BlurFade inViewMargin="-20px" className="text-center mb-10 sm:mb-14">
          <div className="inline-flex items-center gap-2.5 px-3.5 sm:px-5 py-1.5 sm:py-2 rounded-full border border-euphoria-gold/50 bg-euphoria-gold/[0.14] mb-4 backdrop-blur-sm">
            <span className="w-2 h-2 rounded-full bg-euphoria-gold animate-pulse" />
            <span className="text-xs sm:text-base lg:text-[17px] font-extrabold tracking-[0.18em] sm:tracking-[0.3em] uppercase text-euphoria-gold">
              Partners &amp; Sponsors
            </span>
          </div>
          <h2
            className="font-black tracking-tight leading-[0.9]"
            style={{ fontSize: "clamp(2rem, 5vw, 4rem)" }}
          >
            <span className="block text-white/90">THE</span>
            <span className="block text-white/90">FORCE BEHIND</span>
            <span className="block bg-clip-text text-transparent bg-gradient-to-r from-euphoria-gold via-euphoria-purple to-euphoria-aqua">
              EUPHORIA
            </span>
          </h2>
          <p className="mt-4 sm:mt-5 text-sm sm:text-base text-white/80 sm:text-white/75 max-w-lg mx-auto leading-relaxed font-normal">
            Every great festival is powered by the belief of its partners.
            <br className="hidden sm:inline" />
            Discover the visionary organizations driving SAGE Euphoria forward.
          </p>
        </BlurFade>

        {/* ═════════════════════════════════════════════════════════
            1. CURRENT SPONSORS (AUTOMATIC INFINITE CAROUSEL)
            ═════════════════════════════════════════════════════════ */}
        <div className="mb-16 sm:mb-20">
          {/* Centered Header for Current Sponsors */}
          <div className="text-center mb-8 sm:mb-10">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-euphoria-gold/30 bg-euphoria-gold/[0.08] mb-3">
              <span className="w-2 h-2 rounded-full bg-euphoria-gold animate-pulse" />
              <span className="text-[11px] sm:text-xs font-bold tracking-[0.2em] uppercase text-euphoria-gold">
                2026 EDITION
              </span>
            </div>
            <h3 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-white">
              SPONSORS
            </h3>
            <p className="mt-2 text-xs sm:text-sm sm:text-base text-white/70 max-w-xl mx-auto leading-relaxed">
              Official presenting brands, title partners, and category champions for Euphoria 2026.
            </p>
          </div>

          {/* Autoplay Horizontal Carousel Container or Graceful Empty State */}
          {activeSponsors.length === 0 ? (
            <div className="max-w-md mx-auto text-center p-8 rounded-2xl border border-white/[0.08] bg-white/[0.02] backdrop-blur-md">
              <p className="text-sm font-medium text-white/70 mb-2">
                2026 Sponsor Announcements Coming Soon
              </p>
              <p className="text-xs text-white/40">
                Interested in partnering with SAGE Euphoria 2026? Contact our team below.
              </p>
            </div>
          ) : (
            <div
              className="relative"
              onMouseEnter={() => setIsPaused(true)}
              onMouseLeave={() => setIsPaused(false)}
              onFocusCapture={() => setIsPaused(true)}
              onBlurCapture={() => setIsPaused(false)}
              tabIndex={0}
              role="region"
              aria-label="Current Sponsors Auto-Carousel"
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  scrollPrev();
                } else if (e.key === "ArrowRight") {
                  e.preventDefault();
                  scrollNext();
                }
              }}
            >
              <div
                ref={emblaRef}
                className="overflow-hidden cursor-grab active:cursor-grabbing py-2 -mx-1 px-1"
              >
                <div className="flex -ml-4 sm:-ml-6 touch-pan-y">
                  {renderedSlides.map((sponsor) => (
                    <div
                      key={sponsor.uniqueKey}
                      className="min-w-0 shrink-0 grow-0 basis-[90%] sm:basis-1/2 lg:basis-1/3 pl-4 sm:pl-6"
                    >
                      <motion.div
                        whileHover={{ y: -4 }}
                        transition={{ duration: 0.3, ease: "easeOut" }}
                        className="group relative h-full flex flex-col justify-center items-center p-6 sm:p-7 rounded-2xl border border-white/[0.09] bg-gradient-to-b from-[#181126]/90 via-[#100a1c]/90 to-[#090510]/95 backdrop-blur-xl shadow-[0_8px_32px_rgba(0,0,0,0.36)] transition-all duration-300 hover:border-euphoria-gold/45 hover:shadow-[0_12px_40px_rgba(175,153,71,0.12)] min-h-[290px] overflow-hidden"
                      >
                        {/* Ambient gradient glows */}
                        <div className="absolute -top-24 -right-24 w-44 h-44 bg-euphoria-gold/5 rounded-full blur-3xl pointer-events-none group-hover:bg-euphoria-gold/15 transition-all duration-500" />
                        <div className="absolute -bottom-24 -left-24 w-44 h-44 bg-euphoria-purple/5 rounded-full blur-3xl pointer-events-none group-hover:bg-euphoria-purple/15 transition-all duration-500" />

                        {/* Center Prominent Logo Stage (High Contrast & Undistorted Contain) */}
                        <div className="w-full relative h-36 sm:h-40 rounded-xl bg-gradient-to-b from-white/95 to-white/90 p-4 sm:p-5 flex items-center justify-center shadow-[inset_0_1px_1px_rgba(255,255,255,0.4),0_4px_16px_rgba(0,0,0,0.25)] border border-white/20 group-hover:shadow-[0_8px_24px_rgba(175,153,71,0.18)] transition-all duration-300 z-10">
                          <img
                            src={sponsor.logoUrl || sponsor.logo}
                            alt={sponsor.name}
                            className="w-full h-full object-contain filter drop-shadow-sm transition-transform duration-300 group-hover:scale-105"
                            loading="lazy"
                          />
                        </div>

                        {/* Sponsor Name */}
                        <h4 className="text-base sm:text-lg font-bold text-white group-hover:text-euphoria-gold transition-colors duration-200 mt-4 text-center z-10">
                          {sponsor.name}
                        </h4>

                        {/* Optional Tier & Category Badges */}
                        {(Boolean(sponsor.tier?.trim()) || Boolean(sponsor.category?.trim())) && (
                          <div className="flex flex-wrap items-center justify-center gap-1.5 mt-2 z-10">
                            {sponsor.tier?.trim() && (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-semibold tracking-wide uppercase bg-euphoria-gold/10 text-euphoria-gold border border-euphoria-gold/30 backdrop-blur-sm">
                                {sponsor.tier.trim()}
                              </span>
                            )}
                            {sponsor.category?.trim() && (
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-semibold tracking-wide uppercase bg-purple-500/15 text-purple-300 border border-purple-500/30 backdrop-blur-sm">
                                {sponsor.category.trim()}
                              </span>
                            )}
                          </div>
                        )}
                      </motion.div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Pagination Dots: Rendered matching active sponsor count */}
              {activeSponsors.length > 1 && (
                <div className="flex items-center justify-center gap-2 mt-6 sm:mt-8">
                  {activeSponsors.map((_, index) => {
                    const isDotActive = (selectedIndex % activeSponsors.length) === index;
                    return (
                      <button
                        key={index}
                        type="button"
                        onClick={() => scrollTo(index)}
                        role="tab"
                        aria-selected={isDotActive}
                        aria-label={`Go to sponsor ${index + 1}`}
                        className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                          isDotActive
                            ? "w-7 sm:w-8 bg-gradient-to-r from-euphoria-gold to-euphoria-purple shadow-[0_0_12px_rgba(175,153,71,0.5)]"
                            : "w-2 bg-white/20 hover:bg-white/40"
                        }`}
                      />
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ═════════════════════════════════════════════════════════
            2. PAST SPONSORS & PARTNERS (SECONDARY ARCHIVE GRID)
            ═════════════════════════════════════════════════════════ */}
        <div>
          {/* Section Divider Line with Badge */}
          <div className="relative mb-12 sm:mb-14">
            <div className="absolute inset-0 flex items-center" aria-hidden="true">
              <div className="w-full border-t border-white/[0.08]" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-euphoria-dark px-4 py-1 text-[10px] sm:text-xs tracking-[0.25em] sm:tracking-[0.35em] uppercase text-white/50 border border-white/10 rounded-full backdrop-blur-md">
                Legacy Archive · Previous Editions
              </span>
            </div>
          </div>

          {/* Past Sponsors Editorial Heading */}
          <BlurFade inViewMargin="-20px" className="text-center mb-8 sm:mb-10">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-white/10 bg-white/[0.03] mb-3">
              <span className="w-1.5 h-1.5 rounded-full bg-euphoria-purple" />
              <span className="text-[10px] sm:text-xs font-semibold tracking-[0.2em] uppercase text-white/60">
                Previous Chapters
              </span>
            </div>
            <h3 className="text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-white/90 uppercase">
              PAST SPONSORS &amp; PARTNERS
            </h3>
            <p className="mt-2 text-xs sm:text-sm text-white/60 max-w-lg mx-auto leading-relaxed">
              Honoring the visionary brands, organizations, and media partners that powered the legacy of Euphoria in previous editions.
            </p>
          </BlurFade>

          {/* Compact Secondary Grid: Smaller cards, clean responsive layout, no auto-slider */}
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2.5 sm:gap-3 max-w-6xl mx-auto">
            {pastSponsors.map((logo, i) => (
              <BlurFade
                key={logo.src}
                delay={0.1 + i * 0.025}
                duration={0.4}
                inViewMargin="-40px"
              >
                <motion.div
                  whileHover={{ scale: 1.05, y: -2 }}
                  transition={{ duration: 0.25, ease: "easeOut" }}
                  className="group flex items-center justify-center aspect-square rounded-xl border border-[rgba(156,80,190,0.18)] bg-gradient-to-b from-white/95 to-white/90 p-2.5 sm:p-3 transition-all duration-300 hover:from-white hover:to-white/95 hover:border-[rgba(156,80,190,0.35)] hover:shadow-[inset_0_1px_1px_rgba(255,255,255,0.3),0_4px_16px_rgba(156,80,190,0.16)] shadow-[inset_0_1px_1px_rgba(255,255,255,0.18),0_2px_8px_rgba(0,0,0,0.2)]"
                >
                  <img
                    src={logo.src}
                    alt={logo.alt}
                    title={logo.alt}
                    className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-105"
                    loading="lazy"
                  />
                </motion.div>
              </BlurFade>
            ))}
          </div>
        </div>

        {/* ── Partnership Inquiry Callout ─────────────────────── */}
        <BlurFade delay={0.3} inViewMargin="-40px" className="text-center mt-12 sm:mt-16">
          <div className="inline-flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-3 px-5 sm:px-6 py-3.5 rounded-2xl border border-white/[0.08] bg-white/[0.02] backdrop-blur-md max-w-xl mx-auto">
            <div className="flex items-center gap-2 text-euphoria-gold">
              <Mail className="w-4 h-4 shrink-0 text-euphoria-gold" />
              <span className="text-xs sm:text-sm font-semibold tracking-wider uppercase text-euphoria-gold">
                Partnership Inquiries:
              </span>
            </div>
            <a
              href="mailto:sponsorship@sageuniversity.in"
              className="text-xs sm:text-sm text-euphoria-gold/85 hover:text-euphoria-gold font-semibold underline underline-offset-4 decoration-euphoria-gold/30 hover:decoration-euphoria-gold transition-colors break-all sm:break-normal"
            >
              sponsorship@sageuniversity.in
            </a>
          </div>
        </BlurFade>
      </div>
    </section>
  );
}

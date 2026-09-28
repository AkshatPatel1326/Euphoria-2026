import { useRef, useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { motion, useInView } from "framer-motion";
import { Ticket, ArrowRight, Music, Users, Calendar, ShieldCheck } from "lucide-react";
import { apiGet } from "@/lib/api";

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

export function Passes() {
  const navigate = useNavigate();
  const cardRef = useRef<HTMLDivElement>(null);
  const cardInView = useInView(cardRef, { once: true, amount: 0.2 });

  const [price, setPrice] = useState<number | null>(null);

  useEffect(() => {
    apiGet<{ status: string; data: { passes: any[] } }>("/passes")
      .then((res) => {
        if (res.data?.passes?.[0]?.price != null) {
          setPrice(res.data.passes[0].price);
        }
      })
      .catch(() => {});
  }, []);

  const handleGoToPasses = () => {
    navigate("/passes");
    window.scrollTo({ top: 0, behavior: "instant" });
  };

  return (
    <section
      id="passes"
      className="relative py-12 sm:py-16 lg:py-20 overflow-hidden"
    >
      {/* ─── Atmospheric background ─── */}
      <div className="absolute inset-0 -z-10" aria-hidden="true">
        <div className="absolute inset-0 bg-euphoria-dark" />
        <div className="absolute top-1/2 left-1/3 -translate-y-1/2 w-[500px] h-[350px] rounded-full bg-euphoria-purple/[0.06] blur-[150px]" />
        <div className="absolute top-1/2 right-1/3 -translate-y-1/2 w-[450px] h-[300px] rounded-full bg-euphoria-aqua/[0.04] blur-[140px]" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[250px] rounded-full bg-euphoria-gold/[0.03] blur-[160px]" />
        <div
          className="absolute inset-0 opacity-[0.025]"
          style={{
            backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`,
          }}
        />
      </div>

      {/* ─── Compact Promotional Pass CTA Card ─── */}
      <div ref={cardRef} className="max-w-[960px] mx-auto px-4 sm:px-6 lg:px-8">
        <motion.div
          variants={fadeUp}
          initial="hidden"
          animate={cardInView ? "visible" : "hidden"}
          custom={0}
          className="relative group rounded-3xl p-[1px] bg-gradient-to-r from-euphoria-aqua/30 via-euphoria-purple/30 to-euphoria-gold/30 shadow-[0_0_40px_rgba(0,0,0,0.5)] overflow-hidden"
        >
          {/* Card inner body */}
          <div className="relative rounded-3xl bg-euphoria-dark/90 backdrop-blur-xl p-6 sm:p-8 md:p-10 text-center sm:text-left overflow-hidden">
            {/* Ambient inner glow */}
            <div className="absolute -top-24 -right-24 w-64 h-64 rounded-full bg-euphoria-gold/[0.08] blur-3xl pointer-events-none" />

            <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6 sm:gap-8">
              {/* Left Column: Heading & Concise Pitch */}
              <div className="space-y-3.5 max-w-xl">
                {/* Badge */}
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-euphoria-gold/40 bg-euphoria-gold/10 backdrop-blur-sm">
                  <Ticket className="size-3.5 text-euphoria-gold" />
                  <span className="text-[10px] sm:text-[11px] font-extrabold tracking-[0.2em] uppercase text-euphoria-gold">
                    FESTIVAL ACCESS
                  </span>
                </div>

                {/* Primary Headline */}
                <h2
                  className="text-2xl min-[380px]:text-3xl sm:text-4xl lg:text-[42px] font-black tracking-tight uppercase leading-[1.1] text-white"
                  style={{ fontFamily: "var(--font-heading, inherit)" }}
                >
                  GET YOUR{" "}
                  <span className="bg-gradient-to-r from-euphoria-gold via-euphoria-purple to-euphoria-aqua bg-clip-text text-transparent">
                    EUPHORIA PASS
                  </span>
                </h2>

                {/* Subtitle */}
                <p className="text-sm sm:text-base text-white/80 font-normal leading-relaxed">
                  Your gateway to Euphoria 2026. Experience 3 electrifying days of
                  celebrity Pro Nights, cultural showcases, and non-stop celebration.
                </p>

                {/* Micro highlight pills */}
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-2 pt-1 text-xs text-white/65">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="size-3.5 text-euphoria-aqua" />
                    <span>3-Day Full Entry</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Music className="size-3.5 text-euphoria-gold" />
                    <span>All Star Pro Nights</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="size-3.5 text-euphoria-purple" />
                    <span>Open to Everyone</span>
                  </span>
                </div>
              </div>

              {/* Right Column: Price & Action */}
              <div className="flex flex-col items-center sm:items-start md:items-end justify-center gap-4 shrink-0 pt-2 md:pt-0">
                {price != null ? (
                  <div className="text-center md:text-right">
                    <span className="text-xs uppercase tracking-widest text-white/50 block">
                      Starting At
                    </span>
                    <span className="text-3xl sm:text-4xl font-black text-euphoria-gold tracking-tight">
                      ₹{price.toLocaleString("en-IN")}
                    </span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-euphoria-gold uppercase bg-euphoria-gold/10 px-3 py-1 rounded-full border border-euphoria-gold/25">
                    <ShieldCheck className="size-3.5" />
                    <span>Official All-Access Pass</span>
                  </div>
                )}

                <button
                  onClick={handleGoToPasses}
                  className="w-full sm:w-auto min-w-[200px] px-7 py-3.5 sm:py-4 rounded-xl bg-gradient-to-r from-amber-400 via-amber-300 to-amber-400 text-neutral-950 text-xs sm:text-sm font-extrabold tracking-wider uppercase border border-amber-300/40 hover:brightness-105 active:scale-[0.98] transition-all duration-300 flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 group cursor-pointer"
                >
                  <Ticket className="size-4 text-neutral-950 shrink-0" />
                  <span>GET PASS</span>
                  <ArrowRight className="size-4 text-neutral-950 shrink-0 group-hover:translate-x-1 transition-transform" />
                </button>

                <button
                  onClick={handleGoToPasses}
                  className="text-[11px] sm:text-xs text-white/50 hover:text-euphoria-aqua transition-colors underline underline-offset-4 cursor-pointer"
                >
                  View pass details & perks →
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

import { useState, useEffect, useCallback } from "react";
import { useNavigate, useLocation } from "react-router";
import { motion, AnimatePresence } from "framer-motion";
import { Menu, X, Ticket } from "lucide-react";

interface NavLinkItem {
  label: string;
  href: string;
  isRoute?: boolean;
}

const navLinks: NavLinkItem[] = [
  { label: "Home", href: "#home" },
  { label: "Updates", href: "#updates" },
  { label: "About", href: "#about" },
  { label: "Events", href: "/events", isRoute: true },
  { label: "Pro Night", href: "/pro-night", isRoute: true },
  { label: "Passes", href: "/passes", isRoute: true },
  { label: "Sponsors", href: "#sponsors" },
  { label: "FAQ", href: "#faq" },
  { label: "Contact", href: "#contact" },
  { label: "My Tickets", href: "/my-registrations", isRoute: true },
];

export function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeSection, setActiveSection] = useState("#home");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Track active section only on homepage
  useEffect(() => {
    if (location.pathname !== "/") {
      return;
    }

    const sectionIds = navLinks
      .filter((l) => l.href.startsWith("#"))
      .map((l) => l.href.replace("#", ""));

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveSection(`#${entry.target.id}`);
          }
        });
      },
      { rootMargin: "-30% 0px -60% 0px" }
    );

    sectionIds.forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [location.pathname]);

  useEffect(() => {
    if (mobileOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [mobileOpen]);

  const isLinkActive = useCallback(
    (link: NavLinkItem) => {
      if (link.href === "/events") {
        return location.pathname === "/events";
      }
      if (link.href === "/pro-night") {
        return location.pathname === "/pro-night";
      }
      if (link.isRoute) {
        return location.pathname === link.href;
      }
      if (location.pathname === "/") {
        return activeSection === link.href;
      }
      return false;
    },
    [location.pathname, activeSection]
  );

  const handleNavClick = useCallback(
    (link: NavLinkItem) => {
      setMobileOpen(false);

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

      if (link.href === "/pro-night") {
        if (location.pathname === "/pro-night") {
          document.getElementById("pro-night")?.scrollIntoView({ behavior: "smooth" });
        } else {
          navigate("/pro-night");
          if (["/", "/events"].includes(location.pathname)) {
            document.getElementById("pro-night")?.scrollIntoView({ behavior: "smooth" });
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

      // Hash links like #about, #updates, #sponsors, #faq, #contact
      if (["/", "/events", "/pro-night"].includes(location.pathname)) {
        const el = document.querySelector(link.href);
        if (el) el.scrollIntoView({ behavior: "smooth" });
      } else {
        navigate("/" + link.href);
      }
    },
    [navigate, location.pathname]
  );

  const handleLogoClick = useCallback(() => {
    setMobileOpen(false);
    if (location.pathname === "/") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (["/events", "/pro-night"].includes(location.pathname)) {
      navigate("/");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      navigate("/");
      setTimeout(() => window.scrollTo({ top: 0, behavior: "instant" }), 50);
    }
  }, [navigate, location.pathname]);

  return (
    <>
      <motion.nav
        initial={{ y: -100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.7, ease: [0.22, 0.61, 0.36, 1] }}
        className={`fixed top-0 left-0 right-0 z-50 transition-all duration-500 ${
          scrolled
            ? "bg-euphoria-dark/80 backdrop-blur-2xl border-b border-white/[0.05] shadow-[0_4px_30px_rgba(0,0,0,0.3)] py-1"
            : "bg-transparent backdrop-blur-sm border-b border-white/[0.02] py-2"
        }`}
      >
        <div className="mx-auto max-w-[1536px] px-4 sm:px-6 lg:px-8">
          <div
            className={`flex items-center justify-between transition-all duration-500 ${
              scrolled ? "h-18 md:h-20 lg:h-22" : "h-20 md:h-24 lg:h-26"
            }`}
          >
            {/* Brand Group — Euphoria (Primary) & SAGE University (Secondary) */}
            <div className="flex items-center gap-2 min-[380px]:gap-3 sm:gap-4 lg:gap-5">
              {/* Primary: SAGE Euphoria */}
              <motion.button
                onClick={handleLogoClick}
                className="flex items-center cursor-pointer group"
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.98 }}
                aria-label="SAGE Euphoria Home"
              >
                <img
                  src="/assets/Sage_euphoria_logp.png"
                  alt="SAGE Euphoria logo"
                  className="h-10 min-[380px]:h-12 sm:h-15 md:h-18 lg:h-[90px] xl:h-[98px] w-auto object-contain transition-all duration-300 group-hover:opacity-100 opacity-95 filter drop-shadow-[0_0_20px_rgba(255,255,255,0.22)]"
                />
              </motion.button>

              {/* Elegant divider */}
              <div className="h-5 min-[380px]:h-6 sm:h-8 md:h-10 lg:h-11 w-px bg-white/20 shrink-0" aria-hidden="true" />

              {/* Secondary: SAGE University White Logo */}
              <motion.button
                onClick={handleLogoClick}
                className="flex items-center cursor-pointer group"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                aria-label="SAGE University"
              >
                <img
                  src="/assets/sage-university-logo.png"
                  alt="SAGE University logo"
                  className="h-5 min-[380px]:h-6 sm:h-7 md:h-9 lg:h-[42px] xl:h-[46px] w-auto object-contain transition-all duration-300 group-hover:opacity-100 opacity-90 filter drop-shadow-[0_0_12px_rgba(255,255,255,0.15)]"
                />
              </motion.button>
            </div>
            {/* Desktop Nav */}
            <div className="hidden lg:flex items-center gap-0.5 lg:gap-1">
              {navLinks.map((link) => {
                const isActive = isLinkActive(link);
                const isPasses = link.href === "/passes";
                return (
                  <button
                    key={link.href}
                    onClick={() => handleNavClick(link)}
                    className={`relative px-2 sm:px-2.5 lg:px-2.5 xl:px-3.5 py-2 text-xs lg:text-[13px] xl:text-[14.5px] font-semibold tracking-[0.1em] xl:tracking-[0.12em] uppercase transition-colors duration-300 group flex items-center gap-1.5 cursor-pointer ${
                      isPasses
                        ? isActive
                          ? "text-amber-300 font-bold"
                          : "text-amber-300/90 hover:text-amber-200"
                        : isActive
                        ? "text-euphoria-aqua font-bold"
                        : "text-white/80 hover:text-white"
                    }`}
                  >
                    {isPasses && <Ticket className="size-3.5 text-amber-300 shrink-0" />}
                    <span>{link.label}</span>
                    {/* Underline */}
                    <span
                      className={`absolute bottom-0 left-1/2 -translate-x-1/2 h-[2.5px] rounded-full transition-all duration-300 ${
                        isActive
                          ? isPasses
                            ? "w-3/4 bg-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.6)]"
                            : "w-3/4 bg-euphoria-aqua/90 shadow-[0_0_12px_rgba(62,238,213,0.6)]"
                          : isPasses
                          ? "w-0 bg-amber-300/70 group-hover:w-3/4 group-hover:shadow-[0_0_8px_rgba(245,158,11,0.4)]"
                          : "w-0 bg-euphoria-aqua/60 group-hover:w-3/4 group-hover:shadow-[0_0_8px_rgba(62,238,213,0.3)]"
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {/* Mobile Actions: Quick Get Pass CTA & Menu Toggle */}
            <div className="lg:hidden flex items-center gap-2 min-[380px]:gap-2.5">
              <button
                onClick={() => {
                  setMobileOpen(false);
                  navigate("/passes");
                  window.scrollTo({ top: 0, behavior: "instant" });
                }}
                className="min-h-[36px] px-3 py-1.5 rounded-full bg-gradient-to-r from-amber-400 via-amber-300 to-amber-400 text-neutral-950 text-[11px] font-black tracking-wider uppercase border border-amber-300/50 shadow-md shadow-amber-500/20 active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer"
                aria-label="Get Festival Pass"
              >
                <Ticket className="size-3.5 text-neutral-950 shrink-0" />
                <span>Get Pass</span>
              </button>

              <button
                onClick={() => setMobileOpen(!mobileOpen)}
                className="relative z-50 min-h-[44px] min-w-[44px] flex items-center justify-center p-2 text-white/80 hover:text-euphoria-aqua transition-colors cursor-pointer"
                aria-label="Toggle menu"
              >
                <AnimatePresence mode="wait">
                  {mobileOpen ? (
                    <motion.div
                      key="close"
                      initial={{ rotate: -90, opacity: 0 }}
                      animate={{ rotate: 0, opacity: 1 }}
                      exit={{ rotate: 90, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                    >
                      <X className="size-5" />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="menu"
                      initial={{ rotate: 90, opacity: 0 }}
                      animate={{ rotate: 0, opacity: 1 }}
                      exit={{ rotate: -90, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                    >
                      <Menu className="size-5" />
                    </motion.div>
                  )}
                </AnimatePresence>
              </button>
            </div>
          </div>
        </div>
      </motion.nav>

      {/* Mobile menu overlay */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, backdropFilter: "blur(0px)" }}
            animate={{ opacity: 1, backdropFilter: "blur(24px)" }}
            exit={{ opacity: 0, backdropFilter: "blur(0px)" }}
            transition={{ duration: 0.4, ease: "easeInOut" }}
            className="fixed inset-0 z-40 bg-euphoria-dark/95 lg:hidden overflow-y-auto"
          >
            <div className="flex flex-col items-center justify-center min-h-screen py-24 px-6 gap-5 sm:gap-7">
              {navLinks.map((link, i) => {
                const isActive = isLinkActive(link);
                const isPasses = link.href === "/passes";
                return (
                  <motion.button
                    key={link.href}
                    initial={{ opacity: 0, y: 30 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -20 }}
                    transition={{ delay: i * 0.07, duration: 0.4, ease: "easeOut" }}
                    onClick={() => handleNavClick(link)}
                    className={`min-h-[44px] flex flex-col items-center justify-center text-xl sm:text-2xl font-light tracking-[0.2em] uppercase transition-colors duration-300 py-1.5 cursor-pointer ${
                      isPasses
                        ? "text-amber-300 font-bold"
                        : isActive
                        ? "text-euphoria-aqua font-semibold"
                        : "text-white/85 hover:text-white"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      {isPasses && <Ticket className="size-5 text-amber-300 shrink-0" />}
                      <span>{link.label}</span>
                    </span>
                    {isActive && (
                      <motion.div
                        layoutId="mobile-active"
                        className={`h-0.5 w-full mt-1.5 rounded-full ${
                          isPasses ? "bg-amber-300/80" : "bg-euphoria-aqua/60"
                        }`}
                      />
                    )}
                  </motion.button>
                );
              })}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.5 }}
                className="mt-6 text-[10px] sm:text-xs tracking-[0.3em] uppercase text-euphoria-gold/70"
              >
                SAGE Euphoria 2026
              </motion.div>
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.6 }}
                className="text-[9px] sm:text-[10px] tracking-[0.2em] uppercase text-white/40"
              >
                SAGE University
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

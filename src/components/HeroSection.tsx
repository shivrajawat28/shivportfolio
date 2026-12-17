import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowUpRight } from 'lucide-react';
import { FadeIn } from './FadeIn';
import { Magnet } from './Magnet';
import { ContactButton } from './ContactButton';
import { HeroPortrait3D } from './HeroPortrait3D';
import { DEFAULT_PROFILE } from '../constants/portfolioDefaults';
import type { AboutContentDTO } from '../types/portfolio';

interface HeroSectionProps {
  about: AboutContentDTO | null;
  onNavigateSection: (id: string) => void;
  onOpenResume: () => void;
}

const NAV_LINKS = [
  { label: 'About', targetId: 'about' },
  { label: 'Expertise', targetId: 'expertise' },
  { label: 'Projects', targetId: 'projects' },
  { label: 'Journey', targetId: 'journey' },
  { label: 'Contact', targetId: 'contact' },
];

type MobileMenuItem =
  | { label: string; type: 'section'; targetId: string }
  | { label: string; type: 'resume' };

const MOBILE_MENU_ITEMS: MobileMenuItem[] = [
  { label: 'About', type: 'section', targetId: 'about' },
  { label: 'Expertise', type: 'section', targetId: 'expertise' },
  { label: 'Projects', type: 'section', targetId: 'projects' },
  { label: 'Journey', type: 'section', targetId: 'journey' },
  { label: 'Resume', type: 'resume' },
  { label: 'Contact', type: 'section', targetId: 'contact' },
];

function HamburgerIcon({ open, reducedMotion }: { open: boolean; reducedMotion: boolean }) {
  const transition = reducedMotion
    ? { duration: 0 }
    : { duration: 0.25, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <span className="relative w-5 h-3.5 flex flex-col justify-between" aria-hidden="true">
      <motion.span
        animate={open ? { y: 6, rotate: 45 } : { y: 0, rotate: 0 }}
        transition={transition}
        className="block w-full h-[2px] rounded-full bg-current origin-center"
      />
      <motion.span
        animate={open ? { opacity: 0, scaleX: 0 } : { opacity: 1, scaleX: 1 }}
        transition={transition}
        className="block w-full h-[2px] rounded-full bg-current origin-center"
      />
      <motion.span
        animate={open ? { y: -6, rotate: -45 } : { y: 0, rotate: 0 }}
        transition={transition}
        className="block w-full h-[2px] rounded-full bg-current origin-center"
      />
    </span>
  );
}

export function HeroSection({
  about,
  onNavigateSection,
  onOpenResume,
}: HeroSectionProps) {
  const displayName = about?.name || DEFAULT_PROFILE.name;
  const firstWord = displayName.split(' ')[0] || DEFAULT_PROFILE.shortName;
  const heroTagline = about?.heroTagline || DEFAULT_PROFILE.heroTagline;
  const portraitUrl = about?.portraitUrl || DEFAULT_PROFILE.portraitUrl;

  const prefersReducedMotion = Boolean(useReducedMotion());
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const menuToggleRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const shouldRestoreFocusRef = useRef(false);

  const restoreScrollLock = useCallback(() => {
    document.body.style.overflow = '';
    document.documentElement.style.overflow = '';
  }, []);

  const closeMenu = useCallback(
    (restoreFocus = false) => {
      shouldRestoreFocusRef.current = restoreFocus;
      restoreScrollLock();
      setMobileMenuOpen(false);
    },
    [restoreScrollLock]
  );

  // Lock background scroll while mobile menu is open and manage focus & Escape / resize listeners
  useEffect(() => {
    if (!mobileMenuOpen) {
      if (shouldRestoreFocusRef.current) {
        shouldRestoreFocusRef.current = false;
        requestAnimationFrame(() => {
          menuToggleRef.current?.focus();
        });
      }
      return;
    }

    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    requestAnimationFrame(() => {
      closeButtonRef.current?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu(true);
      }
    };

    const onResize = () => {
      if (window.innerWidth >= 768) {
        closeMenu(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);

    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [mobileMenuOpen, closeMenu]);

  const handleMobileItemClick = (item: MobileMenuItem) => {
    closeMenu(false);
    if (item.type === 'resume') {
      requestAnimationFrame(() => {
        onOpenResume();
      });
      return;
    }
    const targetId = item.targetId;
    requestAnimationFrame(() => {
      onNavigateSection(targetId);
    });
  };

  return (
    <section
      className="h-screen min-h-[620px] flex flex-col justify-between relative bg-[#0C0C0C]"
      style={{ overflowX: 'clip' }}
    >
      <FadeIn as="header" delay={0} y={-20} className="relative z-20">
        {/* Mobile & Small Tablet Navigation (< 768px) */}
        <div className="flex md:hidden items-center justify-between gap-4 px-5 sm:px-6 pt-6">
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="text-[#D7E2EA] font-medium uppercase tracking-wider text-sm sm:text-base whitespace-nowrap hover:opacity-70 transition-opacity duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D7E2EA]"
          >
            {displayName}
          </a>

          <button
            ref={menuToggleRef}
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation-overlay"
            className="w-11 h-11 rounded-full border border-[#D7E2EA]/25 bg-[#0C0C0C]/85 text-[#D7E2EA] flex items-center justify-center shrink-0 hover:border-[#D7E2EA]/60 hover:bg-[#D7E2EA]/10 transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D7E2EA]"
          >
            <HamburgerIcon open={mobileMenuOpen} reducedMotion={prefersReducedMotion} />
          </button>
        </div>

        {/* Desktop & Large Tablet Navigation (>= 768px) — Preserved identically */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center justify-between gap-4 px-6 md:px-10 pt-6 md:pt-8"
        >
          {NAV_LINKS.slice(0, 4).map((item) => (
            <a
              key={item.targetId}
              href={`#${item.targetId}`}
              onClick={(e) => {
                e.preventDefault();
                onNavigateSection(item.targetId);
              }}
              className="text-[#D7E2EA] font-medium uppercase tracking-wider text-sm md:text-lg lg:text-[1.4rem] whitespace-nowrap shrink-0 hover:opacity-70 transition-opacity duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D7E2EA]"
            >
              {item.label}
            </a>
          ))}

          <button
            type="button"
            onClick={onOpenResume}
            className="text-[#D7E2EA] font-medium uppercase tracking-wider text-sm md:text-lg lg:text-[1.4rem] whitespace-nowrap shrink-0 hover:opacity-70 transition-opacity duration-200 cursor-pointer bg-transparent border-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D7E2EA]"
          >
            Resume
          </button>

          <a
            href="#contact"
            onClick={(e) => {
              e.preventDefault();
              onNavigateSection('contact');
            }}
            className="text-[#D7E2EA] font-medium uppercase tracking-wider text-sm md:text-lg lg:text-[1.4rem] whitespace-nowrap shrink-0 hover:opacity-70 transition-opacity duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D7E2EA]"
          >
            Contact
          </a>
        </nav>
      </FadeIn>

      {/* Full-Screen Mobile Navigation Overlay */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            id="mobile-navigation-overlay"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation menu"
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.05 : 0.25, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => closeMenu(true)}
            className="fixed inset-0 z-50 md:hidden bg-[#0C0C0C]/95 backdrop-blur-md flex flex-col justify-between overflow-y-auto px-5 sm:px-6 pt-6 pb-8"
          >
            <div
              className="flex items-center justify-between gap-4"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="text-[#D7E2EA] font-medium uppercase tracking-wider text-sm sm:text-base whitespace-nowrap">
                {displayName}
              </span>

              <button
                ref={closeButtonRef}
                type="button"
                onClick={() => closeMenu(true)}
                aria-label="Close navigation menu"
                className="w-11 h-11 rounded-full border border-[#D7E2EA]/35 bg-[#141414] text-[#D7E2EA] flex items-center justify-center shrink-0 hover:border-[#D7E2EA]/70 hover:bg-[#D7E2EA]/10 transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D7E2EA]"
              >
                <HamburgerIcon open={true} reducedMotion={prefersReducedMotion} />
              </button>
            </div>

            <nav
              aria-label="Mobile primary navigation"
              onClick={(e) => e.stopPropagation()}
              className="my-auto py-8 flex flex-col"
            >
              {MOBILE_MENU_ITEMS.map((item, idx) => (
                <motion.div
                  key={item.label}
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10 }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0 }
                      : {
                          duration: 0.3,
                          delay: 0.04 + idx * 0.045,
                          ease: [0.22, 1, 0.36, 1],
                        }
                  }
                  className="border-b border-[#D7E2EA]/12 first:border-t"
                >
                  {item.type === 'resume' ? (
                    <motion.button
                      type="button"
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                      onClick={() => handleMobileItemClick(item)}
                      className="w-full py-4 sm:py-5 flex items-center justify-between gap-4 text-left text-[#D7E2EA] hover:text-white group cursor-pointer bg-transparent border-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D7E2EA]"
                    >
                      <span className="flex items-baseline gap-4">
                        <span className="text-xs font-medium tracking-widest text-[#D7E2EA]/40 tabular-nums">
                          0{idx + 1}
                        </span>
                        <span className="text-2xl sm:text-3xl font-bold uppercase tracking-wide transition-transform duration-200 group-hover:translate-x-1.5">
                          {item.label}
                        </span>
                      </span>
                      <ArrowUpRight
                        className="w-5 h-5 text-[#D7E2EA]/45 group-hover:text-[#D7E2EA] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 shrink-0"
                        aria-hidden="true"
                      />
                    </motion.button>
                  ) : (
                    <motion.a
                      href={`#${item.targetId}`}
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                      onClick={(e) => {
                        e.preventDefault();
                        handleMobileItemClick(item);
                      }}
                      className="w-full py-4 sm:py-5 flex items-center justify-between gap-4 text-[#D7E2EA] hover:text-white group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D7E2EA]"
                    >
                      <span className="flex items-baseline gap-4">
                        <span className="text-xs font-medium tracking-widest text-[#D7E2EA]/40 tabular-nums">
                          0{idx + 1}
                        </span>
                        <span className="text-2xl sm:text-3xl font-bold uppercase tracking-wide transition-transform duration-200 group-hover:translate-x-1.5">
                          {item.label}
                        </span>
                      </span>
                      <ArrowUpRight
                        className="w-5 h-5 text-[#D7E2EA]/45 group-hover:text-[#D7E2EA] transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 shrink-0"
                        aria-hidden="true"
                      />
                    </motion.a>
                  )}
                </motion.div>
              ))}
            </nav>

            <div
              className="flex items-center justify-between gap-4 pt-4 text-xs uppercase tracking-widest text-[#D7E2EA]/45"
              onClick={(e) => e.stopPropagation()}
            >
              <span>AI Engineer</span>
              <span>Navigation</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="overflow-hidden px-2 sm:px-4 md:px-6 relative z-0">
        <FadeIn delay={0.15} y={40}>
          <h1 className="hero-heading font-black uppercase tracking-tight leading-none whitespace-nowrap w-full text-center text-[14vw] sm:text-[15vw] md:text-[16vw] lg:text-[17.5vw] mt-6 sm:mt-4 md:-mt-5 select-none">
            Hi, i&apos;m {firstWord}
          </h1>
        </FadeIn>
      </div>

      <div className="absolute left-1/2 -translate-x-1/2 z-10 w-[280px] sm:w-[360px] md:w-[440px] lg:w-[520px] top-1/2 -translate-y-1/2 sm:top-auto sm:translate-y-0 sm:bottom-0 pointer-events-none sm:pointer-events-auto">
        <FadeIn delay={0.6} y={30}>
          <Magnet
            padding={150}
            strength={3}
            activeTransition="transform 0.3s ease-out"
            inactiveTransition="transform 0.6s ease-in-out"
          >
            <HeroPortrait3D
              src={portraitUrl}
              alt={`${displayName} — Applied AI Engineer & AI/ML Developer`}
            />
          </Magnet>
        </FadeIn>
      </div>

      <div className="flex justify-between items-end gap-3 sm:gap-4 px-4 sm:px-6 md:px-10 pb-7 sm:pb-8 md:pb-10 relative z-20 mt-auto">
        <FadeIn
          delay={0.35}
          y={20}
          className="min-w-0 flex-1 max-w-[180px] sm:max-w-[240px] md:max-w-[290px]"
        >
          <p
            className="text-[#D7E2EA] font-light uppercase tracking-wide leading-snug"
            style={{ fontSize: 'clamp(0.75rem, 1.4vw, 1.5rem)' }}
          >
            {heroTagline}
          </p>
        </FadeIn>

        <FadeIn delay={0.5} y={20} className="shrink-0">
          <ContactButton onClick={() => onNavigateSection('contact')} />
        </FadeIn>
      </div>
    </section>
  );
}

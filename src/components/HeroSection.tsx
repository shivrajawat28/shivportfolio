import { FadeIn } from './FadeIn';
import { Magnet } from './Magnet';
import { ContactButton } from './ContactButton';
import { HeroPortrait3D } from './HeroPortrait3D';
import { PERSONAL_INFO } from '../data/personal';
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

export function HeroSection({
  about,
  onNavigateSection,
  onOpenResume,
}: HeroSectionProps) {
  const displayName = about?.name || PERSONAL_INFO.name;
  const firstWord = displayName.split(' ')[0] || PERSONAL_INFO.shortName;
  const heroTagline = about?.heroTagline || PERSONAL_INFO.heroTagline;
  const portraitUrl = about?.portraitUrl || PERSONAL_INFO.portraitUrl;

  return (
    <section
      className="h-screen min-h-[620px] flex flex-col justify-between relative bg-[#0C0C0C]"
      style={{ overflowX: 'clip' }}
    >
      <FadeIn as="header" delay={0} y={-20} className="relative z-20">
        <nav
          aria-label="Primary navigation"
          className="flex items-center justify-between gap-3 sm:gap-4 px-5 sm:px-6 md:px-10 pt-6 md:pt-8"
        >
          {NAV_LINKS.slice(0, 4).map((item) => (
            <a
              key={item.targetId}
              href={`#${item.targetId}`}
              onClick={(e) => {
                e.preventDefault();
                onNavigateSection(item.targetId);
              }}
              className="text-[#D7E2EA] font-medium uppercase tracking-wider text-[11px] sm:text-sm md:text-lg lg:text-[1.4rem] whitespace-nowrap shrink-0 hover:opacity-70 transition-opacity duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D7E2EA]"
            >
              {item.label}
            </a>
          ))}

          <button
            type="button"
            onClick={onOpenResume}
            className="text-[#D7E2EA] font-medium uppercase tracking-wider text-[11px] sm:text-sm md:text-lg lg:text-[1.4rem] whitespace-nowrap shrink-0 hover:opacity-70 transition-opacity duration-200 cursor-pointer bg-transparent border-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D7E2EA]"
          >
            Resume
          </button>

          <a
            href="#contact"
            onClick={(e) => {
              e.preventDefault();
              onNavigateSection('contact');
            }}
            className="text-[#D7E2EA] font-medium uppercase tracking-wider text-[11px] sm:text-sm md:text-lg lg:text-[1.4rem] whitespace-nowrap shrink-0 hover:opacity-70 transition-opacity duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D7E2EA]"
          >
            Contact
          </a>
        </nav>
      </FadeIn>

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
              alt={`${displayName} — AI Engineer`}
            />
          </Magnet>
        </FadeIn>
      </div>

      <div className="flex justify-between items-end px-6 md:px-10 pb-7 sm:pb-8 md:pb-10 relative z-20 mt-auto">
        <FadeIn delay={0.35} y={20}>
          <p
            className="text-[#D7E2EA] font-light uppercase tracking-wide leading-snug max-w-[180px] sm:max-w-[240px] md:max-w-[290px]"
            style={{ fontSize: 'clamp(0.75rem, 1.4vw, 1.5rem)' }}
          >
            {heroTagline}
          </p>
        </FadeIn>

        <FadeIn delay={0.5} y={20}>
          <ContactButton onClick={() => onNavigateSection('contact')} />
        </FadeIn>
      </div>
    </section>
  );
}

import { FadeIn } from './FadeIn';
import { AnimatedText } from './AnimatedText';
import { ContactButton } from './ContactButton';
import { DEFAULT_PROFILE } from '../constants/portfolioDefaults';
import type { AboutContentDTO } from '../types/portfolio';

interface AboutSectionProps {
  about: AboutContentDTO | null;
  onNavigateContact: () => void;
}

export function AboutSection({ about, onNavigateContact }: AboutSectionProps) {
  const heading = about?.aboutHeading || DEFAULT_PROFILE.aboutHeading;
  const rawShortBio = about?.shortBio || DEFAULT_PROFILE.aboutPrimary;
  const normalizedShortBio = rawShortBio.replace(/\s*\n+\s*/g, ' ').trim();
  const philosophy = about?.personalPhilosophy || DEFAULT_PROFILE.aboutPunchline;
  const secondary =
    about?.secondaryDescription || DEFAULT_PROFILE.aboutSecondary;

  return (
    <section
      id="about"
      className="min-h-screen relative flex flex-col items-center justify-center px-5 sm:px-8 md:px-10 py-20 overflow-hidden bg-[#0C0C0C]"
    >
      {/* Decorative AI geometric corner accents preserving original corner positions */}
      <div
        aria-hidden="true"
        className="absolute top-[4%] left-[1%] sm:left-[2%] md:left-[4%] w-[120px] sm:w-[160px] md:w-[210px] pointer-events-none select-none z-0 opacity-30"
      >
        <FadeIn delay={0.1} x={-80} y={0} duration={0.9}>
          <svg viewBox="0 0 200 200" fill="none" className="w-full h-auto text-[#D7E2EA]">
            <circle cx="100" cy="100" r="70" stroke="currentColor" strokeWidth="1.2" />
            <circle cx="100" cy="100" r="42" stroke="currentColor" strokeWidth="1" strokeDasharray="4 6" />
            <circle cx="58" cy="70" r="5" fill="currentColor" />
            <circle cx="148" cy="120" r="5" fill="currentColor" />
            <line x1="58" y1="70" x2="148" y2="120" stroke="currentColor" strokeWidth="1" />
          </svg>
        </FadeIn>
      </div>

      <div
        aria-hidden="true"
        className="absolute bottom-[8%] left-[3%] sm:left-[6%] md:left-[10%] w-[100px] sm:w-[140px] md:w-[180px] pointer-events-none select-none z-0 opacity-25"
      >
        <FadeIn delay={0.25} x={-80} y={0} duration={0.9}>
          <svg viewBox="0 0 180 180" fill="none" className="w-full h-auto text-[#D7E2EA]">
            <polygon points="90,16 164,58 164,122 90,164 16,122 16,58" stroke="currentColor" strokeWidth="1.2" />
            <polygon points="90,46 136,72 136,108 90,134 44,108 44,72" stroke="currentColor" strokeWidth="1" />
            <line x1="90" y1="16" x2="90" y2="164" stroke="currentColor" strokeWidth="0.9" strokeDasharray="3 4" />
          </svg>
        </FadeIn>
      </div>

      <div
        aria-hidden="true"
        className="absolute top-[4%] right-[1%] sm:right-[2%] md:right-[4%] w-[120px] sm:w-[160px] md:w-[210px] pointer-events-none select-none z-0 opacity-30"
      >
        <FadeIn delay={0.15} x={80} y={0} duration={0.9}>
          <svg viewBox="0 0 200 200" fill="none" className="w-full h-auto text-[#D7E2EA]">
            <rect x="35" y="35" width="130" height="130" rx="24" stroke="currentColor" strokeWidth="1.2" />
            <rect x="65" y="65" width="70" height="70" rx="14" stroke="currentColor" strokeWidth="1" />
            <circle cx="100" cy="100" r="8" fill="currentColor" />
            <line x1="35" y1="100" x2="65" y2="100" stroke="currentColor" strokeWidth="1" />
            <line x1="135" y1="100" x2="165" y2="100" stroke="currentColor" strokeWidth="1" />
          </svg>
        </FadeIn>
      </div>

      <div
        aria-hidden="true"
        className="absolute bottom-[8%] right-[3%] sm:right-[6%] md:right-[10%] w-[130px] sm:w-[170px] md:w-[220px] pointer-events-none select-none z-0 opacity-25"
      >
        <FadeIn delay={0.3} x={80} y={0} duration={0.9}>
          <svg viewBox="0 0 220 220" fill="none" className="w-full h-auto text-[#D7E2EA]">
            <circle cx="56" cy="110" r="10" stroke="currentColor" strokeWidth="1.2" />
            <circle cx="110" cy="54" r="10" stroke="currentColor" strokeWidth="1.2" />
            <circle cx="110" cy="166" r="10" stroke="currentColor" strokeWidth="1.2" />
            <circle cx="164" cy="110" r="10" fill="currentColor" fillOpacity="0.4" stroke="currentColor" strokeWidth="1.2" />
            <line x1="66" y1="104" x2="102" y2="62" stroke="currentColor" strokeWidth="1" />
            <line x1="66" y1="116" x2="102" y2="158" stroke="currentColor" strokeWidth="1" />
            <line x1="118" y1="62" x2="156" y2="102" stroke="currentColor" strokeWidth="1" />
            <line x1="118" y1="158" x2="156" y2="118" stroke="currentColor" strokeWidth="1" />
          </svg>
        </FadeIn>
      </div>

      <div className="relative z-10 flex flex-col items-center gap-14 sm:gap-16 md:gap-20">
        <div className="flex flex-col items-center gap-10 sm:gap-14 md:gap-16">
          <FadeIn delay={0} y={40}>
            <h2
              className="hero-heading font-black uppercase leading-none tracking-tight text-center"
              style={{ fontSize: 'clamp(3rem, 12vw, 160px)' }}
            >
              {heading}
            </h2>
          </FadeIn>

          <div className="flex flex-col items-center gap-6 max-w-[560px]">
            <AnimatedText
              key={normalizedShortBio}
              text={normalizedShortBio}
              className="text-[#D7E2EA] font-medium text-center leading-relaxed"
              style={{ fontSize: 'clamp(1rem, 2vw, 1.35rem)' }}
            />
            {secondary && (
              <FadeIn delay={0.1} y={16}>
                <p className="text-[#D7E2EA]/65 text-center font-light tracking-wide text-sm sm:text-base">
                  {secondary}
                </p>
              </FadeIn>
            )}
            {philosophy && (
              <FadeIn delay={0.15} y={16}>
                <p className="text-[#D7E2EA]/45 text-center font-light italic tracking-wide text-xs sm:text-sm max-w-[460px]">
                  {philosophy}
                </p>
              </FadeIn>
            )}
          </div>
        </div>

        <FadeIn delay={0.15} y={24}>
          <ContactButton onClick={onNavigateContact} />
        </FadeIn>
      </div>
    </section>
  );
}

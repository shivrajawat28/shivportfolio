import { useMemo } from 'react';
import { FadeIn } from './FadeIn';
import { buildPortfolioFaqItems } from '../constants/projectSeo';
import type {
  AboutContentDTO,
  PublicProjectDTO,
  PublicRoadmapChapterDTO,
} from '../types/portfolio';

interface FaqSectionProps {
  about: AboutContentDTO | null;
  projects: PublicProjectDTO[];
  roadmap: PublicRoadmapChapterDTO[];
}

export function FaqSection({ about, projects, roadmap }: FaqSectionProps) {
  const faqItems = useMemo(
    () => buildPortfolioFaqItems({ about, projects, roadmap }),
    [about, projects, roadmap]
  );

  return (
    <section
      id="faq"
      aria-labelledby="faq-heading"
      className="bg-[#0C0C0C] text-[#D7E2EA] px-5 sm:px-8 md:px-10 pt-10 sm:pt-14 pb-20 sm:pb-24 relative z-30"
    >
      <div className="max-w-5xl mx-auto">
        <FadeIn delay={0} y={32}>
          <div className="mb-10 sm:mb-12">
            <p className="text-xs sm:text-sm uppercase tracking-widest text-[#D7E2EA]/55 font-light mb-2">
              Quick Answers · Applied AI Profile
            </p>
            <h2
              id="faq-heading"
              className="hero-heading font-black uppercase leading-none tracking-tight"
              style={{ fontSize: 'clamp(2.25rem, 6.5vw, 84px)' }}
            >
              FAQ
            </h2>
          </div>
        </FadeIn>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
          {faqItems.map((item, idx) => (
            <FadeIn
              key={item.question}
              delay={idx * 0.06}
              y={20}
              className={
                idx === faqItems.length - 1 && faqItems.length % 2 === 1
                  ? 'md:col-span-2'
                  : ''
              }
            >
              <article className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#111111] p-6 sm:p-7 h-full flex flex-col gap-2.5">
                <h3 className="text-base sm:text-lg font-medium uppercase tracking-wide text-[#D7E2EA]">
                  {item.question}
                </h3>
                <p className="text-sm font-light text-[#D7E2EA]/75 leading-relaxed">
                  {item.answer}
                </p>
              </article>
            </FadeIn>
          ))}
        </div>
      </div>
    </section>
  );
}

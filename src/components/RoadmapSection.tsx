import { FadeIn } from './FadeIn';
import type { PublicRoadmapChapterDTO } from '../types/portfolio';

interface RoadmapSectionProps {
  chapters: PublicRoadmapChapterDTO[];
}

export function RoadmapSection({ chapters }: RoadmapSectionProps) {
  return (
    <section
      id="journey"
      className="bg-white text-[#0C0C0C] rounded-t-[40px] sm:rounded-t-[50px] md:rounded-t-[60px] -mt-10 sm:-mt-12 md:-mt-14 relative z-20 px-5 sm:px-8 md:px-10 py-20 sm:py-24 md:py-32 pb-28 sm:pb-36 md:pb-44"
    >
      <FadeIn delay={0} y={40}>
        <div className="max-w-5xl mx-auto text-center mb-16 sm:mb-20 md:mb-28">
          <h2
            className="text-[#0C0C0C] font-black uppercase leading-none tracking-tight mb-4"
            style={{ fontSize: 'clamp(3rem, 11vw, 150px)' }}
          >
            THE ROAD AHEAD
          </h2>
          <p className="text-[#0C0C0C]/65 font-light text-sm sm:text-base md:text-lg max-w-2xl mx-auto">
            An evolving AI engineering journey — tracking foundations already
            practiced, systems currently being built, and upcoming goals.
          </p>
        </div>
      </FadeIn>

      <div className="max-w-5xl mx-auto">
        {chapters.map((chapter, idx) => (
          <FadeIn key={chapter.id} delay={idx * 0.12} y={30}>
            <div
              className="grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-10 py-10 sm:py-12 md:py-14 items-start"
              style={{
                borderBottom:
                  idx < chapters.length - 1
                    ? '1px solid rgba(12, 12, 12, 0.15)'
                    : 'none',
              }}
            >
              <div className="md:col-span-5 flex items-start gap-5 sm:gap-7">
                <span
                  className="font-black leading-none text-[#0C0C0C] tabular-nums shrink-0"
                  style={{ fontSize: 'clamp(3rem, 8vw, 110px)' }}
                >
                  {chapter.chapterNumber || String(idx + 1).padStart(2, '0')}
                </span>

                <div className="flex flex-col pt-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-widest text-[#0C0C0C]/55 font-medium mb-1">
                    <span>
                      CHAPTER {chapter.chapterNumber || String(idx + 1).padStart(2, '0')}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{chapter.status}</span>
                    {chapter.timeframe && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{chapter.timeframe}</span>
                      </>
                    )}
                  </div>

                  <h3
                    className="font-medium uppercase text-[#0C0C0C] leading-tight mb-2"
                    style={{ fontSize: 'clamp(1.25rem, 2.3vw, 2.1rem)' }}
                  >
                    {chapter.title}
                  </h3>

                  <p className="text-sm sm:text-base font-light text-[#0C0C0C]/65 leading-relaxed">
                    {chapter.shortDescription}
                  </p>
                </div>
              </div>

              <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 pt-1 md:pl-6">
                {chapter.milestones.map((milestone, mIdx) => (
                  <FadeIn
                    key={milestone.id}
                    delay={idx * 0.08 + mIdx * 0.04}
                    y={14}
                  >
                    <div className="flex items-baseline gap-3 py-2 border-b border-[#0C0C0C]/10">
                      <span className="text-xs font-medium tabular-nums text-[#0C0C0C]/40">
                        {String(mIdx + 1).padStart(2, '0')}
                      </span>
                      <div className="flex flex-col">
                        <span className="text-sm sm:text-base font-normal text-[#0C0C0C]/90">
                          {milestone.title}
                        </span>
                        {milestone.description && (
                          <span className="text-xs font-light text-[#0C0C0C]/55">
                            {milestone.description}
                          </span>
                        )}
                      </div>
                    </div>
                  </FadeIn>
                ))}
              </div>
            </div>
          </FadeIn>
        ))}
      </div>
    </section>
  );
}

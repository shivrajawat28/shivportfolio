import { useEffect, useRef, useState } from 'react';
import { MARQUEE_ROW_1, MARQUEE_ROW_2 } from '../data/personal';
import { ResilientImage } from './ResilientImage';

const ROW_1_ITEMS = [
  ...MARQUEE_ROW_1,
  ...MARQUEE_ROW_1,
  ...MARQUEE_ROW_1,
  ...MARQUEE_ROW_1,
];
const ROW_2_ITEMS = [
  ...MARQUEE_ROW_2,
  ...MARQUEE_ROW_2,
  ...MARQUEE_ROW_2,
  ...MARQUEE_ROW_2,
];

export function MarqueeSection() {
  const sectionRef = useRef<HTMLElement>(null);
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    let frameId: number | null = null;

    const calculateOffset = () => {
      frameId = null;
      if (!sectionRef.current) return;
      const rect = sectionRef.current.getBoundingClientRect();
      const sectionTop = rect.top + window.scrollY;
      const nextOffset =
        (window.scrollY - sectionTop + window.innerHeight) * 0.3;
      setOffset(nextOffset);
    };

    const handleScroll = () => {
      if (frameId === null) {
        frameId = window.requestAnimationFrame(calculateOffset);
      }
    };

    calculateOffset();
    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll, { passive: true });

    return () => {
      if (frameId !== null) {
        window.cancelAnimationFrame(frameId);
      }
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
    };
  }, []);

  return (
    <section
      ref={sectionRef}
      aria-label="AI and engineering exploration visuals"
      className="bg-[#0C0C0C] pt-24 sm:pt-32 md:pt-40 pb-10 overflow-hidden"
    >
      <div className="flex flex-col gap-3">
        <div className="-translate-x-1/3">
          <div
            className="flex gap-3 w-max"
            style={{
              transform: `translateX(${offset - 200}px)`,
              willChange: 'transform',
            }}
          >
            {ROW_1_ITEMS.map((item, idx) => (
              <div
                key={`row1-${idx}`}
                className="relative w-[420px] h-[270px] shrink-0 rounded-2xl overflow-hidden bg-[#141414]"
              >
                <ResilientImage
                  src={item.src}
                  alt={item.alt}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-black/80 via-black/30 to-transparent pointer-events-none">
                  <span className="text-xs uppercase tracking-widest text-[#D7E2EA]/85 font-medium">
                    {item.label}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div>
          <div
            className="flex gap-3 w-max"
            style={{
              transform: `translateX(${-(offset - 200)}px)`,
              willChange: 'transform',
            }}
          >
            {ROW_2_ITEMS.map((item, idx) => (
              <div
                key={`row2-${idx}`}
                className="relative w-[420px] h-[270px] shrink-0 rounded-2xl overflow-hidden bg-[#141414]"
              >
                <ResilientImage
                  src={item.src}
                  alt={item.alt}
                  loading="lazy"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-black/80 via-black/30 to-transparent pointer-events-none">
                  <span className="text-xs uppercase tracking-widest text-[#D7E2EA]/85 font-medium">
                    {item.label}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

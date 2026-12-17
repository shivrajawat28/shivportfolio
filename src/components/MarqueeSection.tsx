import { useEffect, useRef, useState } from 'react';
import { ResilientImage } from './ResilientImage';

interface MarqueeItem {
  src: string;
  alt: string;
  label: string;
}

const MARQUEE_ROW_1: MarqueeItem[] = [
  {
    src: '/src/assets/images/marquee_generative_ai_1794841851506.jpg',
    alt: 'Generative AI systems visualization',
    label: 'Generative AI',
  },
  {
    src: '/src/assets/images/marquee_ai_agents_1794841850132.jpg',
    alt: 'Agentic AI workflows visualization',
    label: 'AI Agents',
  },
  {
    src: '/src/assets/images/marquee_predictive_modeling_1794841851190.jpg',
    alt: 'Predictive modeling and ML systems visualization',
    label: 'Predictive Modeling',
  },
  {
    src: '/src/assets/images/marquee_software_engineering_1794841852341.jpg',
    alt: 'Full-stack AI software engineering visualization',
    label: 'Software Engineering',
  },
];

const MARQUEE_ROW_2: MarqueeItem[] = [
  {
    src: '/src/assets/images/ai_neural_topology_1794840809771.jpg',
    alt: 'Neural topology architecture visual',
    label: 'Neural Topology',
  },
  {
    src: '/src/assets/images/ai_llm_prism_1794840810639.jpg',
    alt: 'Large language model reasoning prism visual',
    label: 'LLM Systems',
  },
  {
    src: '/src/assets/images/ai_agentic_graph_1794840810396.jpg',
    alt: 'Multi-agent orchestration graph visual',
    label: 'Agentic Graphs',
  },
  {
    src: '/src/assets/images/ai_compute_matrix_1794840813357.jpg',
    alt: 'AI compute matrix visual',
    label: 'Compute Matrix',
  },
  {
    src: '/src/assets/images/ai_data_waveforms_1794840809322.jpg',
    alt: 'Data signals and waveforms visual',
    label: 'Data Signals',
  },
];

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

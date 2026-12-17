import { FadeIn } from './FadeIn';

interface ExpertiseItem {
  number: string;
  name: string;
  description: string;
}

const EXPERTISE_ITEMS: ExpertiseItem[] = [
  {
    number: '01',
    name: 'Generative AI & LLM Systems',
    description:
      'Designing production LLM applications, RAG pipelines, structured reasoning workflows, and context-aware assistants.',
  },
  {
    number: '02',
    name: 'Agentic AI & Automation',
    description:
      'Building autonomous multi-step AI agents with tool use, memory, evaluation loops, and reliable orchestration.',
  },
  {
    number: '03',
    name: 'Machine Learning & Predictive Modeling',
    description:
      'Developing end-to-end ML models from feature engineering and experimentation to inference APIs and monitoring.',
  },
  {
    number: '04',
    name: 'Full-Stack AI Products',
    description:
      'Shipping responsive web interfaces, scalable backend APIs, and persistent data pipelines that turn AI ideas into real products.',
  },
];

export function ServicesSection() {
  return (
    <section
      id="expertise"
      className="bg-white text-[#0C0C0C] rounded-t-[40px] sm:rounded-t-[50px] md:rounded-t-[60px] px-5 sm:px-8 md:px-10 py-20 sm:py-24 md:py-32 pb-28 sm:pb-36 md:pb-44"
    >
      <FadeIn delay={0} y={40}>
        <h2
          className="text-[#0C0C0C] font-black uppercase leading-none tracking-tight text-center mb-16 sm:mb-20 md:mb-28"
          style={{ fontSize: 'clamp(3rem, 12vw, 160px)' }}
        >
          WHAT I BUILD
        </h2>
      </FadeIn>

      <div className="max-w-5xl mx-auto">
        {EXPERTISE_ITEMS.map((item, i) => (
          <FadeIn key={item.number} delay={i * 0.1} y={30}>
            <div
              className="flex flex-col sm:flex-row items-start sm:items-center gap-4 sm:gap-10 md:gap-16 py-8 sm:py-10 md:py-12"
              style={{
                borderBottom:
                  i < EXPERTISE_ITEMS.length - 1
                    ? '1px solid rgba(12, 12, 12, 0.15)'
                    : 'none',
              }}
            >
              <span
                className="font-black leading-none text-[#0C0C0C] tabular-nums shrink-0"
                style={{ fontSize: 'clamp(3rem, 10vw, 140px)' }}
              >
                {item.number}
              </span>

              <div className="flex flex-col">
                <h3
                  className="font-medium uppercase text-[#0C0C0C] mb-2 sm:mb-3"
                  style={{ fontSize: 'clamp(1rem, 2.2vw, 2.1rem)' }}
                >
                  {item.name}
                </h3>
                <p
                  className="font-light leading-relaxed max-w-2xl text-[#0C0C0C]"
                  style={{
                    fontSize: 'clamp(0.85rem, 1.6vw, 1.25rem)',
                    opacity: 0.6,
                  }}
                >
                  {item.description}
                </p>
              </div>
            </div>
          </FadeIn>
        ))}
      </div>
    </section>
  );
}

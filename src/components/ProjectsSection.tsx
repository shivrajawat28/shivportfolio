import { useMemo, useRef, useState } from 'react';
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
  type MotionValue,
} from 'motion/react';
import { FadeIn } from './FadeIn';
import { LiveProjectButton } from './LiveProjectButton';
import { ResilientImage } from './ResilientImage';
import type { PublicProjectDTO } from '../types/portfolio';

export const PUBLIC_PROJECT_CATEGORIES = [
  'ALL',
  'GENERATIVE AI',
  'AGENTIC AI',
  'MACHINE LEARNING',
  'FULL-STACK DEVELOPMENT',
] as const;

type FilterTab = (typeof PUBLIC_PROJECT_CATEGORIES)[number];

interface ProjectCardProps {
  project: PublicProjectDTO;
  index: number;
  totalCards: number;
  progress: MotionValue<number>;
  onSelectProject: (project: PublicProjectDTO, initialImageIndex?: number) => void;
  onNavigatePath?: (path: string) => void;
}

function ProjectCard({
  project,
  index,
  totalCards,
  progress,
  onSelectProject,
  onNavigatePath,
}: ProjectCardProps) {
  const prefersReducedMotion = useReducedMotion();
  const targetScale = 1 - (totalCards - 1 - index) * 0.03;
  const startRange = totalCards > 1 ? index / totalCards : 0;
  const animatedScale = useTransform(progress, [startRange, 1], [1, targetScale]);

  const cardNumber = String(index + 1).padStart(2, '0');
  const shot1 = project.screenshots[0] || {
    imageUrl: project.coverImageUrl,
    caption: `${project.title} Visual 1`,
  };
  const shot2 = project.screenshots[1] || {
    imageUrl: project.coverImageUrl,
    caption: `${project.title} Visual 2`,
  };

  return (
    <div className="h-[88vh] flex items-start justify-center sticky top-16 sm:top-20 md:top-24">
      <motion.article
        style={{
          scale: prefersReducedMotion ? 1 : animatedScale,
          top: `${index * 18}px`,
          transformOrigin: 'top center',
        }}
        className="relative w-full max-w-6xl rounded-[40px] sm:rounded-[50px] md:rounded-[60px] border-2 border-[#D7E2EA] bg-[#0C0C0C] p-4 sm:p-6 md:p-8"
      >
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 mb-4 sm:mb-6">
          <div className="flex items-start gap-4 sm:gap-6 md:gap-8 min-w-0">
            <span
              className="font-black leading-none text-[#D7E2EA] tabular-nums shrink-0"
              style={{ fontSize: 'clamp(2.4rem, 6vw, 88px)' }}
            >
              {cardNumber}
            </span>

            <div className="flex flex-col gap-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] sm:text-xs uppercase tracking-widest text-[#D7E2EA]/60 font-light">
                <span>{project.categoryLabel || project.category}</span>
                {project.statusLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{project.statusLabel}</span>
                  </>
                )}
              </div>

              <h3
                className="font-medium uppercase text-[#D7E2EA] leading-tight"
                style={{ fontSize: 'clamp(1.1rem, 2.2vw, 2rem)' }}
              >
                <a
                  href={`/projects/${encodeURIComponent(project.slug)}`}
                  onClick={(e) => {
                    if (
                      !onNavigatePath ||
                      e.metaKey ||
                      e.ctrlKey ||
                      e.shiftKey ||
                      e.altKey ||
                      e.button !== 0
                    ) {
                      return;
                    }
                    e.preventDefault();
                    onNavigatePath(`/projects/${encodeURIComponent(project.slug)}`);
                  }}
                  className="hover:opacity-80 transition-opacity"
                >
                  {project.title}
                </a>
              </h3>

              {project.fullName && (
                <p className="text-xs sm:text-sm text-[#D7E2EA]/80 font-normal leading-snug max-w-2xl">
                  {project.fullName}
                </p>
              )}

              <p className="text-xs sm:text-sm font-light text-[#D7E2EA]/65 leading-relaxed max-w-2xl">
                {project.shortDescription}
              </p>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] sm:text-xs text-[#D7E2EA]/55 font-light tracking-wide pt-0.5">
                {project.technologies.map((tech, idx) => (
                  <span key={tech} className="inline-flex items-center gap-2">
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <span>{tech}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {project.liveUrl && (
              <LiveProjectButton href={project.liveUrl} label="Live Project" />
            )}
            {project.githubUrl && (
              <LiveProjectButton href={project.githubUrl} label="GitHub" />
            )}
            <a
              href={`/projects/${encodeURIComponent(project.slug)}`}
              onClick={(e) => {
                if (
                  !onNavigatePath ||
                  e.metaKey ||
                  e.ctrlKey ||
                  e.shiftKey ||
                  e.altKey ||
                  e.button !== 0
                ) {
                  return;
                }
                e.preventDefault();
                onNavigatePath(`/projects/${encodeURIComponent(project.slug)}`);
              }}
              className="rounded-full border border-[#D7E2EA]/35 text-[#D7E2EA] font-medium uppercase tracking-widest px-5 py-2.5 text-xs hover:border-[#D7E2EA] hover:bg-[#D7E2EA]/10 transition-colors whitespace-nowrap"
            >
              Case Study
            </a>
            <LiveProjectButton
              onClick={() => onSelectProject(project, 0)}
              label="View Details"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-10 gap-3 sm:gap-4 md:gap-6 items-stretch">
          <div className="md:col-span-4 flex flex-col gap-3 sm:gap-4 md:gap-6">
            <button
              type="button"
              onClick={() => onSelectProject(project, 0)}
              aria-label={`Inspect ${project.title} visual 1`}
              className="relative w-full rounded-[32px] sm:rounded-[40px] md:rounded-[48px] overflow-hidden cursor-pointer group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D7E2EA]"
              style={{ height: 'clamp(96px, 11.5vw, 175px)' }}
            >
              <ResilientImage
                src={shot1.imageUrl}
                alt={shot1.caption}
                loading="lazy"
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
              <div className="absolute inset-x-0 bottom-0 px-4 py-2.5 bg-gradient-to-t from-black/80 via-black/35 to-transparent text-left">
                <span className="text-[10px] sm:text-xs uppercase tracking-wider text-[#D7E2EA]/80 font-light">
                  {shot1.caption}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelectProject(project, 1)}
              aria-label={`Inspect ${project.title} visual 2`}
              className="relative w-full rounded-[32px] sm:rounded-[40px] md:rounded-[48px] overflow-hidden cursor-pointer group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D7E2EA]"
              style={{ height: 'clamp(120px, 15vw, 230px)' }}
            >
              <ResilientImage
                src={shot2.imageUrl}
                alt={shot2.caption}
                loading="lazy"
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
              <div className="absolute inset-x-0 bottom-0 px-4 py-2.5 bg-gradient-to-t from-black/80 via-black/35 to-transparent text-left">
                <span className="text-[10px] sm:text-xs uppercase tracking-wider text-[#D7E2EA]/80 font-light">
                  {shot2.caption}
                </span>
              </div>
            </button>
          </div>

          <div className="md:col-span-6">
            <button
              type="button"
              onClick={() => onSelectProject(project, 2)}
              aria-label={`Inspect ${project.title} cover visual`}
              className="relative w-full h-[180px] md:h-full rounded-[32px] sm:rounded-[40px] md:rounded-[48px] overflow-hidden cursor-pointer group block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D7E2EA]"
            >
              <ResilientImage
                src={project.coverImageUrl}
                alt={project.title}
                loading="lazy"
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
              <div className="absolute inset-x-0 bottom-0 px-5 py-3.5 bg-gradient-to-t from-black/80 via-black/35 to-transparent text-left">
                <span className="text-[11px] sm:text-xs uppercase tracking-wider text-[#D7E2EA]/85 font-light">
                  {project.title}
                </span>
              </div>
            </button>
          </div>
        </div>
      </motion.article>
    </div>
  );
}

function matchesFilter(project: PublicProjectDTO, filter: FilterTab): boolean {
  if (filter === 'ALL') return true;
  const hay = `${project.category} ${project.categoryLabel}`.toUpperCase();
  return hay.includes(filter);
}

interface ProjectCardStackProps {
  projects: PublicProjectDTO[];
  activeCategory: FilterTab;
  onSelectProject: (
    project: PublicProjectDTO,
    initialImageIndex?: number
  ) => void;
  onNavigatePath?: (path: string) => void;
}

function ProjectCardStack({
  projects,
  activeCategory,
  onSelectProject,
  onNavigatePath,
}: ProjectCardStackProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start start', 'end end'],
  });

  return (
    <div ref={containerRef} className="relative">
      {projects.map((project, index) => (
        <ProjectCard
          key={`${activeCategory}-${project.id}`}
          project={project}
          index={index}
          totalCards={projects.length}
          progress={scrollYProgress}
          onSelectProject={onSelectProject}
          onNavigatePath={onNavigatePath}
        />
      ))}
    </div>
  );
}

interface ProjectsSectionProps {
  projects: PublicProjectDTO[];
  onSelectProject: (
    project: PublicProjectDTO,
    initialImageIndex?: number
  ) => void;
  onNavigatePath?: (path: string) => void;
}

export function ProjectsSection({
  projects,
  onSelectProject,
  onNavigatePath,
}: ProjectsSectionProps) {
  const [activeCategory, setActiveCategory] = useState<FilterTab>('ALL');

  const filteredProjects = useMemo(
    () => projects.filter((proj) => matchesFilter(proj, activeCategory)),
    [projects, activeCategory]
  );

  return (
    <section
      id="projects"
      className="bg-[#0C0C0C] rounded-t-[40px] sm:rounded-t-[50px] md:rounded-t-[60px] -mt-10 sm:-mt-12 md:-mt-14 relative z-10 px-5 sm:px-8 md:px-10 pt-20 sm:pt-24 md:pt-32 pb-32 sm:pb-40"
    >
      <FadeIn delay={0} y={40}>
        <h2
          className="hero-heading font-black uppercase leading-none tracking-tight text-center mb-8 sm:mb-12"
          style={{ fontSize: 'clamp(3rem, 11vw, 150px)' }}
        >
          Selected Projects
        </h2>
      </FadeIn>

      <FadeIn delay={0.1} y={20}>
        <div
          role="tablist"
          aria-label="Filter projects by domain"
          className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 max-w-4xl mx-auto mb-12 sm:mb-16"
        >
          {PUBLIC_PROJECT_CATEGORIES.map((category) => {
            const isActive = activeCategory === category;
            return (
              <button
                key={category}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => setActiveCategory(category)}
                className={`rounded-full px-4 sm:px-5 py-2 text-xs sm:text-sm uppercase tracking-wider font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-200 border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D7E2EA] ${
                  isActive
                    ? 'bg-[#D7E2EA] text-[#0C0C0C] border-[#D7E2EA]'
                    : 'bg-transparent text-[#D7E2EA]/75 border-[#D7E2EA]/25 hover:border-[#D7E2EA]/60 hover:text-[#D7E2EA]'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>
      </FadeIn>

      {filteredProjects.length === 0 ? (
        <div className="max-w-3xl mx-auto rounded-[36px] border border-[#D7E2EA]/20 bg-[#121212] p-12 text-center">
          <p className="text-lg font-medium uppercase tracking-wide text-[#D7E2EA] mb-2">
            No Published Projects In This Category
          </p>
          <p className="text-sm font-light text-[#D7E2EA]/60">
            Select another filter tab or publish a project from the admin
            dashboard.
          </p>
        </div>
      ) : (
        <ProjectCardStack
          key={activeCategory}
          projects={filteredProjects}
          activeCategory={activeCategory}
          onSelectProject={onSelectProject}
          onNavigatePath={onNavigatePath}
        />
      )}

      <div className="mt-10 text-center">
        <a
          href="/projects"
          onClick={(e) => {
            if (
              !onNavigatePath ||
              e.metaKey ||
              e.ctrlKey ||
              e.shiftKey ||
              e.altKey ||
              e.button !== 0
            ) {
              return;
            }
            e.preventDefault();
            onNavigatePath('/projects');
          }}
          className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-[#D7E2EA]/70 hover:text-[#D7E2EA] transition-colors border-b border-[#D7E2EA]/25 pb-1"
        >
          Browse Dedicated AI &amp; ML Case Studies
        </a>
      </div>
    </section>
  );
}

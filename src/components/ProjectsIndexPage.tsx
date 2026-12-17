import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import type { AboutContentDTO, PublicProjectDTO } from '../types/portfolio';
import { PUBLIC_PROJECT_CATEGORIES } from './ProjectsSection';
import { ResilientImage } from './ResilientImage';
import { DEFAULT_PROFILE } from '../constants/portfolioDefaults';

interface ProjectsIndexPageProps {
  about: AboutContentDTO | null;
  projects: PublicProjectDTO[];
  onNavigatePath: (path: string) => void;
}

export function ProjectsIndexPage({
  about,
  projects,
  onNavigatePath,
}: ProjectsIndexPageProps) {
  const [activeCategory, setActiveCategory] =
    useState<(typeof PUBLIC_PROJECT_CATEGORIES)[number]>('ALL');
  const authorName = about?.name || DEFAULT_PROFILE.name;

  const filtered = useMemo(() => {
    if (activeCategory === 'ALL') return projects;
    return projects.filter((proj) =>
      `${proj.category} ${proj.categoryLabel}`
        .toUpperCase()
        .includes(activeCategory)
    );
  }, [projects, activeCategory]);

  const handleLinkClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    path: string
  ) => {
    if (
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      e.button !== 0
    ) {
      return;
    }
    e.preventDefault();
    onNavigatePath(path);
  };

  return (
    <div className="min-h-screen bg-[#0C0C0C] text-[#D7E2EA]">
      <header className="px-5 sm:px-8 md:px-10 py-6 border-b border-[#D7E2EA]/12 flex items-center justify-between gap-4">
        <a
          href="/"
          onClick={(e) => handleLinkClick(e, '/')}
          className="text-[#D7E2EA] font-medium uppercase tracking-wider text-sm sm:text-base hover:opacity-75 transition-opacity"
        >
          {authorName}
        </a>

        <a
          href="/"
          onClick={(e) => handleLinkClick(e, '/')}
          className="text-xs sm:text-sm uppercase tracking-wider text-[#D7E2EA]/80 hover:text-white transition-colors inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Back to Portfolio</span>
        </a>
      </header>

      <main className="max-w-6xl mx-auto px-5 sm:px-8 md:px-10 py-14 sm:py-20">
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-2 text-xs uppercase tracking-widest text-[#D7E2EA]/50 mb-6"
        >
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="hover:text-[#D7E2EA] transition-colors"
          >
            Home
          </a>
          <span aria-hidden="true">/</span>
          <span className="text-[#D7E2EA]/85">Projects</span>
        </nav>

        <h1
          className="hero-heading font-black uppercase leading-none tracking-tight mb-4"
          style={{ fontSize: 'clamp(2.5rem, 8vw, 96px)' }}
        >
          AI &amp; ML Projects
        </h1>
        <p className="text-sm sm:text-base font-light text-[#D7E2EA]/70 max-w-2xl mb-10">
          Case studies and engineering builds by {authorName} across Applied AI,
          Machine Learning, Generative AI, Agentic AI workflows, and Full-Stack
          products.
        </p>

        <div
          role="tablist"
          aria-label="Filter projects by category"
          className="flex flex-wrap gap-2.5 mb-12"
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
                className={`rounded-full px-4 py-2 text-xs uppercase tracking-wider font-medium border cursor-pointer transition-colors ${
                  isActive
                    ? 'bg-[#D7E2EA] text-[#0C0C0C] border-[#D7E2EA]'
                    : 'bg-transparent text-[#D7E2EA]/75 border-[#D7E2EA]/25 hover:border-[#D7E2EA]/60'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filtered.map((project) => {
            const href = `/projects/${encodeURIComponent(project.slug)}`;
            return (
              <article
                key={project.id}
                className="rounded-[32px] border border-[#D7E2EA]/20 bg-[#111111] overflow-hidden flex flex-col justify-between hover:border-[#D7E2EA]/50 transition-colors"
              >
                <div>
                  <a
                    href={href}
                    onClick={(e) => handleLinkClick(e, href)}
                    className="block aspect-[16/9] bg-[#161616] overflow-hidden"
                  >
                    <ResilientImage
                      src={project.coverImageUrl}
                      alt={`${project.title} — ${project.categoryLabel || project.category}`}
                      loading="lazy"
                      className="w-full h-full object-cover hover:scale-105 transition-transform duration-500"
                    />
                  </a>

                  <div className="p-6 sm:p-7">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-widest text-[#D7E2EA]/55 mb-2">
                      <span>{project.categoryLabel || project.category}</span>
                      {project.statusLabel && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{project.statusLabel}</span>
                        </>
                      )}
                    </div>

                    <h2 className="text-xl sm:text-2xl font-medium uppercase tracking-wide text-[#D7E2EA] mb-2">
                      <a
                        href={href}
                        onClick={(e) => handleLinkClick(e, href)}
                        className="hover:opacity-80 transition-opacity"
                      >
                        {project.title}
                      </a>
                    </h2>

                    <p className="text-sm font-light text-[#D7E2EA]/70 leading-relaxed mb-4">
                      {project.fullDescription || project.shortDescription}
                    </p>

                    <div className="flex flex-wrap gap-1.5">
                      {project.technologies.map((tech) => (
                        <span
                          key={tech}
                          className="rounded-full border border-[#D7E2EA]/20 px-3 py-1 text-[11px] uppercase tracking-wider text-[#D7E2EA]/75"
                        >
                          {tech}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="px-6 sm:px-7 pb-6 pt-2 flex items-center justify-between border-t border-[#D7E2EA]/10">
                  <a
                    href={href}
                    onClick={(e) => handleLinkClick(e, href)}
                    className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest text-[#D7E2EA] hover:opacity-80 transition-opacity"
                  >
                    <span>Read Case Study</span>
                    <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                  </a>
                  {project.projectDate && (
                    <span className="text-xs text-[#D7E2EA]/45 tabular-nums">
                      {project.projectDate}
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </main>
    </div>
  );
}

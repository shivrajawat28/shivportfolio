import { ArrowLeft, ArrowUpRight, Layers } from 'lucide-react';
import { getProjectSeoProfile } from '../constants/projectSeo';
import type {
  AboutContentDTO,
  PublicGitHubRepoDTO,
  PublicProjectDTO,
} from '../types/portfolio';
import { ResilientImage } from './ResilientImage';
import { DEFAULT_PROFILE } from '../constants/portfolioDefaults';

interface ProjectDetailPageProps {
  project: PublicProjectDTO;
  allProjects: PublicProjectDTO[];
  curatedRepos: PublicGitHubRepoDTO[];
  about: AboutContentDTO | null;
  onNavigatePath: (path: string) => void;
  onInquire: (projectTitle: string) => void;
}

export function ProjectDetailPage({
  project,
  allProjects,
  curatedRepos,
  about,
  onNavigatePath,
  onInquire,
}: ProjectDetailPageProps) {
  const enrichment = getProjectSeoProfile(project, curatedRepos);
  const githubUrl = project.githubUrl || enrichment.verifiedGithubFallbackUrl;
  const authorName = about?.name || DEFAULT_PROFILE.name;
  const relatedProjects = allProjects
    .filter((p) => p.slug !== project.slug)
    .slice(0, 3);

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

        <nav
          aria-label="Case study navigation"
          className="flex items-center gap-5 text-xs sm:text-sm uppercase tracking-wider text-[#D7E2EA]/80"
        >
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="hover:text-white transition-colors inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Portfolio</span>
          </a>
          <a
            href="/projects"
            onClick={(e) => handleLinkClick(e, '/projects')}
            className="hover:text-white transition-colors"
          >
            All Projects
          </a>
        </nav>
      </header>

      <main className="max-w-5xl mx-auto px-5 sm:px-8 md:px-10 py-12 sm:py-16">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-widest text-[#D7E2EA]/50 mb-8"
        >
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="hover:text-[#D7E2EA] transition-colors"
          >
            Home
          </a>
          <span aria-hidden="true">/</span>
          <a
            href="/projects"
            onClick={(e) => handleLinkClick(e, '/projects')}
            className="hover:text-[#D7E2EA] transition-colors"
          >
            Projects
          </a>
          <span aria-hidden="true">/</span>
          <span className="text-[#D7E2EA]/85">{project.title}</span>
        </nav>

        <article>
          <div className="flex flex-wrap items-center gap-2.5 text-xs uppercase tracking-widest text-[#D7E2EA]/60 mb-3">
            <span>{project.categoryLabel || project.category}</span>
            {project.statusLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span>{project.statusLabel}</span>
              </>
            )}
            {project.projectDate && (
              <>
                <span aria-hidden="true">·</span>
                <span>{project.projectDate}</span>
              </>
            )}
          </div>

          <h1
            className="hero-heading font-black uppercase leading-[0.95] tracking-tight mb-4"
            style={{ fontSize: 'clamp(2.4rem, 7vw, 84px)' }}
          >
            {project.title}
          </h1>

          {project.fullName && (
            <p className="text-base sm:text-xl font-normal text-[#D7E2EA]/85 mb-4 max-w-3xl">
              {project.fullName}
            </p>
          )}

          <p className="text-base sm:text-lg font-light text-[#D7E2EA]/75 leading-relaxed max-w-3xl mb-8">
            {project.fullDescription || project.shortDescription}
          </p>

          <div className="flex flex-wrap items-center gap-3 mb-10">
            {project.liveUrl && (
              <a
                href={project.liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full border-2 border-[#D7E2EA] px-6 py-2.5 text-xs sm:text-sm uppercase tracking-widest font-medium text-[#D7E2EA] hover:bg-[#D7E2EA]/10 transition-colors inline-flex items-center gap-2"
              >
                <span>Live Demo</span>
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </a>
            )}
            {githubUrl && (
              <a
                href={githubUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full border-2 border-[#D7E2EA] px-6 py-2.5 text-xs sm:text-sm uppercase tracking-widest font-medium text-[#D7E2EA] hover:bg-[#D7E2EA]/10 transition-colors inline-flex items-center gap-2"
              >
                <span>GitHub Repository</span>
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </a>
            )}
            <button
              type="button"
              onClick={() => onInquire(project.title)}
              className="rounded-full text-white px-7 py-3 text-xs sm:text-sm uppercase tracking-widest font-medium cursor-pointer transition-transform duration-200 hover:scale-[1.02] inline-flex items-center gap-2"
              style={{
                background:
                  'linear-gradient(123deg, #18011F 7%, #B600A8 37%, #7621B0 72%, #BE4C00 100%)',
                boxShadow:
                  '0px 4px 4px rgba(181, 1, 167, 0.25), 4px 4px 12px #7721B1 inset',
                outline: '2px solid #FFFFFF',
                outlineOffset: '-3px',
              }}
            >
              <span>Discuss This Project</span>
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="rounded-[32px] overflow-hidden border-2 border-[#D7E2EA]/25 bg-[#121212] aspect-[16/9] mb-12">
            <ResilientImage
              src={project.coverImageUrl}
              alt={`${project.title} — ${project.categoryLabel || project.category} architecture visual`}
              loading="eager"
              decoding="sync"
              fetchPriority="high"
              className="w-full h-full object-cover"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-10">
            <section className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#111111] p-6 sm:p-7">
              <h2 className="text-sm uppercase tracking-widest text-[#D7E2EA]/60 font-medium mb-3">
                Problem Being Solved
              </h2>
              <p className="text-sm sm:text-base font-light text-[#D7E2EA]/80 leading-relaxed">
                {enrichment.problemSolved}
              </p>
            </section>

            <section className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#111111] p-6 sm:p-7">
              <h2 className="text-sm uppercase tracking-widest text-[#D7E2EA]/60 font-medium mb-3">
                Implemented Solution
              </h2>
              <p className="text-sm sm:text-base font-light text-[#D7E2EA]/80 leading-relaxed">
                {enrichment.implementedSolution}
              </p>
            </section>
          </div>

          <section className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#111111] p-6 sm:p-7 mb-10">
            <h2 className="text-sm uppercase tracking-widest text-[#D7E2EA]/60 font-medium mb-3">
              Architecture &amp; Technology Stack
            </h2>
            <p className="text-sm sm:text-base font-light text-[#D7E2EA]/80 leading-relaxed mb-5">
              {enrichment.architectureOverview}
            </p>
            <div className="flex flex-wrap gap-2">
              {project.technologies.map((tech) => (
                <span
                  key={tech}
                  className="rounded-full border border-[#D7E2EA]/25 px-4 py-1.5 text-xs uppercase tracking-wider text-[#D7E2EA]"
                >
                  {tech}
                </span>
              ))}
            </div>
          </section>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 mb-12">
            <section className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#111111] p-6 sm:p-7">
              <h2 className="text-sm uppercase tracking-widest text-[#D7E2EA]/60 font-medium mb-4">
                Key Features
              </h2>
              <ul className="flex flex-col gap-3 text-sm font-light text-[#D7E2EA]/80">
                {enrichment.keyFeatures.map((feature) => (
                  <li key={feature} className="flex items-start gap-2.5">
                    <Layers
                      className="w-4 h-4 text-[#D7E2EA]/50 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#111111] p-6 sm:p-7">
              <h2 className="text-sm uppercase tracking-widest text-[#D7E2EA]/60 font-medium mb-4">
                Real-World Applications
              </h2>
              <ul className="flex flex-col gap-3 text-sm font-light text-[#D7E2EA]/80">
                {enrichment.realWorldApplications.map((appItem) => (
                  <li key={appItem} className="flex items-start gap-2.5">
                    <ArrowUpRight
                      className="w-4 h-4 text-[#D7E2EA]/50 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{appItem}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          {project.screenshots.length > 0 && (
            <section className="mb-14">
              <h2 className="text-sm uppercase tracking-widest text-[#D7E2EA]/60 font-medium mb-5">
                System Visuals
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {project.screenshots.map((shot) => (
                  <figure
                    key={shot.id}
                    className="rounded-[28px] overflow-hidden border border-[#D7E2EA]/20 bg-[#121212]"
                  >
                    <div className="aspect-[16/10]">
                      <ResilientImage
                        src={shot.imageUrl}
                        alt={`${project.title} — ${shot.caption}`}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <figcaption className="px-5 py-3 text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                      {shot.caption}
                    </figcaption>
                  </figure>
                ))}
              </div>
            </section>
          )}
        </article>

        {relatedProjects.length > 0 && (
          <section className="pt-10 border-t border-[#D7E2EA]/15">
            <div className="flex items-center justify-between gap-4 mb-6">
              <h2 className="text-lg sm:text-xl font-medium uppercase tracking-wide text-[#D7E2EA]">
                More Applied AI Projects
              </h2>
              <a
                href="/projects"
                onClick={(e) => handleLinkClick(e, '/projects')}
                className="text-xs uppercase tracking-widest text-[#D7E2EA]/70 hover:text-[#D7E2EA] transition-colors"
              >
                View All Projects →
              </a>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {relatedProjects.map((item) => {
                const href = `/projects/${encodeURIComponent(item.slug)}`;
                return (
                  <a
                    key={item.id}
                    href={href}
                    onClick={(e) => handleLinkClick(e, href)}
                    className="rounded-[24px] border border-[#D7E2EA]/20 bg-[#111111] p-5 hover:border-[#D7E2EA]/60 transition-colors flex flex-col justify-between gap-3"
                  >
                    <div>
                      <p className="text-[11px] uppercase tracking-widest text-[#D7E2EA]/50 mb-1.5">
                        {item.categoryLabel || item.category}
                      </p>
                      <h3 className="text-base font-medium uppercase tracking-wide text-[#D7E2EA] mb-2">
                        {item.title}
                      </h3>
                      <p className="text-xs font-light text-[#D7E2EA]/65 leading-relaxed line-clamp-3">
                        {item.shortDescription}
                      </p>
                    </div>
                    <span className="text-xs uppercase tracking-widest text-[#D7E2EA]/80 inline-flex items-center gap-1">
                      <span>Case Study</span>
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  </a>
                );
              })}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

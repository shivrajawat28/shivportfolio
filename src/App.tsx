/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { HeroSection } from './components/HeroSection';
import { MarqueeSection } from './components/MarqueeSection';
import { AboutSection } from './components/AboutSection';
import { ServicesSection } from './components/ServicesSection';
import { ProjectsSection } from './components/ProjectsSection';
import { RoadmapSection } from './components/RoadmapSection';
import { GitHubSection } from './components/GitHubSection';
import { FaqSection } from './components/FaqSection';
import { ContactSection } from './components/ContactSection';
import { DEFAULT_ABOUT } from './constants/portfolioDefaults';
import { applyClientSeoMetadata } from './lib/seoHead';
import {
  buildAdminNoIndexSeo,
  buildHomePageSeo,
  buildNotFoundSeo,
  buildProjectDetailSeo,
  buildProjectsIndexSeo,
  normalizeCanonicalOrigin,
} from './lib/seoSchema';
import type {
  AboutContentDTO,
  PublicGitHubRepoDTO,
  PublicPortfolioPayload,
  PublicProjectDTO,
  PublicRoadmapChapterDTO,
} from './types/portfolio';

const ContactModal = lazy(() =>
  import('./components/ContactModal').then((m) => ({ default: m.ContactModal }))
);
const ProjectModal = lazy(() =>
  import('./components/ProjectModal').then((m) => ({ default: m.ProjectModal }))
);
const ResumeModal = lazy(() =>
  import('./components/ResumeModal').then((m) => ({ default: m.ResumeModal }))
);
const AdminPortal = lazy(() =>
  import('./components/admin/AdminPortal').then((m) => ({
    default: m.AdminPortal,
  }))
);
const ProjectDetailPage = lazy(() =>
  import('./components/ProjectDetailPage').then((m) => ({
    default: m.ProjectDetailPage,
  }))
);
const ProjectsIndexPage = lazy(() =>
  import('./components/ProjectsIndexPage').then((m) => ({
    default: m.ProjectsIndexPage,
  }))
);
const NotFoundPage = lazy(() =>
  import('./components/NotFoundPage').then((m) => ({
    default: m.NotFoundPage,
  }))
);

interface InitialBootstrapPayload {
  about?: AboutContentDTO | null;
  projects?: PublicProjectDTO[];
  roadmap?: PublicRoadmapChapterDTO[];
  curatedRepos?: PublicGitHubRepoDTO[];
}

function readInitialPortfolioPayload(): InitialBootstrapPayload | null {
  if (typeof document === 'undefined') return null;
  const el = document.getElementById('__INITIAL_PORTFOLIO__');
  if (!el?.textContent) return null;
  try {
    return JSON.parse(el.textContent) as InitialBootstrapPayload;
  } catch {
    return null;
  }
}

function normalizeRoutePath(rawPathname: string): string {
  const clean = (rawPathname || '/').split('?')[0] || '/';
  return clean.length > 1 && clean.endsWith('/') ? clean.slice(0, -1) : clean;
}

function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

function getCanonicalOrigin(): string {
  if (typeof window !== 'undefined') {
    const winWithSeo = window as Window & {
      __SEO_CANONICAL_ORIGIN__?: string;
    };
    return normalizeCanonicalOrigin(winWithSeo.__SEO_CANONICAL_ORIGIN__);
  }
  return normalizeCanonicalOrigin();
}

export default function App() {
  const initialBootstrap = useMemo(() => readInitialPortfolioPayload(), []);

  const [pathname, setPathname] = useState(() =>
    normalizeRoutePath(window.location.pathname)
  );
  const [about, setAbout] = useState<AboutContentDTO | null>(
    () => initialBootstrap?.about || DEFAULT_ABOUT
  );
  const [projects, setProjects] = useState<PublicProjectDTO[]>(
    () => initialBootstrap?.projects || []
  );
  const [roadmap, setRoadmap] = useState<PublicRoadmapChapterDTO[]>(
    () => initialBootstrap?.roadmap || []
  );
  const [curatedRepos, setCuratedRepos] = useState<PublicGitHubRepoDTO[]>(
    () => initialBootstrap?.curatedRepos || []
  );
  const [portfolioLoaded, setPortfolioLoaded] = useState(() =>
    Boolean(initialBootstrap?.projects)
  );

  const [portfolioVersion, setPortfolioVersion] = useState(0);
  const [contactOpen, setContactOpen] = useState(false);
  const [contactSubject, setContactSubject] = useState('');
  const [resumeOpen, setResumeOpen] = useState(false);
  const [selectedProject, setSelectedProject] = useState<{
    project: PublicProjectDTO | null;
    imageIndex: number;
  }>({ project: null, imageIndex: 0 });

  const loadPortfolio = useCallback(async () => {
    setPortfolioVersion((v) => v + 1);
    try {
      const [portfolioRes, githubRes] = await Promise.all([
        fetch('/api/portfolio'),
        fetch('/api/github/repos').catch(() => null),
      ]);
      if (portfolioRes.ok) {
        const payload = (await portfolioRes.json()) as PublicPortfolioPayload;
        if (payload.about) setAbout(payload.about);
        if (Array.isArray(payload.projects)) setProjects(payload.projects);
        if (Array.isArray(payload.roadmap)) setRoadmap(payload.roadmap);
      }
      if (githubRes?.ok) {
        const ghPayload = (await githubRes.json()) as {
          repos?: PublicGitHubRepoDTO[];
        };
        if (Array.isArray(ghPayload.repos)) {
          setCuratedRepos(ghPayload.repos);
        }
      }
    } catch {
      // Retain bootstrapped or initial defaults if API is temporarily unreachable
    } finally {
      setPortfolioLoaded(true);
    }
  }, []);

  useEffect(() => {
    loadPortfolio();
  }, [loadPortfolio]);

  useEffect(() => {
    const onPopState = () => {
      setPathname(normalizeRoutePath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToPath = useCallback((nextPath: string) => {
    const [rawPath, hashPart] = nextPath.split('#');
    const normalized = normalizeRoutePath(rawPath || '/');
    if (window.location.pathname !== normalized) {
      window.history.pushState({}, '', nextPath);
      setPathname(normalized);
      if (hashPart) {
        requestAnimationFrame(() => {
          document.getElementById(hashPart)?.scrollIntoView({ behavior: 'smooth' });
        });
      } else {
        window.scrollTo({ top: 0 });
      }
    } else if (hashPart) {
      document.getElementById(hashPart)?.scrollIntoView({ behavior: 'smooth' });
    }
  }, []);

  const projectSlugMatch = pathname.startsWith('/projects/')
    ? decodeURIComponent(pathname.slice('/projects/'.length))
    : null;

  useEffect(() => {
    if (projectSlugMatch?.toLowerCase() === 'ai-quant-trading-agent') {
      const target = '/projects/fertobot-voice-agent';
      window.history.replaceState({}, '', target);
      setPathname(target);
    }
  }, [projectSlugMatch]);

  const activeDetailProject = useMemo(() => {
    if (!projectSlugMatch || projectSlugMatch.includes('/')) return null;
    const normalizedSlug =
      projectSlugMatch.toLowerCase() === 'ai-quant-trading-agent'
        ? 'fertobot-voice-agent'
        : projectSlugMatch;
    return (
      projects.find((p) => p.slug === normalizedSlug) ||
      projects.find((p) => p.id === normalizedSlug) ||
      null
    );
  }, [projects, projectSlugMatch]);

  // Synchronize document title, meta description, canonical URL, OpenGraph, and JSON-LD on SPA navigation
  useEffect(() => {
    const origin = getCanonicalOrigin();
    if (isAdminPath(pathname)) {
      applyClientSeoMetadata(buildAdminNoIndexSeo(origin, pathname));
      return;
    }
    if (pathname === '/') {
      applyClientSeoMetadata(
        buildHomePageSeo({ origin, about, projects, roadmap, curatedRepos })
      );
      return;
    }
    if (pathname === '/projects') {
      applyClientSeoMetadata(
        buildProjectsIndexSeo({ origin, about, projects, roadmap, curatedRepos })
      );
      return;
    }
    if (projectSlugMatch && activeDetailProject) {
      applyClientSeoMetadata(
        buildProjectDetailSeo({
          origin,
          about,
          project: activeDetailProject,
          projects,
          roadmap,
          curatedRepos,
        })
      );
      return;
    }
    if (portfolioLoaded) {
      applyClientSeoMetadata(buildNotFoundSeo(origin, pathname));
    }
  }, [
    pathname,
    about,
    projects,
    roadmap,
    curatedRepos,
    projectSlugMatch,
    activeDetailProject,
    portfolioLoaded,
  ]);

  const handleOpenContact = useCallback((subject = '') => {
    setContactSubject(subject);
    setContactOpen(true);
  }, []);

  if (isAdminPath(pathname)) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#0C0C0C] text-[#D7E2EA] flex items-center justify-center">
            <span className="text-xs uppercase tracking-[0.3em] text-[#D7E2EA]/60">
              Loading Admin Portal...
            </span>
          </div>
        }
      >
        <AdminPortal
          onBackToSite={() => {
            loadPortfolio();
            navigateToPath('/');
          }}
          onPortfolioChanged={loadPortfolio}
        />
      </Suspense>
    );
  }

  if (pathname === '/projects') {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#0C0C0C] text-[#D7E2EA] flex items-center justify-center">
            <span className="text-xs uppercase tracking-[0.3em] text-[#D7E2EA]/60">
              Loading Projects...
            </span>
          </div>
        }
      >
        <ProjectsIndexPage
          about={about}
          projects={projects}
          onNavigatePath={navigateToPath}
        />
        <ContactSection about={about} onNavigatePath={navigateToPath} />
      </Suspense>
    );
  }

  if (projectSlugMatch !== null) {
    if (activeDetailProject) {
      return (
        <Suspense
          fallback={
            <div className="min-h-screen bg-[#0C0C0C] text-[#D7E2EA] flex items-center justify-center">
              <span className="text-xs uppercase tracking-[0.3em] text-[#D7E2EA]/60">
                Loading Case Study...
              </span>
            </div>
          }
        >
          <ProjectDetailPage
            project={activeDetailProject}
            allProjects={projects}
            curatedRepos={curatedRepos}
            about={about}
            onNavigatePath={navigateToPath}
            onInquire={(projectName) => handleOpenContact(projectName)}
          />
          <ContactSection about={about} onNavigatePath={navigateToPath} />
          {contactOpen && (
            <ContactModal
              isOpen={contactOpen}
              onClose={() => setContactOpen(false)}
              defaultSubject={contactSubject}
              about={about}
            />
          )}
        </Suspense>
      );
    }

    if (!portfolioLoaded) {
      return (
        <div className="min-h-screen bg-[#0C0C0C] text-[#D7E2EA] flex items-center justify-center">
          <span className="text-xs uppercase tracking-[0.3em] text-[#D7E2EA]/60">
            Loading Case Study...
          </span>
        </div>
      );
    }

    return (
      <Suspense fallback={null}>
        <NotFoundPage onNavigatePath={navigateToPath} />
      </Suspense>
    );
  }

  if (pathname !== '/') {
    return (
      <Suspense fallback={null}>
        <NotFoundPage onNavigatePath={navigateToPath} />
      </Suspense>
    );
  }

  const handleNavigateSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleSelectProject = (
    project: PublicProjectDTO,
    initialImageIndex = 0
  ) => {
    setSelectedProject({ project, imageIndex: initialImageIndex });
  };

  return (
    <div
      className="min-h-screen bg-[#0C0C0C] text-[#D7E2EA]"
      style={{ overflowX: 'clip' }}
    >
      <main>
        <HeroSection
          about={about}
          onNavigateSection={handleNavigateSection}
          onOpenResume={() => setResumeOpen(true)}
        />
        <MarqueeSection />
        <AboutSection
          about={about}
          onNavigateContact={() => handleNavigateSection('contact')}
        />
        <ServicesSection />
        <ProjectsSection
          projects={projects}
          onSelectProject={handleSelectProject}
          onNavigatePath={navigateToPath}
        />
        <RoadmapSection chapters={roadmap} />
        <GitHubSection about={about} refreshKey={portfolioVersion} />
        <FaqSection about={about} projects={projects} roadmap={roadmap} />
      </main>

      <ContactSection about={about} onNavigatePath={navigateToPath} />

      <Suspense fallback={null}>
        {resumeOpen && (
          <ResumeModal isOpen={resumeOpen} onClose={() => setResumeOpen(false)} />
        )}

        {contactOpen && (
          <ContactModal
            isOpen={contactOpen}
            onClose={() => setContactOpen(false)}
            defaultSubject={contactSubject}
            about={about}
          />
        )}

        {selectedProject.project && (
          <ProjectModal
            project={selectedProject.project}
            initialImageIndex={selectedProject.imageIndex}
            onClose={() => setSelectedProject({ project: null, imageIndex: 0 })}
            onInquire={(projectName) => handleOpenContact(projectName)}
          />
        )}
      </Suspense>
    </div>
  );
}

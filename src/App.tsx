/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { HeroSection } from './components/HeroSection';
import { MarqueeSection } from './components/MarqueeSection';
import { AboutSection } from './components/AboutSection';
import { ServicesSection } from './components/ServicesSection';
import { ProjectsSection } from './components/ProjectsSection';
import { RoadmapSection } from './components/RoadmapSection';
import { GitHubSection } from './components/GitHubSection';
import { ContactSection } from './components/ContactSection';
import { ContactModal } from './components/ContactModal';
import { ProjectModal } from './components/ProjectModal';
import { ResumeModal } from './components/ResumeModal';
import { AdminPortal } from './components/admin/AdminPortal';
import { PERSONAL_INFO } from './data/personal';
import { PROJECTS as FALLBACK_PROJECTS } from './data/projects';
import { ROADMAP_CHAPTERS as FALLBACK_ROADMAP } from './data/roadmap';
import type {
  AboutContentDTO,
  PublicPortfolioPayload,
  PublicProjectDTO,
  PublicRoadmapChapterDTO,
} from './types/portfolio';

const DEFAULT_ABOUT: AboutContentDTO = {
  id: 'primary',
  name: PERSONAL_INFO.name,
  professionalTitle: PERSONAL_INFO.title,
  secondaryPositioning: PERSONAL_INFO.secondaryPositioning,
  education: PERSONAL_INFO.education,
  college: PERSONAL_INFO.college,
  location: PERSONAL_INFO.location,
  email: PERSONAL_INFO.email,
  githubUrl: PERSONAL_INFO.githubUrl,
  githubUsername: PERSONAL_INFO.githubUsername,
  linkedinUrl: PERSONAL_INFO.linkedinUrl,
  heroTagline: PERSONAL_INFO.heroTagline,
  aboutHeading: PERSONAL_INFO.aboutHeading,
  shortBio: PERSONAL_INFO.aboutPrimary,
  personalPhilosophy: PERSONAL_INFO.aboutPunchline,
  secondaryDescription: PERSONAL_INFO.aboutSecondary,
  portraitUrl: PERSONAL_INFO.portraitUrl,
  updatedAt: 0,
};

const DEFAULT_PROJECTS: PublicProjectDTO[] = FALLBACK_PROJECTS.map((p) => ({
  id: p.id,
  slug: p.id,
  title: p.name,
  fullName: p.fullName || null,
  shortDescription: p.description,
  fullDescription: p.description,
  category: p.filterCategories[0] || p.category,
  categoryLabel: p.category,
  technologies: p.technology,
  coverImageUrl: p.col2Visual.src,
  githubUrl: p.githubUrl || null,
  liveUrl: p.liveUrl || null,
  statusLabel: p.badgeNote || 'Project',
  featured: p.number === '01' || p.number === '02' || p.number === '03',
  projectDate: '2026',
  screenshots: p.col1Visuals.map((v, idx) => ({
    id: `${p.id}-s-${idx}`,
    imageUrl: v.src,
    caption: v.caption,
    displayOrder: idx,
  })),
}));

const DEFAULT_ROADMAP: PublicRoadmapChapterDTO[] = FALLBACK_ROADMAP.map(
  (ch, idx) => ({
    id: `fallback-ch-${idx}`,
    chapterNumber: ch.number,
    title: ch.title,
    shortDescription: ch.description,
    detailedDescription: ch.description,
    status: ch.stageLabel,
    timeframe: null,
    milestones: ch.topics.map((t, tIdx) => ({
      id: `fallback-m-${idx}-${tIdx}`,
      title: t,
      description: null,
      technologies: [t],
      status: ch.stageLabel,
      timeframe: null,
    })),
  })
);

function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

export default function App() {
  const [pathname, setPathname] = useState(() => window.location.pathname);
  const [about, setAbout] = useState<AboutContentDTO | null>(DEFAULT_ABOUT);
  const [projects, setProjects] = useState<PublicProjectDTO[]>(DEFAULT_PROJECTS);
  const [roadmap, setRoadmap] =
    useState<PublicRoadmapChapterDTO[]>(DEFAULT_ROADMAP);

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
      const res = await fetch('/api/portfolio');
      if (!res.ok) return;
      const payload = (await res.json()) as PublicPortfolioPayload;
      if (payload.about) setAbout(payload.about);
      if (Array.isArray(payload.projects)) setProjects(payload.projects);
      if (Array.isArray(payload.roadmap)) setRoadmap(payload.roadmap);
    } catch {
      // Retain initial defaults if API is temporarily unreachable
    }
  }, []);

  useEffect(() => {
    loadPortfolio();
  }, [loadPortfolio]);

  useEffect(() => {
    const onPopState = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToPath = (nextPath: string) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
      setPathname(nextPath);
      window.scrollTo({ top: 0 });
    }
  };

  if (isAdminPath(pathname)) {
    return (
      <AdminPortal
        onBackToSite={() => {
          loadPortfolio();
          navigateToPath('/');
        }}
        onPortfolioChanged={loadPortfolio}
      />
    );
  }

  const handleNavigateSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleOpenContact = (subject = '') => {
    setContactSubject(subject);
    setContactOpen(true);
  };

  const handleSelectProject = (
    project: PublicProjectDTO,
    initialImageIndex = 0
  ) => {
    setSelectedProject({ project, imageIndex: initialImageIndex });
  };

  return (
    <main
      className="min-h-screen bg-[#0C0C0C] text-[#D7E2EA]"
      style={{ overflowX: 'clip' }}
    >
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
      />
      <RoadmapSection chapters={roadmap} />
      <GitHubSection about={about} refreshKey={portfolioVersion} />
      <ContactSection about={about} />

      <ResumeModal isOpen={resumeOpen} onClose={() => setResumeOpen(false)} />

      <ContactModal
        isOpen={contactOpen}
        onClose={() => setContactOpen(false)}
        defaultSubject={contactSubject}
        about={about}
      />

      <ProjectModal
        project={selectedProject.project}
        initialImageIndex={selectedProject.imageIndex}
        onClose={() => setSelectedProject({ project: null, imageIndex: 0 })}
        onInquire={(projectName) => handleOpenContact(projectName)}
      />
    </main>
  );
}

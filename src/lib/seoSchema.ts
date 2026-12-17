import type {
  AboutContentDTO,
  PublicGitHubRepoDTO,
  PublicProjectDTO,
  PublicRoadmapChapterDTO,
} from '../types/portfolio.ts';
import { DEFAULT_PROFILE } from '../constants/portfolioDefaults.ts';
import {
  buildPortfolioFaqItems,
  getProjectSeoProfile,
} from '../constants/projectSeo.ts';

export const PRODUCTION_CANONICAL_ORIGIN = 'https://shivportfolio.ai.studio';

export function normalizeCanonicalOrigin(raw?: string | null): string {
  const candidate = (raw || '').trim();
  if (!candidate) return PRODUCTION_CANONICAL_ORIGIN;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.origin;
    }
  } catch {
    // Fallback to verified production canonical origin
  }
  return PRODUCTION_CANONICAL_ORIGIN;
}

export function toAbsoluteAssetUrl(
  rawUrl: string | null | undefined,
  origin: string
): string {
  const clean = (rawUrl || '').trim();
  if (!clean) return `${origin}/og-image.jpg`;
  if (/^https?:\/\//i.test(clean)) return clean;
  if (clean.startsWith('/')) return `${origin}${clean}`;
  return `${origin}/${clean}`;
}

export interface PageSeoMetadata {
  title: string;
  description: string;
  canonicalUrl: string;
  robots: string;
  ogType: 'website' | 'profile' | 'article';
  ogImage: string;
  ogImageAlt: string;
  keywords: string[];
  jsonLdGraph: Record<string, unknown>[];
}

export function buildPersonEntity(
  origin: string,
  about: AboutContentDTO | null,
  projects: PublicProjectDTO[],
  roadmap: PublicRoadmapChapterDTO[]
): Record<string, unknown> {
  const name = about?.name || DEFAULT_PROFILE.name;
  const title = about?.professionalTitle || DEFAULT_PROFILE.title;
  const college = (about?.college || DEFAULT_PROFILE.college).replace(/\.$/, '');
  const education = (about?.education || DEFAULT_PROFILE.education).replace(
    /\.$/,
    ''
  );
  const location = (about?.location || DEFAULT_PROFILE.location).replace(
    /\.$/,
    ''
  );
  const githubUrl = about?.githubUrl || DEFAULT_PROFILE.githubUrl;
  const linkedinUrl = about?.linkedinUrl || DEFAULT_PROFILE.linkedinUrl;
  const email = about?.email || DEFAULT_PROFILE.email;
  const portrait = toAbsoluteAssetUrl(
    about?.portraitUrl || DEFAULT_PROFILE.portraitUrl,
    origin
  );

  const sameAs = Array.from(new Set([githubUrl, linkedinUrl].filter(Boolean)));
  const knowsAbout = Array.from(
    new Set([
      'Applied AI Engineering',
      'Artificial Intelligence',
      'Machine Learning',
      'Generative AI',
      'Agentic AI',
      'Large Language Models (LLMs)',
      'Retrieval-Augmented Generation (RAG)',
      'Python',
      'FastAPI',
      'Full-Stack AI Development',
      ...projects.flatMap((p) => p.technologies),
      ...roadmap.flatMap((ch) => ch.milestones.map((m) => m.title)),
    ])
  ).slice(0, 32);

  return {
    '@type': 'Person',
    '@id': `${origin}/#person`,
    name,
    url: `${origin}/`,
    image: portrait,
    jobTitle: 'Applied AI Engineer',
    description: `${name} (${title}) — ${education} at ${college}. Building Machine Learning, Generative AI, Agentic AI workflows, and full-stack AI products.`,
    email: `mailto:${email}`,
    address: {
      '@type': 'PostalAddress',
      addressLocality: 'Greater Noida',
      addressRegion: 'Uttar Pradesh',
      addressCountry: 'IN',
      streetAddress: location,
    },
    alumniOf: {
      '@type': 'CollegeOrUniversity',
      name: college,
    },
    knowsAbout,
    sameAs,
  };
}

export function buildProjectStructuredItem(
  origin: string,
  project: PublicProjectDTO,
  curatedRepos: PublicGitHubRepoDTO[] = []
): Record<string, unknown> {
  const enrichment = getProjectSeoProfile(project, curatedRepos);
  const projectUrl = `${origin}/projects/${encodeURIComponent(project.slug)}`;
  const codeRepo = project.githubUrl || enrichment.verifiedGithubFallbackUrl;
  const image = toAbsoluteAssetUrl(project.coverImageUrl, origin);

  const item: Record<string, unknown> = {
    '@type': codeRepo ? ['SoftwareSourceCode', 'CreativeWork'] : 'CreativeWork',
    '@id': `${projectUrl}#project`,
    name: project.fullName ? `${project.title} — ${project.fullName}` : project.title,
    alternateName: project.title,
    headline: project.title,
    description: project.fullDescription || project.shortDescription,
    url: projectUrl,
    mainEntityOfPage: projectUrl,
    image,
    author: { '@id': `${origin}/#person` },
    creator: { '@id': `${origin}/#person` },
    genre: project.categoryLabel || project.category,
    keywords: Array.from(
      new Set([
        project.category,
        ...project.technologies,
        ...enrichment.seoKeywords,
      ])
    ).join(', '),
    inLanguage: 'en',
  };

  if (project.technologies.length > 0) {
    item.programmingLanguage = project.technologies;
  }
  if (project.projectDate) {
    item.dateCreated = project.projectDate;
  }
  if (codeRepo) {
    item.codeRepository = codeRepo;
  }
  if (project.liveUrl) {
    item.sameAs = project.liveUrl;
  }

  return item;
}

export function buildHomePageSeo(params: {
  origin: string;
  about: AboutContentDTO | null;
  projects: PublicProjectDTO[];
  roadmap: PublicRoadmapChapterDTO[];
  curatedRepos: PublicGitHubRepoDTO[];
}): PageSeoMetadata {
  const { origin, about, projects, roadmap, curatedRepos } = params;
  const name = about?.name || DEFAULT_PROFILE.name;
  const canonicalUrl = `${origin}/`;
  const title = `${name} | Applied AI Engineer & AI/ML Portfolio`;
  const description =
    'Portfolio of Shiv Rajawat, Applied AI Engineer & B.Tech CSE (AI & ML) builder crafting Generative AI, Agentic AI workflows, RAG pipelines, and ML products.';

  const personEntity = buildPersonEntity(origin, about, projects, roadmap);
  const websiteEntity: Record<string, unknown> = {
    '@type': 'WebSite',
    '@id': `${origin}/#website`,
    url: canonicalUrl,
    name: `${name} — Applied AI Engineer Portfolio`,
    description,
    publisher: { '@id': `${origin}/#person` },
    inLanguage: 'en',
  };

  const breadcrumbEntity: Record<string, unknown> = {
    '@type': 'BreadcrumbList',
    '@id': `${origin}/#breadcrumb`,
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: canonicalUrl,
      },
    ],
  };

  const profilePageEntity: Record<string, unknown> = {
    '@type': ['ProfilePage', 'WebPage'],
    '@id': `${origin}/#webpage`,
    url: canonicalUrl,
    name: title,
    description,
    isPartOf: { '@id': `${origin}/#website` },
    about: { '@id': `${origin}/#person` },
    mainEntity: { '@id': `${origin}/#person` },
    primaryImageOfPage: {
      '@type': 'ImageObject',
      url: toAbsoluteAssetUrl(
        about?.portraitUrl || DEFAULT_PROFILE.portraitUrl,
        origin
      ),
    },
    breadcrumb: { '@id': `${origin}/#breadcrumb` },
    inLanguage: 'en',
  };

  const faqItems = buildPortfolioFaqItems({ about, projects, roadmap });
  const faqEntity: Record<string, unknown> = {
    '@type': 'FAQPage',
    '@id': `${origin}/#faq`,
    mainEntity: faqItems.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: {
        '@type': 'Answer',
        text: item.answer,
      },
    })),
  };

  const projectItems = projects.map((proj, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    item: buildProjectStructuredItem(origin, proj, curatedRepos),
  }));

  const projectsListEntity: Record<string, unknown> = {
    '@type': 'ItemList',
    '@id': `${origin}/#projects`,
    name: 'Selected Applied AI & Machine Learning Projects by Shiv Rajawat',
    numberOfItems: projectItems.length,
    itemListElement: projectItems,
  };

  return {
    title,
    description,
    canonicalUrl,
    robots: 'index, follow, max-image-preview:large, max-snippet:-1',
    ogType: 'profile',
    ogImage: `${origin}/og-image.jpg`,
    ogImageAlt: `${name} — Applied AI Engineer Portfolio`,
    keywords: [
      'Shiv Rajawat',
      'Shiv Rajawat Portfolio',
      'Shiv Rajawat AI Engineer',
      'Shiv Rajawat AI Developer',
      'Applied AI Engineer',
      'AI/ML Engineer',
      'Artificial Intelligence Engineer',
      'Generative AI Developer',
      'Agentic AI Developer',
      'AI Agent Developer',
      'LLM Application Developer',
      'RAG Developer',
      'Python AI Developer',
      'AI Engineer Portfolio India',
      'AI Engineer Greater Noida',
      'AI/ML Internship Candidate',
      'Freelance AI Developer',
    ],
    jsonLdGraph: [
      personEntity,
      websiteEntity,
      breadcrumbEntity,
      profilePageEntity,
      faqEntity,
      projectsListEntity,
    ],
  };
}

export function buildProjectsIndexSeo(params: {
  origin: string;
  about: AboutContentDTO | null;
  projects: PublicProjectDTO[];
  roadmap: PublicRoadmapChapterDTO[];
  curatedRepos: PublicGitHubRepoDTO[];
}): PageSeoMetadata {
  const { origin, about, projects, roadmap, curatedRepos } = params;
  const name = about?.name || DEFAULT_PROFILE.name;
  const canonicalUrl = `${origin}/projects`;
  const title = `AI & ML Projects | ${name} — Applied AI Engineer`;
  const description = `Explore Applied AI, Generative AI, Agentic AI, Machine Learning, and full-stack software projects engineered by ${name}.`;

  const personEntity = buildPersonEntity(origin, about, projects, roadmap);
  const websiteEntity = {
    '@type': 'WebSite',
    '@id': `${origin}/#website`,
    url: `${origin}/`,
    name: `${name} — Applied AI Engineer Portfolio`,
    publisher: { '@id': `${origin}/#person` },
  };
  const breadcrumbEntity = {
    '@type': 'BreadcrumbList',
    '@id': `${canonicalUrl}#breadcrumb`,
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
      { '@type': 'ListItem', position: 2, name: 'Projects', item: canonicalUrl },
    ],
  };
  const collectionPageEntity = {
    '@type': ['CollectionPage', 'WebPage'],
    '@id': `${canonicalUrl}#webpage`,
    url: canonicalUrl,
    name: title,
    description,
    isPartOf: { '@id': `${origin}/#website` },
    about: { '@id': `${origin}/#person` },
    breadcrumb: { '@id': `${canonicalUrl}#breadcrumb` },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: projects.length,
      itemListElement: projects.map((proj, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        item: buildProjectStructuredItem(origin, proj, curatedRepos),
      })),
    },
  };

  return {
    title,
    description,
    canonicalUrl,
    robots: 'index, follow, max-image-preview:large, max-snippet:-1',
    ogType: 'website',
    ogImage: `${origin}/og-image.jpg`,
    ogImageAlt: `Projects by ${name}`,
    keywords: [
      'Shiv Rajawat Projects',
      'Applied AI Projects',
      'Generative AI Portfolio',
      'Agentic AI Systems',
      'Machine Learning Case Studies',
      'Python FastAPI AI Projects',
    ],
    jsonLdGraph: [
      personEntity,
      websiteEntity,
      breadcrumbEntity,
      collectionPageEntity,
    ],
  };
}

export function buildProjectDetailSeo(params: {
  origin: string;
  about: AboutContentDTO | null;
  project: PublicProjectDTO;
  projects: PublicProjectDTO[];
  roadmap: PublicRoadmapChapterDTO[];
  curatedRepos: PublicGitHubRepoDTO[];
}): PageSeoMetadata {
  const { origin, about, project, projects, roadmap, curatedRepos } = params;
  const name = about?.name || DEFAULT_PROFILE.name;
  const enrichment = getProjectSeoProfile(project, curatedRepos);
  const canonicalUrl = `${origin}/projects/${encodeURIComponent(project.slug)}`;
  const rawTitle = `${project.title} — ${project.category} Project | ${name}`;
  const title = rawTitle.length <= 68 ? rawTitle : `${project.title} | ${name}`;
  const rawDesc =
    project.shortDescription ||
    project.fullDescription ||
    `${project.title} by ${name} (${project.technologies.join(', ')})`;
  const description =
    rawDesc.length > 160 ? `${rawDesc.slice(0, 157).trim()}...` : rawDesc;

  const personEntity = buildPersonEntity(origin, about, projects, roadmap);
  const websiteEntity = {
    '@type': 'WebSite',
    '@id': `${origin}/#website`,
    url: `${origin}/`,
    name: `${name} — Applied AI Engineer Portfolio`,
    publisher: { '@id': `${origin}/#person` },
  };
  const breadcrumbEntity = {
    '@type': 'BreadcrumbList',
    '@id': `${canonicalUrl}#breadcrumb`,
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Projects',
        item: `${origin}/projects`,
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: project.title,
        item: canonicalUrl,
      },
    ],
  };
  const projectEntity = buildProjectStructuredItem(origin, project, curatedRepos);
  const webPageEntity = {
    '@type': 'WebPage',
    '@id': `${canonicalUrl}#webpage`,
    url: canonicalUrl,
    name: title,
    description,
    isPartOf: { '@id': `${origin}/#website` },
    mainEntity: { '@id': `${canonicalUrl}#project` },
    breadcrumb: { '@id': `${canonicalUrl}#breadcrumb` },
    inLanguage: 'en',
  };

  return {
    title,
    description,
    canonicalUrl,
    robots: 'index, follow, max-image-preview:large, max-snippet:-1',
    ogType: 'article',
    ogImage: toAbsoluteAssetUrl(project.coverImageUrl, origin),
    ogImageAlt: `${project.title} — ${project.categoryLabel || project.category} project by ${name}`,
    keywords: Array.from(
      new Set([
        project.title,
        project.category,
        ...project.technologies,
        ...enrichment.seoKeywords,
        name,
      ])
    ),
    jsonLdGraph: [
      personEntity,
      websiteEntity,
      breadcrumbEntity,
      webPageEntity,
      projectEntity,
    ],
  };
}

export function buildAdminNoIndexSeo(origin: string, path: string): PageSeoMetadata {
  return {
    title: 'Admin Portal | Shiv Rajawat',
    description: 'Private CMS administration portal.',
    canonicalUrl: `${origin}${path.startsWith('/') ? path : `/${path}`}`,
    robots: 'noindex, nofollow, noarchive, nosnippet',
    ogType: 'website',
    ogImage: `${origin}/og-image.jpg`,
    ogImageAlt: 'Shiv Rajawat Admin Portal',
    keywords: [],
    jsonLdGraph: [],
  };
}

export function buildNotFoundSeo(origin: string, path: string): PageSeoMetadata {
  return {
    title: '404 Page Not Found | Shiv Rajawat',
    description:
      'The requested page could not be found on Shiv Rajawat’s Applied AI Engineering portfolio.',
    canonicalUrl: `${origin}${path.startsWith('/') ? path : `/${path}`}`,
    robots: 'noindex, follow',
    ogType: 'website',
    ogImage: `${origin}/og-image.jpg`,
    ogImageAlt: 'Shiv Rajawat Portfolio',
    keywords: [],
    jsonLdGraph: [],
  };
}

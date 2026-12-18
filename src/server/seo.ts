import { asc, desc, eq } from 'drizzle-orm';
import {
  CANONICAL_FERTOBOT_GITHUB_URL,
  CANONICAL_FERTOBOT_SLUG,
  ensureFertobotSlugMigration,
  LEGACY_FERTOBOT_SLUG,
  type AppDatabase,
} from '../db/index.ts';
import * as schema from '../db/schema.ts';
import { DEFAULT_ABOUT } from '../constants/portfolioDefaults.ts';
import {
  buildPortfolioFaqItems,
  getProjectSeoProfile,
} from '../constants/projectSeo.ts';
import {
  buildAdminNoIndexSeo,
  buildHomePageSeo,
  buildNotFoundSeo,
  buildProjectDetailSeo,
  buildProjectsIndexSeo,
  normalizeCanonicalOrigin,
  toAbsoluteAssetUrl,
  type PageSeoMetadata,
} from '../lib/seoSchema.ts';
import type {
  AboutContentDTO,
  PublicGitHubRepoDTO,
  PublicProjectDTO,
  PublicRoadmapChapterDTO,
} from '../types/portfolio.ts';
import { getPublicCuratedGitHubRepos } from './github.ts';

export interface PublicSeoData {
  about: AboutContentDTO;
  projects: PublicProjectDTO[];
  roadmap: PublicRoadmapChapterDTO[];
  curatedRepos: PublicGitHubRepoDTO[];
  latestUpdatedAt: number;
  projectUpdatedAt?: Record<string, number>;
}

export const LEGACY_PROJECT_SLUG_REDIRECTS: Record<string, string> = {
  'ai-quant-trading-agent': 'fertobot-voice-agent',
};

function parseJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

export function getCanonicalSiteOrigin(): string {
  return normalizeCanonicalOrigin(
    process.env.CANONICAL_SITE_URL || process.env.PUBLIC_SITE_URL
  );
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeJsonForHtmlScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export async function loadPublicSeoData(db: AppDatabase): Promise<PublicSeoData> {
  try {
    await ensureFertobotSlugMigration(db).catch(() => {});
    const [
      aboutRows,
      publishedProjects,
      allProjectImages,
      publishedChapters,
      allMilestones,
      curatedRepos,
    ] = await Promise.all([
      db
        .select()
        .from(schema.aboutContent)
        .where(eq(schema.aboutContent.id, 'primary')),
      db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.isPublished, 1))
        .orderBy(
          asc(schema.projects.displayOrder),
          desc(schema.projects.createdAt)
        ),
      db
        .select()
        .from(schema.projectImages)
        .orderBy(asc(schema.projectImages.displayOrder)),
      db
        .select()
        .from(schema.roadmapChapters)
        .where(eq(schema.roadmapChapters.isPublished, 1))
        .orderBy(asc(schema.roadmapChapters.displayOrder)),
      db
        .select()
        .from(schema.roadmapMilestones)
        .orderBy(asc(schema.roadmapMilestones.displayOrder)),
      getPublicCuratedGitHubRepos(db),
    ]);

    const about: AboutContentDTO = aboutRows[0] || DEFAULT_ABOUT;

    const imagesByProject = new Map<
      string,
      Array<{ id: string; imageUrl: string; caption: string; displayOrder: number }>
    >();
    for (const img of allProjectImages) {
      const list = imagesByProject.get(img.projectId) || [];
      list.push({
        id: img.id,
        imageUrl: img.imageUrl,
        caption: img.caption,
        displayOrder: img.displayOrder,
      });
      imagesByProject.set(img.projectId, list);
    }

    const hasCanonicalFertobot = publishedProjects.some(
      (p) => p.slug === CANONICAL_FERTOBOT_SLUG
    );

    const projects: PublicProjectDTO[] = publishedProjects.map((proj) => {
      const isLegacyFertobot =
        proj.slug === LEGACY_FERTOBOT_SLUG && !hasCanonicalFertobot;
      const normalizedSlug = isLegacyFertobot
        ? CANONICAL_FERTOBOT_SLUG
        : proj.slug;
      const normalizedGithubUrl =
        normalizedSlug === CANONICAL_FERTOBOT_SLUG &&
        (!proj.githubUrl || /voice-agent-demo/i.test(proj.githubUrl))
          ? CANONICAL_FERTOBOT_GITHUB_URL
          : proj.githubUrl;

      return {
        id: proj.id,
        slug: normalizedSlug,
        title:
          isLegacyFertobot && proj.title === 'Voice Agent'
            ? 'FERTOBOT VOICE AGENT'
            : proj.title,
        fullName: proj.fullName,
        shortDescription: proj.shortDescription,
        fullDescription: proj.fullDescription,
        category: proj.category,
        categoryLabel: proj.categoryLabel,
        technologies: parseJsonArray(proj.technologiesJson),
        coverImageUrl: proj.coverImageUrl,
        githubUrl: normalizedGithubUrl,
        liveUrl: proj.liveUrl,
        statusLabel: proj.statusLabel,
        featured: proj.featured === 1,
        projectDate: proj.projectDate,
        screenshots: imagesByProject.get(proj.id) || [],
      };
    });

    const milestonesByChapter = new Map<
      string,
      Array<{
        id: string;
        title: string;
        description: string | null;
        technologies: string[];
        status: string;
        timeframe: string | null;
      }>
    >();
    for (const m of allMilestones) {
      const list = milestonesByChapter.get(m.chapterId) || [];
      list.push({
        id: m.id,
        title: m.title,
        description: m.description,
        technologies: parseJsonArray(m.technologiesJson),
        status: m.status,
        timeframe: m.timeframe,
      });
      milestonesByChapter.set(m.chapterId, list);
    }

    const roadmap: PublicRoadmapChapterDTO[] = publishedChapters.map((ch) => ({
      id: ch.id,
      chapterNumber: ch.chapterNumber,
      title: ch.title,
      shortDescription: ch.shortDescription,
      detailedDescription: ch.detailedDescription,
      status: ch.status,
      timeframe: ch.timeframe,
      milestones: milestonesByChapter.get(ch.id) || [],
    }));

    const projectUpdatedAt: Record<string, number> = {};
    for (let idx = 0; idx < publishedProjects.length; idx++) {
      const rawProj = publishedProjects[idx];
      const mappedProj = projects[idx];
      const ts = rawProj.updatedAt || 0;
      if (mappedProj?.slug && ts > 0) {
        projectUpdatedAt[mappedProj.slug] = ts;
      }
    }

    const timestamps = [
      about.updatedAt || 0,
      ...publishedProjects.map((p) => p.updatedAt || 0),
      ...publishedChapters.map((c) => c.updatedAt || 0),
    ].filter((t) => t > 0);

    return {
      about,
      projects,
      roadmap,
      curatedRepos,
      latestUpdatedAt: timestamps.length > 0 ? Math.max(...timestamps) : Date.now(),
      projectUpdatedAt,
    };
  } catch (err) {
    console.warn(
      '[seo] Falling back to minimal portfolio defaults for SSR:',
      err instanceof Error ? err.message : 'Unknown error'
    );
    return {
      about: DEFAULT_ABOUT,
      projects: [],
      roadmap: [],
      curatedRepos: [],
      latestUpdatedAt: Date.now(),
    };
  }
}

export function buildRobotsTxt(origin: string): string {
  return [
    '# Robots policy for Shiv Rajawat Applied AI Portfolio',
    'User-agent: *',
    'Allow: /',
    'Allow: /projects/',
    'Allow: /api/assets/public/',
    'Disallow: /admin',
    'Disallow: /admin/',
    'Disallow: /api/',
    '',
    'User-agent: Googlebot',
    'Allow: /',
    'Allow: /api/assets/public/',
    'Disallow: /admin',
    'Disallow: /admin/',
    'Disallow: /api/',
    '',
    'User-agent: Bingbot',
    'Allow: /',
    'Allow: /api/assets/public/',
    'Disallow: /admin',
    'Disallow: /admin/',
    'Disallow: /api/',
    '',
    'User-agent: OAI-SearchBot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: ChatGPT-User',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: PerplexityBot',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    'User-agent: Google-Extended',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/',
    '',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');
}

export function buildSitemapXml(origin: string, data: PublicSeoData): string {
  const lastModIso = new Date(data.latestUpdatedAt || Date.now())
    .toISOString()
    .slice(0, 10);

  const portraitUrl = toAbsoluteAssetUrl(data.about.portraitUrl, origin);

  const urls: string[] = [
    [
      '  <url>',
      `    <loc>${escapeHtml(`${origin}/`)}</loc>`,
      `    <lastmod>${lastModIso}</lastmod>`,
      '    <changefreq>weekly</changefreq>',
      '    <priority>1.0</priority>',
      '    <image:image>',
      `      <image:loc>${escapeHtml(portraitUrl)}</image:loc>`,
      `      <image:title>${escapeHtml(`${data.about.name} — Applied AI Engineer`)}</image:title>`,
      '    </image:image>',
      '  </url>',
    ].join('\n'),
    [
      '  <url>',
      `    <loc>${escapeHtml(`${origin}/projects`)}</loc>`,
      `    <lastmod>${lastModIso}</lastmod>`,
      '    <changefreq>weekly</changefreq>',
      '    <priority>0.9</priority>',
      '  </url>',
    ].join('\n'),
  ];

  const seenLocs = new Set<string>([`${origin}/`, `${origin}/projects`]);

  for (const project of data.projects) {
    const rawSlug = (project.slug || '').trim();
    if (!rawSlug) continue;
    const canonicalSlug =
      LEGACY_PROJECT_SLUG_REDIRECTS[rawSlug.toLowerCase()] || rawSlug;
    // Never emit any legacy redirecting slug in sitemap.xml
    if (
      Object.prototype.hasOwnProperty.call(
        LEGACY_PROJECT_SLUG_REDIRECTS,
        canonicalSlug.toLowerCase()
      )
    ) {
      continue;
    }

    const loc = `${origin}/projects/${encodeURIComponent(canonicalSlug)}`;
    if (seenLocs.has(loc)) continue;
    seenLocs.add(loc);

    const projectTs =
      data.projectUpdatedAt?.[canonicalSlug] ||
      data.projectUpdatedAt?.[rawSlug] ||
      data.latestUpdatedAt ||
      Date.now();
    const projectLastModIso = new Date(projectTs).toISOString().slice(0, 10);
    const cover = toAbsoluteAssetUrl(project.coverImageUrl, origin);
    urls.push(
      [
        '  <url>',
        `    <loc>${escapeHtml(loc)}</loc>`,
        `    <lastmod>${projectLastModIso}</lastmod>`,
        '    <changefreq>monthly</changefreq>',
        '    <priority>0.85</priority>',
        '    <image:image>',
        `      <image:loc>${escapeHtml(cover)}</image:loc>`,
        `      <image:title>${escapeHtml(`${project.title} — ${project.categoryLabel || project.category}`)}</image:title>`,
        '    </image:image>',
        '  </url>',
      ].join('\n')
    );
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
    '        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
}

export function buildLlmsTxt(origin: string, data: PublicSeoData): string {
  const { about, projects, roadmap, curatedRepos } = data;
  const faqItems = buildPortfolioFaqItems({ about, projects, roadmap });

  const lines: string[] = [
    `# ${about.name} — Applied AI Engineer`,
    '',
    `> ${about.heroTagline}`,
    '',
    `This structured text summary provides verified, factual information about ${about.name} for AI assistants and answer engines. (Note: Presence of this file does not guarantee inclusion or ranking in AI-generated answers.)`,
    '',
    '## Profile',
    `- Name: ${about.name}`,
    `- Focus: ${about.professionalTitle} (${about.secondaryPositioning})`,
    `- Education: ${about.education} ${about.college}`,
    `- Location: ${about.location}`,
    `- Canonical Website: ${origin}/`,
    `- Projects Directory: ${origin}/projects`,
    `- GitHub: ${about.githubUrl}`,
    `- LinkedIn: ${about.linkedinUrl}`,
    `- Contact Email: ${about.email}`,
    '',
    '## Summary',
    about.shortBio.replace(/\n+/g, ' '),
    about.personalPhilosophy,
    about.secondaryDescription,
    '',
    '## Core Expertise',
    '- Generative AI & LLM Systems: RAG pipelines, structured reasoning workflows, context-aware assistants.',
    '- Agentic AI & Automation: Multi-step tool-calling AI agents, memory, and workflow orchestration.',
    '- Machine Learning & Predictive Modeling: Feature engineering, Scikit-learn, classification, regression, evaluation.',
    '- Full-Stack AI Products: React, TypeScript, Tailwind CSS, Python, FastAPI, NestJS, PostgreSQL, Prisma, SQLAlchemy.',
    '',
    '## Published Projects',
  ];

  for (const proj of projects) {
    const enrichment = getProjectSeoProfile(proj, curatedRepos);
    const projectUrl = `${origin}/projects/${encodeURIComponent(proj.slug)}`;
    const repoUrl = proj.githubUrl || enrichment.verifiedGithubFallbackUrl;
    lines.push(
      `### ${proj.title}${proj.fullName ? ` (${proj.fullName})` : ''}`,
      `- URL: ${projectUrl}`,
      `- Category: ${proj.categoryLabel || proj.category}`,
      `- Status: ${proj.statusLabel}${proj.projectDate ? ` (${proj.projectDate})` : ''}`,
      `- Technologies: ${proj.technologies.join(', ')}`,
      `- Problem: ${enrichment.problemSolved}`,
      `- Solution: ${enrichment.implementedSolution}`,
      `- Architecture: ${enrichment.architectureOverview}`,
      ...(repoUrl ? [`- GitHub: ${repoUrl}`] : []),
      ...(proj.liveUrl ? [`- Live Demo: ${proj.liveUrl}`] : []),
      ''
    );
  }

  if (curatedRepos.length > 0) {
    lines.push('## Open Source Repositories (GitHub)');
    for (const repo of curatedRepos) {
      lines.push(
        `- [${repo.name}](${repo.html_url})${repo.language ? ` (${repo.language})` : ''}${repo.description ? `: ${repo.description}` : ''}`
      );
    }
    lines.push('');
  }

  if (roadmap.length > 0) {
    lines.push('## AI Engineering Roadmap');
    for (const ch of roadmap) {
      lines.push(
        `- Chapter ${ch.chapterNumber} — ${ch.title} (${ch.status}): ${ch.milestones.map((m) => m.title).join(', ')}`
      );
    }
    lines.push('');
  }

  lines.push('## Frequently Asked Questions');
  for (const item of faqItems) {
    lines.push(`### ${item.question}`, item.answer, '');
  }

  return lines.join('\n');
}

function buildSsrRootMarkup(params: {
  routeKind: 'home' | 'projects_index' | 'project_detail' | 'admin' | 'not_found';
  origin: string;
  data: PublicSeoData;
  project?: PublicProjectDTO;
}): string {
  const { routeKind, origin, data, project } = params;
  const { about, projects, roadmap, curatedRepos } = data;

  if (routeKind === 'admin') {
    return [
      '<div class="min-h-screen bg-[#0C0C0C] text-[#D7E2EA] flex items-center justify-center p-8">',
      '  <p class="text-xs uppercase tracking-widest">Loading Admin Portal...</p>',
      '</div>',
    ].join('\n');
  }

  const navHtml = [
    '<header class="px-6 py-6 flex items-center justify-between border-b border-white/10">',
    `  <a href="/" class="text-[#D7E2EA] font-semibold uppercase tracking-wider">${escapeHtml(about.name)}</a>`,
    '  <nav aria-label="Primary navigation" class="flex flex-wrap gap-6 text-sm uppercase tracking-wider">',
    '    <a href="/#about">About</a>',
    '    <a href="/#expertise">Expertise</a>',
    '    <a href="/projects">Projects</a>',
    '    <a href="/#journey">Journey</a>',
    '    <a href="/#faq">FAQ</a>',
    '    <a href="/#contact">Contact</a>',
    '  </nav>',
    '</header>',
  ].join('\n');

  const footerHtml = [
    '<footer id="contact" class="px-6 py-12 border-t border-white/10 text-[#D7E2EA]">',
    `  <h2>Let&#39;s Build Something Intelligent.</h2>`,
    `  <p>${escapeHtml(about.name)} — ${escapeHtml(about.professionalTitle)}</p>`,
    `  <p>${escapeHtml(about.education)} ${escapeHtml(about.college)} ${escapeHtml(about.location)}</p>`,
    '  <ul>',
    `    <li>Email: <a href="mailto:${escapeHtml(about.email)}">${escapeHtml(about.email)}</a></li>`,
    `    <li>GitHub: <a href="${escapeHtml(about.githubUrl)}">${escapeHtml(about.githubUrl)}</a></li>`,
    `    <li>LinkedIn: <a href="${escapeHtml(about.linkedinUrl)}">${escapeHtml(about.linkedinUrl)}</a></li>`,
    '    <li><a href="/projects">All AI &amp; ML Projects</a></li>',
    '  </ul>',
    '</footer>',
  ].join('\n');

  if (routeKind === 'not_found') {
    return [
      navHtml,
      '<main class="px-6 py-20 max-w-4xl mx-auto text-[#D7E2EA]">',
      '  <h1>404 — Page Not Found</h1>',
      '  <p>The page you requested could not be found on Shiv Rajawat&#39;s portfolio.</p>',
      '  <p><a href="/">Return to Homepage</a> · <a href="/projects">Browse Projects</a></p>',
      '</main>',
      footerHtml,
    ].join('\n');
  }

  if (routeKind === 'project_detail' && project) {
    const enrichment = getProjectSeoProfile(project, curatedRepos);
    const repoUrl = project.githubUrl || enrichment.verifiedGithubFallbackUrl;
    return [
      navHtml,
      '<main class="px-6 py-14 max-w-5xl mx-auto text-[#D7E2EA]">',
      '  <nav aria-label="Breadcrumb">',
      '    <a href="/">Home</a> / <a href="/projects">Projects</a> / ',
      `    <span>${escapeHtml(project.title)}</span>`,
      '  </nav>',
      '  <article>',
      `    <p>${escapeHtml(project.categoryLabel || project.category)} · ${escapeHtml(project.statusLabel)}${project.projectDate ? ` · ${escapeHtml(project.projectDate)}` : ''}</p>`,
      `    <h1>${escapeHtml(project.title)}</h1>`,
      project.fullName ? `    <p>${escapeHtml(project.fullName)}</p>` : '',
      `    <p>${escapeHtml(project.fullDescription || project.shortDescription)}</p>`,
      `    <img src="${escapeHtml(project.coverImageUrl)}" alt="${escapeHtml(`${project.title} — ${project.categoryLabel || project.category} project`)}" />`,
      '    <section>',
      '      <h2>Problem Being Solved</h2>',
      `      <p>${escapeHtml(enrichment.problemSolved)}</p>`,
      '    </section>',
      '    <section>',
      '      <h2>Implemented Solution</h2>',
      `      <p>${escapeHtml(enrichment.implementedSolution)}</p>`,
      '    </section>',
      '    <section>',
      '      <h2>System Architecture</h2>',
      `      <p>${escapeHtml(enrichment.architectureOverview)}</p>`,
      '    </section>',
      '    <section>',
      '      <h2>Technologies Used</h2>',
      `      <ul>${project.technologies.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}</ul>`,
      '    </section>',
      '    <section>',
      '      <h2>Key Features</h2>',
      `      <ul>${enrichment.keyFeatures.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>`,
      '    </section>',
      '    <section>',
      '      <h2>Real-World Applications</h2>',
      `      <ul>${enrichment.realWorldApplications.map((a) => `<li>${escapeHtml(a)}</li>`).join('')}</ul>`,
      '    </section>',
      repoUrl || project.liveUrl
        ? [
            '    <section>',
            '      <h2>Project Links</h2>',
            '      <ul>',
            project.liveUrl
              ? `        <li><a href="${escapeHtml(project.liveUrl)}">Live Demo</a></li>`
              : '',
            repoUrl
              ? `        <li><a href="${escapeHtml(repoUrl)}">GitHub Repository</a></li>`
              : '',
            '      </ul>',
            '    </section>',
          ].join('\n')
        : '',
      '  </article>',
      '  <section>',
      '    <h2>More Projects by Shiv Rajawat</h2>',
      `    <ul>${projects
        .filter((p) => p.slug !== project.slug)
        .map(
          (p) =>
            `<li><a href="/projects/${escapeHtml(encodeURIComponent(p.slug))}">${escapeHtml(p.title)}</a> — ${escapeHtml(p.shortDescription)}</li>`
        )
        .join('')}</ul>`,
      '  </section>',
      '</main>',
      footerHtml,
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (routeKind === 'projects_index') {
    return [
      navHtml,
      '<main class="px-6 py-14 max-w-5xl mx-auto text-[#D7E2EA]">',
      '  <nav aria-label="Breadcrumb"><a href="/">Home</a> / <span>Projects</span></nav>',
      `  <h1>Applied AI &amp; Machine Learning Projects by ${escapeHtml(about.name)}</h1>`,
      '  <p>Explore machine learning systems, generative AI prototypes, agentic workflows, and full-stack software products.</p>',
      ...projects.map((proj) => {
        const enrichment = getProjectSeoProfile(proj, curatedRepos);
        const href = `/projects/${encodeURIComponent(proj.slug)}`;
        return [
          '  <article>',
          `    <h2><a href="${escapeHtml(href)}">${escapeHtml(proj.title)}</a></h2>`,
          `    <p>${escapeHtml(proj.categoryLabel || proj.category)} · ${escapeHtml(proj.statusLabel)}</p>`,
          `    <p>${escapeHtml(proj.fullDescription || proj.shortDescription)}</p>`,
          `    <p><strong>Problem:</strong> ${escapeHtml(enrichment.problemSolved)}</p>`,
          `    <p><strong>Technologies:</strong> ${escapeHtml(proj.technologies.join(', '))}</p>`,
          `    <p><a href="${escapeHtml(href)}">Read ${escapeHtml(proj.title)} Case Study</a></p>`,
          '  </article>',
        ].join('\n');
      }),
      '</main>',
      footerHtml,
    ].join('\n');
  }

  // Homepage SSR HTML
  const faqItems = buildPortfolioFaqItems({ about, projects, roadmap });
  return [
    navHtml,
    '<main class="px-6 py-10 max-w-5xl mx-auto text-[#D7E2EA]">',
    '  <section>',
    `    <h1>Hi, I&#39;m ${escapeHtml(about.name)} — Applied AI Engineer</h1>`,
    `    <p>${escapeHtml(about.heroTagline)}</p>`,
    `    <img src="${escapeHtml(about.portraitUrl)}" alt="${escapeHtml(`${about.name} — Applied AI Engineer`)}" width="1024" height="1536" />`,
    '  </section>',
    '  <section id="about">',
    `    <h2>${escapeHtml(about.aboutHeading)}</h2>`,
    `    <p>${escapeHtml(about.shortBio.replace(/\n+/g, ' '))}</p>`,
    `    <p>${escapeHtml(about.secondaryDescription)}</p>`,
    `    <p>${escapeHtml(about.personalPhilosophy)}</p>`,
    '  </section>',
    '  <section id="expertise">',
    '    <h2>What I Build</h2>',
    '    <article><h3>01 Generative AI &amp; LLM Systems</h3><p>Designing production LLM applications, RAG pipelines, structured reasoning workflows, and context-aware assistants.</p></article>',
    '    <article><h3>02 Agentic AI &amp; Automation</h3><p>Building autonomous multi-step AI agents with tool use, memory, evaluation loops, and reliable orchestration.</p></article>',
    '    <article><h3>03 Machine Learning &amp; Predictive Modeling</h3><p>Developing end-to-end ML models from feature engineering and experimentation to inference APIs and monitoring.</p></article>',
    '    <article><h3>04 Full-Stack AI Products</h3><p>Shipping responsive web interfaces, scalable backend APIs, and persistent data pipelines that turn AI ideas into real products.</p></article>',
    '  </section>',
    '  <section id="projects">',
    '    <h2>Selected Projects</h2>',
    `    <p><a href="/projects">Browse Full AI &amp; ML Projects Index</a></p>`,
    ...projects.map((proj) => {
      const href = `/projects/${encodeURIComponent(proj.slug)}`;
      return [
        '    <article>',
        `      <h3><a href="${escapeHtml(href)}">${escapeHtml(proj.title)}</a></h3>`,
        proj.fullName ? `      <p>${escapeHtml(proj.fullName)}</p>` : '',
        `      <p>${escapeHtml(proj.fullDescription || proj.shortDescription)}</p>`,
        `      <p>Category: ${escapeHtml(proj.categoryLabel || proj.category)} | Technologies: ${escapeHtml(proj.technologies.join(', '))}</p>`,
        `      <p><a href="${escapeHtml(href)}">View ${escapeHtml(proj.title)} Case Study</a></p>`,
        '    </article>',
      ]
        .filter(Boolean)
        .join('\n');
    }),
    '  </section>',
    roadmap.length > 0
      ? [
          '  <section id="journey">',
          '    <h2>The Road Ahead</h2>',
          ...roadmap.map(
            (ch) =>
              `    <article><h3>${escapeHtml(ch.chapterNumber)} ${escapeHtml(ch.title)}</h3><p>${escapeHtml(ch.shortDescription)}</p><ul>${ch.milestones
                .map((m) => `<li>${escapeHtml(m.title)}</li>`)
                .join('')}</ul></article>`
          ),
          '  </section>',
        ].join('\n')
      : '',
    curatedRepos.length > 0
      ? [
          '  <section id="build-log">',
          '    <h2>Open Source &amp; GitHub</h2>',
          `    <ul>${curatedRepos
            .map(
              (r) =>
                `<li><a href="${escapeHtml(r.html_url)}">${escapeHtml(r.name)}</a>${r.description ? ` — ${escapeHtml(r.description)}` : ''}</li>`
            )
            .join('')}</ul>`,
          '  </section>',
        ].join('\n')
      : '',
    '  <section id="faq">',
    '    <h2>Frequently Asked Questions</h2>',
    ...faqItems.map(
      (f) =>
        `    <article><h3>${escapeHtml(f.question)}</h3><p>${escapeHtml(f.answer)}</p></article>`
    ),
    '  </section>',
    '</main>',
    footerHtml,
  ]
    .filter(Boolean)
    .join('\n');
}

function buildInjectedHeadTags(params: {
  meta: PageSeoMetadata;
  origin: string;
  includePortraitPreload: boolean;
  isPublicIndexable: boolean;
}): string {
  const { meta, origin, includePortraitPreload, isPublicIndexable } = params;
  const googleVerify = process.env.GOOGLE_SITE_VERIFICATION?.trim();
  const bingVerify = process.env.BING_SITE_VERIFICATION?.trim();
  const ga4Id = process.env.GA4_MEASUREMENT_ID?.trim();
  const validGa4 = ga4Id && /^G-[A-Z0-9]+$/i.test(ga4Id) ? ga4Id : null;

  const tags: string[] = [
    `<title>${escapeHtml(meta.title)}</title>`,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    `<meta name="robots" content="${escapeHtml(meta.robots)}" />`,
    `<meta name="author" content="Shiv Rajawat" />`,
    `<link rel="canonical" href="${escapeHtml(meta.canonicalUrl)}" />`,
  ];

  if (meta.keywords.length > 0) {
    tags.push(
      `<meta name="keywords" content="${escapeHtml(meta.keywords.join(', '))}" />`
    );
  }

  tags.push(
    `<meta property="og:type" content="${escapeHtml(meta.ogType)}" />`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:url" content="${escapeHtml(meta.canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtml(meta.ogImage)}" />`,
    `<meta property="og:image:alt" content="${escapeHtml(meta.ogImageAlt)}" />`,
    `<meta property="og:site_name" content="Shiv Rajawat — Applied AI Engineer" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(meta.ogImage)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(meta.ogImageAlt)}" />`
  );

  if (
    googleVerify &&
    googleVerify !== 'eBlNHL_gIwQt4N3rzq0Zv1VNWb0JzkvbFog6g7P7qu0'
  ) {
    tags.push(
      `<meta name="google-site-verification" content="${escapeHtml(googleVerify)}" />`
    );
  }
  if (bingVerify) {
    tags.push(
      `<meta name="msvalidate.01" content="${escapeHtml(bingVerify)}" />`
    );
  }

  if (includePortraitPreload) {
    tags.push(
      `<link rel="preload" as="image" type="image/webp" href="/assets/aistudio/instapfp_8f4f4c4e.webp" fetchpriority="high" />`
    );
  }

  if (meta.jsonLdGraph.length > 0) {
    tags.push(
      `<script id="seo-structured-data" type="application/ld+json">${escapeJsonForHtmlScript({
        '@context': 'https://schema.org',
        '@graph': meta.jsonLdGraph,
      })}</script>`
    );
  }

  tags.push(
    `<script>window.__SEO_CANONICAL_ORIGIN__=${escapeJsonForHtmlScript(origin)};</script>`
  );

  if (isPublicIndexable && validGa4) {
    const escapedId = escapeHtml(validGa4);
    tags.push(
      `<script async src="https://www.googletagmanager.com/gtag/js?id=${escapedId}"></script>`,
      `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config',${escapeJsonForHtmlScript(validGa4)});</script>`
    );
  }

  return tags.join('\n    ');
}

function stripStaticSeoHeadTags(html: string): string {
  return html
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\s+[^>]*name=["']description["'][^>]*>/gi, '')
    .replace(/<meta\s+[^>]*name=["']robots["'][^>]*>/gi, '')
    .replace(/<meta\s+[^>]*name=["']keywords["'][^>]*>/gi, '')
    .replace(/<meta\s+[^>]*property=["']og:[^"']+["'][^>]*>/gi, '')
    .replace(/<meta\s+[^>]*name=["']twitter:[^"']+["'][^>]*>/gi, '')
    .replace(/<link\s+[^>]*rel=["']canonical["'][^>]*>/gi, '');
}

export interface RenderedSeoPage {
  status: number;
  redirectTo?: string;
  xRobotsTag?: string;
  html: string;
}

export async function renderSeoHtmlDocument(params: {
  templateHtml: string;
  pathname: string;
  db: AppDatabase;
  prefetchedData?: PublicSeoData;
}): Promise<RenderedSeoPage> {
  const origin = getCanonicalSiteOrigin();
  const cleanPath = (params.pathname || '/').split('?')[0] || '/';
  const normalizedPath =
    cleanPath.length > 1 && cleanPath.endsWith('/')
      ? cleanPath.slice(0, -1)
      : cleanPath;

  const isAdmin =
    normalizedPath === '/admin' || normalizedPath.startsWith('/admin/');

  const data = params.prefetchedData || (await loadPublicSeoData(params.db));

  if (isAdmin) {
    const meta = buildAdminNoIndexSeo(origin, normalizedPath);
    const headTags = buildInjectedHeadTags({
      meta,
      origin,
      includePortraitPreload: false,
      isPublicIndexable: false,
    });
    const stripped = stripStaticSeoHeadTags(params.templateHtml);
    const withHead = stripped.replace('</head>', `    ${headTags}\n  </head>`);
    const html = withHead.replace(
      '<div id="root"></div>',
      `<div id="root">${buildSsrRootMarkup({ routeKind: 'admin', origin, data })}</div>`
    );
    return {
      status: 200,
      xRobotsTag: 'noindex, nofollow, noarchive',
      html,
    };
  }

  let status = 200;
  let routeKind: 'home' | 'projects_index' | 'project_detail' | 'not_found' =
    'not_found';
  let meta: PageSeoMetadata;
  let matchedProject: PublicProjectDTO | undefined;
  let xRobotsTag: string | undefined;

  if (normalizedPath === '/') {
    routeKind = 'home';
    meta = buildHomePageSeo({
      origin,
      about: data.about,
      projects: data.projects,
      roadmap: data.roadmap,
      curatedRepos: data.curatedRepos,
    });
  } else if (normalizedPath === '/projects') {
    routeKind = 'projects_index';
    meta = buildProjectsIndexSeo({
      origin,
      about: data.about,
      projects: data.projects,
      roadmap: data.roadmap,
      curatedRepos: data.curatedRepos,
    });
  } else if (normalizedPath.startsWith('/projects/')) {
    const slugParam = decodeURIComponent(
      normalizedPath.slice('/projects/'.length)
    );
    if (!slugParam || slugParam.includes('/')) {
      status = 404;
      routeKind = 'not_found';
      meta = buildNotFoundSeo(origin, normalizedPath);
      xRobotsTag = 'noindex, follow';
    } else {
      const legacyTargetSlug =
        LEGACY_PROJECT_SLUG_REDIRECTS[slugParam.toLowerCase()];
      if (legacyTargetSlug) {
        return {
          status: 301,
          redirectTo: `/projects/${encodeURIComponent(legacyTargetSlug)}`,
          html: '',
        };
      }
      const rawMatch =
        data.projects.find((p) => p.slug === slugParam) ||
        data.projects.find(
          (p) =>
            LEGACY_PROJECT_SLUG_REDIRECTS[p.slug.toLowerCase()] ===
            slugParam.toLowerCase()
        );
      const bySlug =
        rawMatch && rawMatch.slug !== slugParam
          ? { ...rawMatch, slug: slugParam }
          : rawMatch;
      if (bySlug) {
        routeKind = 'project_detail';
        matchedProject = bySlug;
        meta = buildProjectDetailSeo({
          origin,
          about: data.about,
          project: bySlug,
          projects: data.projects,
          roadmap: data.roadmap,
          curatedRepos: data.curatedRepos,
        });
      } else {
        const byId = data.projects.find((p) => p.id === slugParam);
        if (byId) {
          return {
            status: 301,
            redirectTo: `/projects/${encodeURIComponent(byId.slug)}`,
            html: '',
          };
        }
        status = 404;
        routeKind = 'not_found';
        meta = buildNotFoundSeo(origin, normalizedPath);
        xRobotsTag = 'noindex, follow';
      }
    }
  } else {
    status = 404;
    routeKind = 'not_found';
    meta = buildNotFoundSeo(origin, normalizedPath);
    xRobotsTag = 'noindex, follow';
  }

  const headTags = buildInjectedHeadTags({
    meta,
    origin,
    includePortraitPreload: routeKind === 'home',
    isPublicIndexable: status === 200,
  });

  const stripped = stripStaticSeoHeadTags(params.templateHtml);
  const withHead = stripped.replace('</head>', `    ${headTags}\n  </head>`);
  const ssrBody = buildSsrRootMarkup({
    routeKind,
    origin,
    data,
    project: matchedProject,
  });
  const initialDataScript = `<script id="__INITIAL_PORTFOLIO__" type="application/json">${escapeJsonForHtmlScript(
    {
      about: data.about,
      projects: data.projects,
      roadmap: data.roadmap,
      curatedRepos: data.curatedRepos,
    }
  )}</script>`;

  const html = withHead
    .replace('<div id="root"></div>', `<div id="root">${ssrBody}</div>`)
    .replace('</body>', `    ${initialDataScript}\n  </body>`);

  return { status, xRobotsTag, html };
}

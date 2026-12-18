import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import {
  closeDatabase,
  getDatabase,
  seedInitialPortfolioDataIfEmpty,
  type AppDatabase,
} from '../../db/index.ts';
import { createApiApp } from '../app.ts';
import { buildSitemapXml, renderSeoHtmlDocument } from '../seo.ts';
import {
  createIsolatedPgDatabase,
  type IsolatedPgTestContext,
} from './pgTestHelper.ts';

describe('Technical SEO, AEO/GEO, Structured Data, Sitemap & Security', () => {
  let pgCtx: IsolatedPgTestContext | undefined;
  let db: AppDatabase;
  let usedSharedReadOnlyDb = false;
  let server: http.Server | undefined;
  let baseUrl: string;
  let templateHtml: string;
  let prevEnv: Record<string, string | undefined>;

  beforeAll(async () => {
    prevEnv = {
      CANONICAL_SITE_URL: process.env.CANONICAL_SITE_URL,
      GOOGLE_SITE_VERIFICATION: process.env.GOOGLE_SITE_VERIFICATION,
      BING_SITE_VERIFICATION: process.env.BING_SITE_VERIFICATION,
      GA4_MEASUREMENT_ID: process.env.GA4_MEASUREMENT_ID,
    };
    process.env.CANONICAL_SITE_URL = 'https://shivportfolio.ai.studio';
    delete process.env.GOOGLE_SITE_VERIFICATION;
    delete process.env.BING_SITE_VERIFICATION;
    delete process.env.GA4_MEASUREMENT_ID;

    try {
      pgCtx = await createIsolatedPgDatabase('seo');
      db = pgCtx.db;
      await seedInitialPortfolioDataIfEmpty(db);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      const msg = err instanceof Error ? err.message : String(err);
      if (code === '42501' || /permission denied/i.test(msg)) {
        // Runtime Cloud SQL role lacks CREATE SCHEMA; run read-only assertions against live DB
        db = getDatabase();
        usedSharedReadOnlyDb = true;
      } else {
        throw err;
      }
    }

    templateHtml = fs.readFileSync(
      path.resolve(process.cwd(), 'index.html'),
      'utf-8'
    );

    const app = createApiApp({ db, disableRateLimit: true });
    server = http.createServer(app);
    await new Promise<void>((resolve) =>
      server!.listen(0, '127.0.0.1', resolve)
    );
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  }, 30000);

  afterAll(async () => {
    for (const [k, v] of Object.entries(prevEnv ?? {})) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    if (server?.listening) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
    await pgCtx?.cleanup();
    if (usedSharedReadOnlyDb) {
      await closeDatabase();
    }
  }, 30000);

  it('serves a production-ready robots.txt excluding /admin and non-asset /api while exposing public assets and sitemap', async () => {
    const res = await fetch(`${baseUrl}/robots.txt`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/plain');
    const text = await res.text();
    expect(text).toContain('Allow: /');
    expect(text).toContain('Allow: /api/assets/public/');
    expect(text).toContain('Disallow: /admin');
    expect(text).toContain('Disallow: /api/');
    expect(text).toContain('Sitemap: https://shivportfolio.ai.studio/sitemap.xml');
  });

  it('serves dynamic sitemap.xml with canonical home, /projects, and all published project slugs without /admin', async () => {
    const res = await fetch(`${baseUrl}/sitemap.xml`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/xml');
    const xml = await res.text();
    expect(xml).toContain('<loc>https://shivportfolio.ai.studio/</loc>');
    expect(xml).toContain('<loc>https://shivportfolio.ai.studio/projects</loc>');
    expect(xml).toContain('<loc>https://shivportfolio.ai.studio/projects/saathi</loc>');
    expect(xml).toContain('<loc>https://shivportfolio.ai.studio/projects/uresphere</loc>');
    expect(xml).toContain('<loc>https://shivportfolio.ai.studio/projects/curagennie</loc>');
    expect(xml).toContain('<image:loc>');
    expect(xml).not.toContain('/admin');
  });

  it('serves dynamic llms.txt summarizing verified profile, skills, projects, and FAQs', async () => {
    const res = await fetch(`${baseUrl}/llms.txt`);
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('# Shiv Rajawat — Applied AI Engineer');
    expect(body).toContain('https://github.com/shivrajawat28');
    expect(body).toContain('SAATHI');
    expect(body).toContain('CURAGENNIE');
    expect(body).toContain('## Frequently Asked Questions');
  });

  it('pre-renders crawlable homepage HTML with title, canonical, OpenGraph, Twitter Cards, and valid JSON-LD graph', async () => {
    const page = await renderSeoHtmlDocument({
      templateHtml,
      pathname: '/',
      db,
    });

    expect(page.status).toBe(200);
    expect(page.xRobotsTag).toBeUndefined();
    expect(page.html).toContain(
      '<title>Shiv Rajawat | Applied AI Engineer &amp; AI/ML Portfolio</title>'
    );
    expect(page.html).toContain(
      '<link rel="canonical" href="https://shivportfolio.ai.studio/" />'
    );
    expect(page.html).toContain(
      '<meta name="google-site-verification" content="eBlNHL_gIwQt4N3rzq0Zv1VNWb0JzkvbFog6g7P7qu0" />'
    );
    expect(page.html).toContain('index, follow');
    expect(page.html).not.toContain('noindex');
    expect(page.html).toContain('<h1>Hi, I&#39;m Shiv Rajawat — Applied AI Engineer</h1>');
    expect(page.html).toContain('href="/projects/saathi"');
    expect(page.html).toContain('Frequently Asked Questions');

    const jsonLdMatch = page.html.match(
      /<script id="seo-structured-data" type="application\/ld\+json">([\s\S]*?)<\/script>/
    );
    expect(jsonLdMatch?.[1]).toBeTruthy();
    const parsed = JSON.parse(jsonLdMatch![1]);
    expect(parsed['@context']).toBe('https://schema.org');
    const types = parsed['@graph'].flatMap((node: { '@type': string | string[] }) =>
      Array.isArray(node['@type']) ? node['@type'] : [node['@type']]
    );
    expect(types).toContain('Person');
    expect(types).toContain('ProfilePage');
    expect(types).toContain('WebSite');
    expect(types).toContain('BreadcrumbList');
    expect(types).toContain('FAQPage');
    expect(types).toContain('ItemList');

    const personNode = parsed['@graph'].find(
      (n: { '@type': string }) => n['@type'] === 'Person'
    );
    expect(personNode.sameAs).toContain('https://github.com/shivrajawat28');
    expect(personNode.sameAs).toContain(
      'https://www.linkedin.com/in/shiv-rajawat-aiml/'
    );
  });

  it('pre-renders unique SEO metadata, SoftwareSourceCode schema, and case study details on /projects/:slug', async () => {
    const page = await renderSeoHtmlDocument({
      templateHtml,
      pathname: '/projects/saathi',
      db,
    });

    expect(page.status).toBe(200);
    expect(page.html).toContain(
      '<link rel="canonical" href="https://shivportfolio.ai.studio/projects/saathi" />'
    );
    expect(page.html).toContain('<h1>SAATHI</h1>');
    expect(page.html).toContain('Problem Being Solved');
    expect(page.html).toContain('Implemented Solution');
    expect(page.html).toContain('System Architecture');

    const jsonLdMatch = page.html.match(
      /<script id="seo-structured-data" type="application\/ld\+json">([\s\S]*?)<\/script>/
    );
    const parsed = JSON.parse(jsonLdMatch![1]);
    const types = parsed['@graph'].flatMap((node: { '@type': string | string[] }) =>
      Array.isArray(node['@type']) ? node['@type'] : [node['@type']]
    );
    expect(types).toContain('SoftwareSourceCode');
    expect(types).toContain('BreadcrumbList');
  });

  it('returns HTTP 404 with noindex on unknown routes and noindex on /admin without analytics', async () => {
    process.env.GOOGLE_SITE_VERIFICATION = 'gsc-token-example';
    process.env.BING_SITE_VERIFICATION = 'bing-token-example';
    process.env.GA4_MEASUREMENT_ID = 'G-TEST123456';

    const notFound = await renderSeoHtmlDocument({
      templateHtml,
      pathname: '/non-existent-route-123',
      db,
    });
    expect(notFound.status).toBe(404);
    expect(notFound.xRobotsTag).toBe('noindex, follow');
    expect(notFound.html).toContain('noindex, follow');
    expect(notFound.html).toContain('404 — Page Not Found');

    const adminPage = await renderSeoHtmlDocument({
      templateHtml,
      pathname: '/admin',
      db,
    });
    expect(adminPage.status).toBe(200);
    expect(adminPage.xRobotsTag).toBe('noindex, nofollow, noarchive');
    expect(adminPage.html).toContain('noindex, nofollow, noarchive, nosnippet');
    expect(adminPage.html).not.toContain('googletagmanager.com');
    expect(adminPage.html).not.toContain('seo-structured-data');

    const homeWithTags = await renderSeoHtmlDocument({
      templateHtml,
      pathname: '/',
      db,
    });
    expect(homeWithTags.html).toContain(
      '<meta name="google-site-verification" content="gsc-token-example" />'
    );
    expect(homeWithTags.html).toContain(
      '<meta name="msvalidate.01" content="bing-token-example" />'
    );
    expect(homeWithTags.html).toContain(
      'https://www.googletagmanager.com/gtag/js?id=G-TEST123456'
    );
  });

  it('marks non-asset JSON API endpoints with X-Robots-Tag noindex, nofollow', async () => {
    const apiRes = await fetch(`${baseUrl}/api/portfolio`);
    expect(apiRes.status).toBe(200);
    expect(apiRes.headers.get('x-robots-tag')).toBe('noindex, nofollow');
  });

  it('presents FertoBot Voice Agent accurately as an agricultural AI assistant and 301-redirects the old slug', async () => {
    const redirectPage = await renderSeoHtmlDocument({
      templateHtml,
      pathname: '/projects/ai-quant-trading-agent',
      db,
    });
    expect(redirectPage.status).toBe(301);
    expect(redirectPage.redirectTo).toBe('/projects/fertobot-voice-agent');

    const fertobotPage = await renderSeoHtmlDocument({
      templateHtml,
      pathname: '/projects/fertobot-voice-agent',
      db,
    });
    expect(fertobotPage.status).toBe(200);
    expect(fertobotPage.html).toContain(
      '<link rel="canonical" href="https://shivportfolio.ai.studio/projects/fertobot-voice-agent" />'
    );
    expect(fertobotPage.html).toContain('<h1>FERTOBOT VOICE AGENT</h1>');
    expect(fertobotPage.html).toContain('Multilingual Indian voice and text agronomist');
    expect(fertobotPage.html).toContain('https://github.com/shivrajawat28/fertobot-voice-agent');
    expect(fertobotPage.html.toLowerCase()).not.toContain('quantitative financial');
    expect(fertobotPage.html.toLowerCase()).not.toContain('quant trading');

    const [sitemapRes, llmsRes] = await Promise.all([
      fetch(`${baseUrl}/sitemap.xml`),
      fetch(`${baseUrl}/llms.txt`),
    ]);
    const sitemapXml = await sitemapRes.text();
    const llmsText = await llmsRes.text();

    expect(sitemapXml).toContain(
      '<loc>https://shivportfolio.ai.studio/projects/fertobot-voice-agent</loc>'
    );
    expect(sitemapXml).not.toContain('ai-quant-trading-agent');

    expect(llmsText).toContain('FERTOBOT VOICE AGENT');
    expect(llmsText).toContain('smart-fertigation');
    expect(llmsText.toLowerCase()).not.toContain('quantitative trading');

    // Regression: even if prefetchedData still carries the legacy production slug before DB migration completes,
    // /projects/fertobot-voice-agent resolves HTTP 200 with canonical URL instead of 404.
    const unmigratedSample = await renderSeoHtmlDocument({
      templateHtml,
      pathname: '/projects/fertobot-voice-agent',
      db,
      prefetchedData: {
        about: {
          id: 'primary',
          name: 'Shiv Rajawat',
          professionalTitle: 'AI Engineer / Applied AI Engineer',
          secondaryPositioning: 'AI/ML Developer',
          education: 'B.Tech CSE (AI & ML)',
          college: 'ITS Engineering College',
          location: 'Greater Noida, India',
          email: 'itsshiv801@gmail.com',
          githubUrl: 'https://github.com/shivrajawat28',
          githubUsername: 'shivrajawat28',
          linkedinUrl: 'https://www.linkedin.com/in/shiv-rajawat-aiml/',
          heroTagline: 'Applied AI Engineer',
          aboutHeading: 'About me',
          shortBio: 'Applied AI Engineer',
          personalPhilosophy: 'Build',
          secondaryDescription: 'Exploring AI',
          portraitUrl: '/assets/aistudio/instapfp_8f4f4c4e.png',
          updatedAt: Date.now(),
        },
        projects: [
          {
            id: 'ai-quant-trading-agent',
            slug: 'ai-quant-trading-agent',
            title: 'Voice Agent',
            fullName: null,
            shortDescription: 'FertoBot AI Agronomist agricultural voice assistant.',
            fullDescription: 'FertoBot AI Agronomist agricultural voice engine.',
            category: 'Agentic AI',
            categoryLabel: 'AGENTIC AI',
            technologies: ['Python', 'Agentic AI', 'LLM'],
            coverImageUrl: '/src/assets/images/ai_compute_matrix_1794840813357.jpg',
            githubUrl: 'https://github.com/shivrajawat28/fertobot-voice-agent',
            liveUrl: 'https://fertobot-staging.onrender.com/',
            statusLabel: 'Voice & Agentic AI System',
            featured: true,
            projectDate: '2026',
            screenshots: [],
          },
        ],
        roadmap: [],
        curatedRepos: [],
        latestUpdatedAt: Date.now(),
      },
    });
    expect(unmigratedSample.status).toBe(200);
    expect(unmigratedSample.html).toContain(
      '<link rel="canonical" href="https://shivportfolio.ai.studio/projects/fertobot-voice-agent" />'
    );

    const directSitemap = buildSitemapXml('https://shivportfolio.ai.studio', {
      about: {
        id: 'primary',
        name: 'Shiv Rajawat',
        professionalTitle: 'AI Engineer / Applied AI Engineer',
        secondaryPositioning: 'AI/ML Developer',
        education: 'B.Tech CSE (AI & ML)',
        college: 'ITS Engineering College',
        location: 'Greater Noida, India',
        email: 'itsshiv801@gmail.com',
        githubUrl: 'https://github.com/shivrajawat28',
        githubUsername: 'shivrajawat28',
        linkedinUrl: 'https://www.linkedin.com/in/shiv-rajawat-aiml/',
        heroTagline: 'Applied AI Engineer',
        aboutHeading: 'About me',
        shortBio: 'Applied AI Engineer',
        personalPhilosophy: 'Build',
        secondaryDescription: 'Exploring AI',
        portraitUrl: '/assets/aistudio/instapfp_8f4f4c4e.png',
        updatedAt: Date.UTC(2026, 11, 17),
      },
      projects: [
        {
          id: 'ai-quant-trading-agent',
          slug: 'ai-quant-trading-agent',
          title: 'FERTOBOT VOICE AGENT',
          fullName: null,
          shortDescription: 'FertoBot AI Agronomist.',
          fullDescription: 'FertoBot AI Agronomist.',
          category: 'Agentic AI',
          categoryLabel: 'VOICE AI / AGENTIC AI',
          technologies: ['Python'],
          coverImageUrl: '/src/assets/images/ai_compute_matrix_1794840813357.jpg',
          githubUrl: 'https://github.com/shivrajawat28/fertobot-voice-agent',
          liveUrl: null,
          statusLabel: 'Voice & Agentic AI System',
          featured: true,
          projectDate: '2026',
          screenshots: [],
        },
      ],
      roadmap: [],
      curatedRepos: [],
      latestUpdatedAt: Date.UTC(2026, 11, 18),
      projectUpdatedAt: {
        'fertobot-voice-agent': Date.UTC(2026, 11, 18),
      },
    });
    expect(directSitemap).toContain(
      '<loc>https://shivportfolio.ai.studio/projects/fertobot-voice-agent</loc>'
    );
    expect(directSitemap).toContain('<lastmod>2026-12-18</lastmod>');
    expect(directSitemap).not.toContain('ai-quant-trading-agent');
  });
});

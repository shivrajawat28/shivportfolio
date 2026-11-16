import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import {
  ensureAdminFromEnv,
  initDatabase,
  seedInitialPortfolioData,
  type AppDatabase,
} from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { eq } from 'drizzle-orm';
import { createApiApp } from '../app.ts';

interface StartedServer {
  baseUrl: string;
  close: () => Promise<void>;
}

async function startServer(
  db: AppDatabase,
  disableRateLimit = true
): Promise<StartedServer> {
  const app = createApiApp({ db, disableRateLimit });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

function extractCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie') || '';
  return setCookie.split(';')[0] || '';
}

describe('Portfolio CMS & Security API', () => {
  let tempDir: string;
  let dbPath: string;
  let db: AppDatabase;
  let server: StartedServer;
  let cookieHeader = '';
  let csrfToken = '';

  const ADMIN_EMAIL = 'testadmin@example.com';
  const ADMIN_USERNAME = 'testadmin';
  const ADMIN_PASSWORD = 'StrongTestPassword123!';

  beforeAll(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'portfolio-cms-test-'));
    dbPath = path.join(tempDir, 'test.db');
    process.env.SESSION_SECRET = 'test-session-secret-for-vitest-only';
    process.env.ADMIN_EMAIL = ADMIN_EMAIL;
    process.env.ADMIN_USERNAME = ADMIN_USERNAME;
    process.env.ADMIN_PASSWORD = ADMIN_PASSWORD;
    process.env.STORAGE_PROVIDER = 'db';

    const initialized = initDatabase(dbPath);
    db = initialized.db;
    const created = await ensureAdminFromEnv(db);
    expect(created).toBe(true);

    server = await startServer(db, true);
  });

  afterAll(async () => {
    await server.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('seeds Shiv Rajawat profile with corrected github.com/shivrajawat28 and public portfolio data', async () => {
    const res = await fetch(`${server.baseUrl}/api/portfolio`);
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.about).toBeTruthy();
    expect(data.about.name).toBe('Shiv Rajawat');
    expect(data.about.githubUsername).toBe('shivrajawat28');
    expect(data.about.githubUrl).toBe('https://github.com/shivrajawat28');
    expect(data.about.linkedinUrl).toBe(
      'https://www.linkedin.com/in/shiv-rajawat-aiml/'
    );
    expect(Array.isArray(data.projects)).toBe(true);
    expect(data.projects.length).toBe(6);
    expect(Array.isArray(data.roadmap)).toBe(true);
    expect(data.roadmap.length).toBe(3);
  });

  it('does not expose any public registration endpoints', async () => {
    const r1 = await fetch(`${server.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'hacker@example.com', password: 'password123' }),
    });
    expect(r1.status).toBe(404);

    const r2 = await fetch(`${server.baseUrl}/api/admin/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'hacker@example.com', password: 'password123' }),
    });
    expect(r2.status).toBe(404);
  });

  it('blocks unauthenticated access to all protected admin endpoints', async () => {
    const protectedGets = [
      '/api/admin/overview',
      '/api/admin/projects',
      '/api/admin/about',
      '/api/admin/roadmap',
      '/api/admin/resumes',
      '/api/admin/messages',
      '/api/admin/settings',
    ];

    for (const endpoint of protectedGets) {
      const res = await fetch(`${server.baseUrl}${endpoint}`);
      expect(res.status).toBe(401);
    }

    const uploadRes = await fetch(`${server.baseUrl}/api/admin/upload/image`, {
      method: 'POST',
    });
    expect(uploadRes.status).toBe(401);
  });

  it('rejects invalid credentials and sets HTTP-only cookie + CSRF token on valid admin login', async () => {
    const badRes = await fetch(`${server.baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: ADMIN_EMAIL,
        password: 'WrongPassword999',
      }),
    });
    expect(badRes.status).toBe(401);

    const goodRes = await fetch(`${server.baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: ADMIN_EMAIL,
        password: ADMIN_PASSWORD,
      }),
    });
    expect(goodRes.status).toBe(200);
    const setCookieHeader = goodRes.headers.get('set-cookie') || '';
    expect(setCookieHeader).toContain('sr_admin_session=');
    expect(setCookieHeader.toLowerCase()).toContain('httponly');

    cookieHeader = extractCookie(goodRes);
    const body = await goodRes.json();
    expect(body.adminUser.email).toBe(ADMIN_EMAIL);
    expect(typeof body.csrfToken).toBe('string');
    csrfToken = body.csrfToken;
  });

  it('rejects state-changing admin requests missing CSRF token or with mismatched Origin', async () => {
    const noCsrf = await fetch(`${server.baseUrl}/api/admin/about`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
      },
      body: JSON.stringify({ shortBio: 'Unauthorized mutation' }),
    });
    expect(noCsrf.status).toBe(403);

    const badOrigin = await fetch(`${server.baseUrl}/api/admin/about`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
        Origin: 'https://evil-attacker.example',
      },
      body: JSON.stringify({ shortBio: 'Cross-origin mutation' }),
    });
    expect(badOrigin.status).toBe(403);
  });

  it('supports full Project CRUD and only shows published projects publicly', async () => {
    // Create unpublished draft project
    const createRes = await fetch(`${server.baseUrl}/api/admin/projects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        title: 'DRAFT AGENT BENCHMARK',
        shortDescription: 'Internal agent benchmark currently in draft state.',
        category: 'Agentic AI',
        technologies: ['Python', 'LangGraph'],
        isPublished: false,
      }),
    });
    expect(createRes.status).toBe(201);
    const { id: projectId } = await createRes.json();

    // Public portfolio must NOT include the draft project
    const pubBefore = await (await fetch(`${server.baseUrl}/api/portfolio`)).json();
    expect(
      pubBefore.projects.some((p: { id: string }) => p.id === projectId)
    ).toBe(false);

    // Publish project
    const publishRes = await fetch(
      `${server.baseUrl}/api/admin/projects/${projectId}/publish`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookieHeader,
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ isPublished: true }),
      }
    );
    expect(publishRes.status).toBe(200);

    // Update project title
    const updateRes = await fetch(
      `${server.baseUrl}/api/admin/projects/${projectId}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookieHeader,
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          title: 'PUBLISHED AGENT BENCHMARK',
          githubUrl: 'https://github.com/shivrajawat28/agent-benchmark',
        }),
      }
    );
    expect(updateRes.status).toBe(200);

    const pubAfter = await (await fetch(`${server.baseUrl}/api/portfolio`)).json();
    const publishedMatch = pubAfter.projects.find(
      (p: { id: string }) => p.id === projectId
    );
    expect(publishedMatch).toBeTruthy();
    expect(publishedMatch.title).toBe('PUBLISHED AGENT BENCHMARK');
    expect(publishedMatch.githubUrl).toBe(
      'https://github.com/shivrajawat28/agent-benchmark'
    );

    // Delete project
    const deleteRes = await fetch(
      `${server.baseUrl}/api/admin/projects/${projectId}`,
      {
        method: 'DELETE',
        headers: {
          Cookie: cookieHeader,
          'X-CSRF-Token': csrfToken,
        },
      }
    );
    expect(deleteRes.status).toBe(200);

    const pubFinal = await (await fetch(`${server.baseUrl}/api/portfolio`)).json();
    expect(
      pubFinal.projects.some((p: { id: string }) => p.id === projectId)
    ).toBe(false);
  });

  it('updates About content and Roadmap chapters dynamically', async () => {
    const aboutRes = await fetch(`${server.baseUrl}/api/admin/about`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        personalPhilosophy: 'Less talking. More building. Ship fast.',
      }),
    });
    expect(aboutRes.status).toBe(200);

    const chRes = await fetch(`${server.baseUrl}/api/admin/roadmap/chapters`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        title: 'EVALS & OBSERVABILITY',
        shortDescription: 'Measuring real-world LLM & agent reliability.',
        status: 'Upcoming',
        milestones: [{ title: 'Benchmark Harnesses' }],
      }),
    });
    expect(chRes.status).toBe(201);
    const { id: chapterId } = await chRes.json();

    const portfolio = await (await fetch(`${server.baseUrl}/api/portfolio`)).json();
    expect(portfolio.about.personalPhilosophy).toBe(
      'Less talking. More building. Ship fast.'
    );
    expect(
      portfolio.roadmap.some((c: { id: string }) => c.id === chapterId)
    ).toBe(true);

    // Cleanup roadmap chapter
    const delCh = await fetch(
      `${server.baseUrl}/api/admin/roadmap/chapters/${chapterId}`,
      {
        method: 'DELETE',
        headers: {
          Cookie: cookieHeader,
          'X-CSRF-Token': csrfToken,
        },
      }
    );
    expect(delCh.status).toBe(200);
  });

  it('validates image & PDF uploads and enforces published resume access rules', async () => {
    // Reject spoofed PNG (invalid magic bytes)
    const fakeImgForm = new FormData();
    fakeImgForm.append(
      'file',
      new Blob([Buffer.from('not a real png')], { type: 'image/png' }),
      'fake.png'
    );
    const badImgRes = await fetch(`${server.baseUrl}/api/admin/upload/image`, {
      method: 'POST',
      headers: {
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
      },
      body: fakeImgForm,
    });
    expect(badImgRes.status).toBe(400);

    // Accept valid PNG magic header
    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const goodImgForm = new FormData();
    goodImgForm.append(
      'file',
      new Blob([validPng], { type: 'image/png' }),
      'avatar.png'
    );
    const goodImgRes = await fetch(`${server.baseUrl}/api/admin/upload/image`, {
      method: 'POST',
      headers: {
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
      },
      body: goodImgForm,
    });
    expect(goodImgRes.status).toBe(201);
    const imgJson = await goodImgRes.json();
    expect(imgJson.url).toMatch(/^\/api\/assets\/public\//);

    const fetchedImg = await fetch(`${server.baseUrl}${imgJson.url}`);
    expect(fetchedImg.status).toBe(200);
    expect(fetchedImg.headers.get('content-type')).toBe('image/png');

    // Create unpublished resume role
    const roleRes = await fetch(`${server.baseUrl}/api/admin/resumes/roles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        roleName: 'AI ENGINEER',
        shortDescription: 'Applied AI, LLM systems, and agent orchestration',
        isPublished: false,
      }),
    });
    expect(roleRes.status).toBe(201);
    const { id: roleId } = await roleRes.json();

    // Reject invalid PDF
    const fakePdfForm = new FormData();
    fakePdfForm.append(
      'file',
      new Blob([Buffer.from('<html>not pdf</html>')], { type: 'application/pdf' }),
      'resume.pdf'
    );
    const badPdfRes = await fetch(
      `${server.baseUrl}/api/admin/resumes/roles/${roleId}/upload`,
      {
        method: 'POST',
        headers: {
          Cookie: cookieHeader,
          'X-CSRF-Token': csrfToken,
        },
        body: fakePdfForm,
      }
    );
    expect(badPdfRes.status).toBe(400);

    // Upload valid PDF
    const validPdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF');
    const goodPdfForm = new FormData();
    goodPdfForm.append(
      'file',
      new Blob([validPdfBytes], { type: 'application/pdf' }),
      'Shiv_Rajawat_AI_Engineer.pdf'
    );
    const goodPdfRes = await fetch(
      `${server.baseUrl}/api/admin/resumes/roles/${roleId}/upload`,
      {
        method: 'POST',
        headers: {
          Cookie: cookieHeader,
          'X-CSRF-Token': csrfToken,
        },
        body: goodPdfForm,
      }
    );
    expect(goodPdfRes.status).toBe(201);
    const { fileId } = await goodPdfRes.json();

    // Unpublished role must NOT appear publicly or serve publicly
    const pubResumesBefore = await (
      await fetch(`${server.baseUrl}/api/resumes`)
    ).json();
    expect(pubResumesBefore.roles.length).toBe(0);

    const blockedFileRes = await fetch(
      `${server.baseUrl}/api/resumes/${roleId}/file`
    );
    expect(blockedFileRes.status).toBe(404);

    // Admin preview works only when authenticated
    const unauthPreview = await fetch(
      `${server.baseUrl}/api/admin/resumes/files/${fileId}/preview`
    );
    expect(unauthPreview.status).toBe(401);

    const authPreview = await fetch(
      `${server.baseUrl}/api/admin/resumes/files/${fileId}/preview`,
      { headers: { Cookie: cookieHeader } }
    );
    expect(authPreview.status).toBe(200);
    expect(authPreview.headers.get('content-type')).toBe('application/pdf');

    // Publish role -> now visible publicly and downloadable
    const pubToggle = await fetch(
      `${server.baseUrl}/api/admin/resumes/roles/${roleId}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookieHeader,
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ isPublished: true }),
      }
    );
    expect(pubToggle.status).toBe(200);

    const pubResumesAfter = await (
      await fetch(`${server.baseUrl}/api/resumes`)
    ).json();
    expect(pubResumesAfter.roles.length).toBe(1);
    expect(pubResumesAfter.roles[0].roleName).toBe('AI ENGINEER');

    const viewRes = await fetch(`${server.baseUrl}/api/resumes/${roleId}/file`);
    expect(viewRes.status).toBe(200);
    expect(viewRes.headers.get('content-type')).toBe('application/pdf');
    expect(viewRes.headers.get('content-disposition')).toContain('inline;');

    const dlRes = await fetch(
      `${server.baseUrl}/api/resumes/${roleId}/file?download=1`
    );
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get('content-disposition')).toContain('attachment;');
  });

  it('persists valid public contact messages, blocks honeypot spam, and supports admin inbox triage', async () => {
    // Invalid email rejected
    const badContact = await fetch(`${server.baseUrl}/api/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Ada Lovelace',
        email: 'not-an-email',
        message: 'Hello Shiv, let us build something together.',
      }),
    });
    expect(badContact.status).toBe(400);

    // Honeypot bot rejected
    const botContact = await fetch(`${server.baseUrl}/api/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Spam Bot',
        email: 'bot@spam.example',
        message: 'Buy cheap backlinks right now please!',
        website: 'http://spam.example',
      }),
    });
    expect(botContact.status).toBe(400);

    // Valid contact submission
    const goodContact = await fetch(`${server.baseUrl}/api/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Recruiter One',
        email: 'recruiter@ai-lab.example',
        organization: 'Applied AI Lab',
        subject: 'AI Engineer Opportunity',
        message: 'We reviewed your SAATHI project and would like to chat.',
      }),
    });
    expect(goodContact.status).toBe(201);
    const { id: msgId } = await goodContact.json();

    // Admin can retrieve, filter, mark read, and delete
    const inboxRes = await fetch(
      `${server.baseUrl}/api/admin/messages?status=unread&q=SAATHI`,
      { headers: { Cookie: cookieHeader } }
    );
    expect(inboxRes.status).toBe(200);
    const inboxData = await inboxRes.json();
    expect(inboxData.messages.some((m: { id: string }) => m.id === msgId)).toBe(
      true
    );

    const markReadRes = await fetch(
      `${server.baseUrl}/api/admin/messages/${msgId}/read`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookieHeader,
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ isRead: true }),
      }
    );
    expect(markReadRes.status).toBe(200);
    expect((await markReadRes.json()).isRead).toBe(true);

    const delMsgRes = await fetch(
      `${server.baseUrl}/api/admin/messages/${msgId}`,
      {
        method: 'DELETE',
        headers: {
          Cookie: cookieHeader,
          'X-CSRF-Token': csrfToken,
        },
      }
    );
    expect(delMsgRes.status).toBe(200);
  });

  it('enforces login rate limiting and invalidates session on logout', async () => {
    // Rate-limited server check
    const limitedServer = await startServer(db, false);
    try {
      for (let i = 0; i < 5; i++) {
        const res = await fetch(`${limitedServer.baseUrl}/api/admin/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: ADMIN_EMAIL,
            password: 'WrongPasswordAttempt',
          }),
        });
        expect(res.status).toBe(401);
      }

      const sixthRes = await fetch(
        `${limitedServer.baseUrl}/api/admin/auth/login`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            identifier: ADMIN_EMAIL,
            password: ADMIN_PASSWORD,
          }),
        }
      );
      expect(sixthRes.status).toBe(429);
      expect(sixthRes.headers.get('retry-after')).toBeTruthy();
    } finally {
      await limitedServer.close();
    }

    // Logout invalidates the current session
    const logoutRes = await fetch(`${server.baseUrl}/api/admin/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
      },
    });
    expect(logoutRes.status).toBe(200);

    const postLogoutOverview = await fetch(
      `${server.baseUrl}/api/admin/overview`,
      { headers: { Cookie: cookieHeader } }
    );
    expect(postLogoutOverview.status).toBe(401);
  });

  it('populates admin GET endpoints with all seeded content, sets iframe-compatible HTTPS cookies, and seeds idempotently without overwriting edits', async () => {
    // Login simulating Cloud Run HTTPS proxy (X-Forwarded-Proto: https)
    const httpsLogin = await fetch(`${server.baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-Proto': 'https',
      },
      body: JSON.stringify({
        identifier: ADMIN_EMAIL,
        password: ADMIN_PASSWORD,
      }),
    });
    expect(httpsLogin.status).toBe(200);
    const rawSetCookie = httpsLogin.headers.get('set-cookie') || '';
    expect(rawSetCookie.toLowerCase()).toContain('samesite=none');
    expect(rawSetCookie.toLowerCase()).toContain('secure');
    expect(rawSetCookie.toLowerCase()).toContain('partitioned');
    expect(rawSetCookie.toLowerCase()).toContain('httponly');

    const freshCookie = extractCookie(httpsLogin);
    const loginJson = await httpsLogin.json();
    const freshCsrf = loginJson.csrfToken as string;

    // Verify Admin GET endpoints return existing portfolio content immediately
    const [projectsRes, aboutRes, roadmapRes] = await Promise.all([
      fetch(`${server.baseUrl}/api/admin/projects`, {
        headers: { Cookie: freshCookie },
      }),
      fetch(`${server.baseUrl}/api/admin/about`, {
        headers: { Cookie: freshCookie },
      }),
      fetch(`${server.baseUrl}/api/admin/roadmap`, {
        headers: { Cookie: freshCookie },
      }),
    ]);

    expect(projectsRes.status).toBe(200);
    expect(aboutRes.status).toBe(200);
    expect(roadmapRes.status).toBe(200);

    const projectsBody = await projectsRes.json();
    expect(projectsBody.projects.length).toBe(6);
    expect(
      projectsBody.projects.map((p: { title: string }) => p.title)
    ).toEqual([
      'SAATHI',
      'URESPHERE',
      'CURAGENNIE',
      'AI QUANT TRADING AGENT',
      'HEART DISEASE PREDICTOR',
      'HOUSE PRICE PREDICTION',
    ]);

    const aboutBody = await aboutRes.json();
    expect(aboutBody.about).toBeTruthy();
    expect(aboutBody.about.aboutHeading).toBe('About me');
    expect(aboutBody.about.college).toBe('ITS Engineering College, Greater Noida.');
    expect(aboutBody.about.location).toBe('Greater Noida, Uttar Pradesh, India.');

    const roadmapBody = await roadmapRes.json();
    expect(roadmapBody.chapters.length).toBe(3);
    expect(roadmapBody.chapters[0].title).toBe('FOUNDATIONS');
    expect(roadmapBody.chapters[1].title).toBe('INTELLIGENT SYSTEMS');
    expect(roadmapBody.chapters[2].title).toBe("WHAT'S NEXT");

    // Edit About & one project via admin API, then remove one project and re-run seeding
    const customPhilosophy = 'Custom user-edited philosophy that must persist.';
    await fetch(`${server.baseUrl}/api/admin/about`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: freshCookie,
        'X-CSRF-Token': freshCsrf,
      },
      body: JSON.stringify({ personalPhilosophy: customPhilosophy }),
    });

    await fetch(`${server.baseUrl}/api/admin/projects/saathi`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: freshCookie,
        'X-CSRF-Token': freshCsrf,
      },
      body: JSON.stringify({ statusLabel: 'User Edited Status' }),
    });

    // Simulate one missing seeded project while keeping 5 others intact
    db.delete(schema.projects)
      .where(eq(schema.projects.id, 'house-price-prediction'))
      .run();

    // Re-running seedInitialPortfolioData restores missing project without overwriting user edits or duplicating existing items
    seedInitialPortfolioData(db);

    const afterRes = await fetch(`${server.baseUrl}/api/admin/projects`, {
      headers: { Cookie: freshCookie },
    });
    const afterProjects = (await afterRes.json()).projects;
    expect(afterProjects.length).toBe(6);
    const saathi = afterProjects.find((p: { id: string }) => p.id === 'saathi');
    expect(saathi.statusLabel).toBe('User Edited Status');

    const aboutAfter = await (
      await fetch(`${server.baseUrl}/api/admin/about`, {
        headers: { Cookie: freshCookie },
      })
    ).json();
    expect(aboutAfter.about.personalPhilosophy).toBe(customPhilosophy);
  });
});

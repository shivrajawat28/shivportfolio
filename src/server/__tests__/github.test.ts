import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { ensureAdminFromEnv, type AppDatabase } from '../../db/index.ts';
import { createApiApp } from '../app.ts';
import {
  createIsolatedPgDatabase,
  type IsolatedPgTestContext,
} from './pgTestHelper.ts';

interface MockGitHubRepo {
  id: number;
  name: string;
  full_name: string;
  html_url: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  forks_count: number;
  archived: boolean;
  visibility: string;
  private: boolean;
  updated_at: string;
  owner: { login: string };
}

function makeMockRepo(id: number, overrides: Partial<MockGitHubRepo> = {}): MockGitHubRepo {
  const name = overrides.name || `ai-repo-${String(id).padStart(3, '0')}`;
  return {
    id,
    name,
    full_name: `shivrajawat28/${name}`,
    html_url: `https://github.com/shivrajawat28/${name}`,
    description: `Repository ${name} description`,
    language: id % 2 === 0 ? 'Python' : 'TypeScript',
    stargazers_count: id % 10,
    forks_count: id % 3,
    archived: false,
    visibility: 'public',
    private: false,
    updated_at: new Date(Date.UTC(2026, 10, 16) - id * 3600_000).toISOString(),
    owner: { login: 'shivrajawat28' },
    ...overrides,
  };
}

function extractCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie') || '';
  return setCookie.split(';')[0] || '';
}

describe('GitHub Repository Manager & Curated Showcase API (Cloud SQL PostgreSQL)', () => {
  let pgCtx: IsolatedPgTestContext;
  let db: AppDatabase;
  let baseUrl: string;
  let server: http.Server;
  let prevEnv: Record<string, string | undefined>;
  let cookieHeader = '';
  let csrfToken = '';

  let mockRepos: MockGitHubRepo[] = [];
  let simulateRateLimit = false;
  let simulateGitHub403Message: string | null = null;
  const requestedUrls: string[] = [];
  let capturedAuthHeader: string | null = null;

  const mockFetchImpl: typeof fetch = async (input, init) => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    requestedUrls.push(urlStr);

    const headers = new Headers(init?.headers);
    capturedAuthHeader = headers.get('Authorization');

    if (simulateRateLimit) {
      return new Response(
        JSON.stringify({ message: 'API rate limit exceeded' }),
        {
          status: 403,
          headers: {
            'Content-Type': 'application/json',
            'x-ratelimit-remaining': '0',
            'x-ratelimit-reset': String(Math.floor((Date.now() + 600_000) / 1000)),
          },
        }
      );
    }

    if (simulateGitHub403Message) {
      return new Response(
        JSON.stringify({ message: simulateGitHub403Message }),
        {
          status: 403,
          headers: {
            'Content-Type': 'application/json',
            'x-ratelimit-remaining': '42',
          },
        }
      );
    }

    const parsed = new URL(urlStr);
    const page = Number(parsed.searchParams.get('page') || '1');
    const perPage = Number(parsed.searchParams.get('per_page') || '100');
    const start = (page - 1) * perPage;
    const slice = mockRepos.slice(start, start + perPage);
    const hasNext = start + perPage < mockRepos.length;

    const responseHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (hasNext) {
      responseHeaders.Link = `<https://api.github.com/users/shivrajawat28/repos?per_page=${perPage}&page=${page + 1}>; rel="next"`;
    }

    return new Response(JSON.stringify(slice), {
      status: 200,
      headers: responseHeaders,
    });
  };

  beforeAll(async () => {
    prevEnv = {
      SESSION_SECRET: process.env.SESSION_SECRET,
      ADMIN_EMAIL: process.env.ADMIN_EMAIL,
      ADMIN_USERNAME: process.env.ADMIN_USERNAME,
      ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
      GITHUB_TOKEN: process.env.GITHUB_TOKEN,
    };

    process.env.SESSION_SECRET = 'test-session-secret-github-manager';
    process.env.ADMIN_EMAIL = 'ghadmin@example.com';
    process.env.ADMIN_USERNAME = 'ghadmin';
    process.env.ADMIN_PASSWORD = 'StrongTestPassword123!';
    process.env.GITHUB_TOKEN = 'ghp_test_server_only_secret_token';

    mockRepos = Array.from({ length: 115 }, (_, idx) => makeMockRepo(idx + 1));

    pgCtx = await createIsolatedPgDatabase('github');
    db = pgCtx.db;
    await ensureAdminFromEnv(db);

    const app = createApiApp({
      db,
      disableRateLimit: true,
      fetchImpl: mockFetchImpl,
    });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;

    const loginRes = await fetch(`${baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: 'ghadmin@example.com',
        password: 'StrongTestPassword123!',
      }),
    });
    expect(loginRes.status).toBe(200);
    cookieHeader = extractCookie(loginRes);
    const loginBody = await loginRes.json();
    csrfToken = loginBody.csrfToken;
  }, 30000);

  afterAll(async () => {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    if (server) {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    }
    await pgCtx?.cleanup();
  }, 30000);

  it('blocks unauthorized users from all GitHub Manager endpoints', async () => {
    const r1 = await fetch(`${baseUrl}/api/admin/github/repos`);
    expect(r1.status).toBe(401);

    const r2 = await fetch(`${baseUrl}/api/admin/github/refresh`, { method: 'POST' });
    expect(r2.status).toBe(401);

    const r3 = await fetch(`${baseUrl}/api/admin/github/selections`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ selections: [] }),
    });
    expect(r3.status).toBe(401);

    const r4 = await fetch(`${baseUrl}/api/admin/github/order`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: [] }),
    });
    expect(r4.status).toBe(401);
  });

  it('returns empty public showcase when zero repositories are selected', async () => {
    const res = await fetch(`${baseUrl}/api/github/repos`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.username).toBe('shivrajawat28');
    expect(body.profileUrl).toBe('https://github.com/shivrajawat28');
    expect(body.repos).toEqual([]);
  });

  it('fetches all 115 repositories using GitHub pagination for shivrajawat28 and keeps GITHUB_TOKEN server-side', async () => {
    requestedUrls.length = 0;
    const res = await fetch(`${baseUrl}/api/admin/github/repos`, {
      headers: { Cookie: cookieHeader },
    });
    expect(res.status).toBe(200);
    const body = await res.json();

    expect(body.status.ok).toBe(true);
    expect(body.status.username).toBe('shivrajawat28');
    expect(body.status.pagesFetched).toBe(2);
    expect(body.status.totalFetched).toBe(115);
    expect(body.repos.length).toBe(115);

    expect(requestedUrls.length).toBe(2);
    expect(requestedUrls[0]).toContain('/users/shivrajawat28/repos');
    expect(requestedUrls[0]).toContain('page=1');
    expect(requestedUrls[1]).toContain('page=2');

    expect(capturedAuthHeader).toBe('Bearer ghp_test_server_only_secret_token');
    expect(JSON.stringify(body)).not.toContain('ghp_test_server_only_secret_token');

    expect(body.repos.every((r: { isSelected: boolean }) => r.isSelected === false)).toBe(true);
  });

  it('rejects unverified repository IDs and arbitrary external URLs server-side', async () => {
    const badRes = await fetch(`${baseUrl}/api/admin/github/selections`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        selections: [
          {
            githubRepoId: 99999999,
            repositoryUrl: 'https://evil-phishing.example/repo',
            isSelected: true,
            displayOrder: 0,
          },
        ],
      }),
    });
    expect(badRes.status).toBe(400);
  });

  it('persists selections, custom descriptions, featured status, ordering, and reflects them publicly', async () => {
    const saveRes = await fetch(`${baseUrl}/api/admin/github/selections`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        selections: [
          {
            githubRepoId: 12,
            repositoryUrl: 'https://evil-override-ignored.example',
            isSelected: true,
            isVisible: true,
            isFeatured: true,
            displayOrder: 0,
            descriptionOverride: 'Curated custom summary for Repo 12.',
          },
          {
            githubRepoId: 5,
            isSelected: true,
            isVisible: true,
            isFeatured: false,
            displayOrder: 1,
            descriptionOverride: null,
          },
          {
            githubRepoId: 8,
            isSelected: true,
            isVisible: false,
            isFeatured: false,
            displayOrder: 2,
          },
        ],
      }),
    });
    expect(saveRes.status).toBe(200);

    const adminReload = await (
      await fetch(`${baseUrl}/api/admin/github/repos`, {
        headers: { Cookie: cookieHeader },
      })
    ).json();
    const selectedAdmin = adminReload.repos.filter(
      (r: { isSelected: boolean }) => r.isSelected
    );
    expect(selectedAdmin.map((r: { githubRepoId: number }) => r.githubRepoId)).toEqual([
      12, 5, 8,
    ]);
    expect(selectedAdmin[0].repositoryUrl).toBe(
      'https://github.com/shivrajawat28/ai-repo-012'
    );

    const pubRes = await fetch(`${baseUrl}/api/github/repos`);
    expect(pubRes.status).toBe(200);
    const pubBody = await pubRes.json();
    expect(pubBody.repos.map((r: { id: number }) => r.id)).toEqual([12, 5]);
    expect(pubBody.repos[0].description).toBe('Curated custom summary for Repo 12.');
    expect(pubBody.repos[0].isFeatured).toBe(true);
    expect(pubBody.repos[0].html_url).toBe('https://github.com/shivrajawat28/ai-repo-012');

    const orderRes = await fetch(`${baseUrl}/api/admin/github/order`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        items: [
          { githubRepoId: 5, displayOrder: 0, isFeatured: true },
          { githubRepoId: 12, displayOrder: 1, isFeatured: false },
          { githubRepoId: 8, displayOrder: 2, isVisible: true },
        ],
      }),
    });
    expect(orderRes.status).toBe(200);

    const pubReordered = await (await fetch(`${baseUrl}/api/github/repos`)).json();
    expect(pubReordered.repos.map((r: { id: number }) => r.id)).toEqual([5, 12, 8]);
  });

  it('adds newly created GitHub repo on refresh as unselected without resetting existing selections', async () => {
    mockRepos.unshift(
      makeMockRepo(200, {
        name: 'brand-new-agentic-engine',
        description: 'Newly created repository',
        language: 'Python',
      })
    );

    const refreshRes = await fetch(`${baseUrl}/api/admin/github/refresh`, {
      method: 'POST',
      headers: {
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
      },
    });
    expect(refreshRes.status).toBe(200);
    const body = await refreshRes.json();
    expect(body.status.totalFetched).toBe(116);

    const newRepo = body.repos.find(
      (r: { githubRepoId: number }) => r.githubRepoId === 200
    );
    expect(newRepo).toBeTruthy();
    expect(newRepo.repositoryName).toBe('brand-new-agentic-engine');
    expect(newRepo.isSelected).toBe(false);

    const selectedIds = body.repos
      .filter((r: { isSelected: boolean }) => r.isSelected)
      .map((r: { githubRepoId: number }) => r.githubRepoId);
    expect(selectedIds).toEqual([5, 12, 8]);
  });

  it('preserves saved selections on GitHub API rate limit and excludes deleted repos safely', async () => {
    simulateRateLimit = true;
    const rateLimitedAdmin = await fetch(`${baseUrl}/api/admin/github/refresh`, {
      method: 'POST',
      headers: {
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
      },
    });
    expect(rateLimitedAdmin.status).toBe(200);
    const limitedBody = await rateLimitedAdmin.json();
    expect(limitedBody.status.ok).toBe(false);
    expect(limitedBody.status.rateLimited).toBe(true);
    expect(limitedBody.repos.filter((r: { isSelected: boolean }) => r.isSelected).length).toBe(3);

    const pubDuringOutage = await (await fetch(`${baseUrl}/api/github/repos`)).json();
    expect(pubDuringOutage.repos.map((r: { id: number }) => r.id)).toEqual([5, 12, 8]);

    simulateRateLimit = false;
    mockRepos = mockRepos.filter((r) => r.id !== 8);
    await fetch(`${baseUrl}/api/admin/github/refresh`, {
      method: 'POST',
      headers: {
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
      },
    });

    const pubAfterDeletion = await (await fetch(`${baseUrl}/api/github/repos`)).json();
    expect(pubAfterDeletion.repos.map((r: { id: number }) => r.id)).toEqual([5, 12]);

    await fetch(`${baseUrl}/api/admin/github/selections`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ selections: [] }),
    });
    const pubCleared = await (await fetch(`${baseUrl}/api/github/repos`)).json();
    expect(pubCleared.repos).toEqual([]);
  });

  it('rejects invalid or missing CSRF token, cross-origin requests, invalid sessions, and malformed payloads with structured error codes', async () => {
    const missingCsrfRes = await fetch(`${baseUrl}/api/admin/github/selections`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
      },
      body: JSON.stringify({ selections: [] }),
    });
    expect(missingCsrfRes.status).toBe(403);
    const missingCsrfBody = await missingCsrfRes.json();
    expect(missingCsrfBody.code).toBe('CSRF_INVALID');

    const wrongCsrfRes = await fetch(`${baseUrl}/api/admin/github/selections`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': 'forged-csrf-token',
      },
      body: JSON.stringify({ selections: [] }),
    });
    expect(wrongCsrfRes.status).toBe(403);
    expect((await wrongCsrfRes.json()).code).toBe('CSRF_INVALID');

    const sendRaw = (
      method: string,
      reqPath: string,
      headers: Record<string, string>,
      bodyObj?: unknown
    ) =>
      new Promise<{ status: number; body: Record<string, unknown> }>((resolve, reject) => {
        const parsed = new URL(baseUrl);
        const payload = bodyObj !== undefined ? JSON.stringify(bodyObj) : '';
        const req = http.request(
          {
            hostname: parsed.hostname,
            port: Number(parsed.port),
            path: reqPath,
            method,
            headers: {
              'Content-Type': 'application/json',
              'Content-Length': String(Buffer.byteLength(payload)),
              ...headers,
            },
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (chunk) => chunks.push(chunk));
            res.on('end', () => {
              const text = Buffer.concat(chunks).toString('utf8');
              resolve({
                status: res.statusCode || 0,
                body: JSON.parse(text || '{}') as Record<string, unknown>,
              });
            });
          }
        );
        req.on('error', reject);
        if (payload) req.write(payload);
        req.end();
      });

    const evilOriginRes = await sendRaw(
      'PUT',
      '/api/admin/github/selections',
      {
        Host: 'localhost:3000',
        'X-Forwarded-Host': 'ais-dev-test.asia-southeast1.run.app',
        Origin: 'https://evil-attacker.example',
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
      },
      { selections: [] }
    );
    expect(evilOriginRes.status).toBe(403);
    expect(evilOriginRes.body.code).toBe('ORIGIN_MISMATCH');

    const badCookieRes = await fetch(`${baseUrl}/api/admin/github/selections`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: 'sr_admin_session=invalid_session_cookie_value',
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ selections: [] }),
    });
    expect(badCookieRes.status).toBe(401);
    expect((await badCookieRes.json()).code).toBe('SESSION_EXPIRED');

    const badSchemaRes = await fetch(`${baseUrl}/api/admin/github/selections`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        selections: [{ githubRepoId: 1, isSelected: 'yes' }],
      }),
    });
    expect(badSchemaRes.status).toBe(400);
    expect((await badSchemaRes.json()).code).toBe('INVALID_REPO_SELECTION');
  });

  it('saves 8 selections behind Cloud Run/nginx proxy headers without redundant GitHub API requests and survives GitHub 403 outages', async () => {
    const initialLoad = await fetch(`${baseUrl}/api/admin/github/repos`, {
      headers: { Cookie: cookieHeader },
    });
    expect(initialLoad.status).toBe(200);

    simulateRateLimit = true;
    requestedUrls.length = 0;

    const sendRaw = (
      method: string,
      reqPath: string,
      headers: Record<string, string>,
      bodyObj?: unknown
    ) =>
      new Promise<{ status: number; body: Record<string, unknown> }>((resolve, reject) => {
        const parsed = new URL(baseUrl);
        const payload = bodyObj !== undefined ? JSON.stringify(bodyObj) : '';
        const req = http.request(
          {
            hostname: parsed.hostname,
            port: Number(parsed.port),
            path: reqPath,
            method,
            headers: {
              'Content-Type': 'application/json',
              'Content-Length': String(Buffer.byteLength(payload)),
              ...headers,
            },
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (chunk) => chunks.push(chunk));
            res.on('end', () => {
              const text = Buffer.concat(chunks).toString('utf8');
              resolve({
                status: res.statusCode || 0,
                body: JSON.parse(text || '{}') as Record<string, unknown>,
              });
            });
          }
        );
        req.on('error', reject);
        if (payload) req.write(payload);
        req.end();
      });

    const eightIds = [10, 2, 15, 7, 21, 3, 18, 9];
    const selectionsPayload = eightIds.map((id, idx) => ({
      githubRepoId: id,
      isSelected: true,
      isVisible: idx !== 6,
      isFeatured: idx < 2,
      displayOrder: idx,
      descriptionOverride: idx === 0 ? 'Top curated proxy-saved repo' : null,
    }));

    const proxySave = await sendRaw(
      'PUT',
      '/api/admin/github/selections',
      {
        Host: 'localhost:3000',
        'X-Forwarded-Host': 'custom-forwarded-proxy.example',
        Origin: 'https://custom-forwarded-proxy.example',
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
      },
      { selections: selectionsPayload }
    );

    expect(proxySave.status).toBe(200);
    expect(requestedUrls.length).toBe(0);

    const pubAfterSave = await (await fetch(`${baseUrl}/api/github/repos`)).json();
    expect(pubAfterSave.repos.map((r: { id: number }) => r.id)).toEqual([
      10, 2, 15, 7, 21, 3, 9,
    ]);
    expect(pubAfterSave.repos[0].description).toBe('Top curated proxy-saved repo');
    expect(pubAfterSave.repos[0].isFeatured).toBe(true);
    expect(pubAfterSave.repos[2].isFeatured).toBe(false);

    simulateRateLimit = false;
    const reloadAfterSave = await (
      await fetch(`${baseUrl}/api/admin/github/repos`, {
        headers: { Cookie: cookieHeader },
      })
    ).json();
    expect(
      reloadAfterSave.repos
        .filter((r: { isSelected: boolean }) => r.isSelected)
        .map((r: { githubRepoId: number }) => r.githubRepoId)
    ).toEqual(eightIds);

    simulateGitHub403Message = 'Resource not accessible by integration';
    const refreshNonRateLimit = await fetch(`${baseUrl}/api/admin/github/refresh`, {
      method: 'POST',
      headers: {
        Cookie: cookieHeader,
        'X-CSRF-Token': csrfToken,
      },
    });
    expect(refreshNonRateLimit.status).toBe(200);
    const refreshBody = await refreshNonRateLimit.json();
    expect(refreshBody.status.ok).toBe(false);
    expect(refreshBody.status.rateLimited).toBe(false);
    expect(refreshBody.status.error).toContain('Resource not accessible by integration');

    const persistedSelected = refreshBody.repos.filter(
      (r: { isSelected: boolean }) => r.isSelected
    );
    expect(persistedSelected.map((r: { githubRepoId: number }) => r.githubRepoId)).toEqual(
      eightIds
    );
    expect(persistedSelected.filter((r: { isVisible: boolean }) => r.isVisible).length).toBe(7);

    simulateGitHub403Message = null;
  });
});

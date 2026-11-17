import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  ensureAdminFromEnv,
  seedInitialPortfolioDataIfEmpty,
} from '../../db/index.ts';
import { createApiApp } from '../app.ts';
import {
  createIsolatedPgDatabase,
  type IsolatedPgTestContext,
} from './pgTestHelper.ts';

function extractCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie') || '';
  return setCookie.split(';')[0] || '';
}

async function bootAppServer(pgCtx: IsolatedPgTestContext) {
  const conn = pgCtx.openFreshConnection();
  await seedInitialPortfolioDataIfEmpty(conn.db);
  await ensureAdminFromEnv(conn.db);
  const app = createApiApp({ db: conn.db, disableRateLimit: true });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  return {
    db: conn.db,
    baseUrl: `http://127.0.0.1:${address.port}`,
    shutdown: async () => {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
      await conn.close();
    },
  };
}

describe('Admin CMS Data & Image Persistence Across Restarts and Cold Connections (Cloud SQL PostgreSQL)', () => {
  let pgCtx: IsolatedPgTestContext;
  let prevEnv: Record<string, string | undefined>;

  const ADMIN_EMAIL = 'persist-admin@example.com';
  const ADMIN_USERNAME = 'persistadmin';
  const ADMIN_PASSWORD = 'PersistentStrongPassword123!';

  const coverPngBytes = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from('PERSISTENT_COVER_IMAGE_BINARY_PAYLOAD_V1'),
  ]);
  const shot1JpgBytes = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]),
    Buffer.from('PERSISTENT_SCREENSHOT_1_JPEG_PAYLOAD_V1'),
  ]);
  const shot2WebpBytes = Buffer.concat([
    Buffer.from('RIFF'),
    Buffer.from([0x24, 0x00, 0x00, 0x00]),
    Buffer.from('WEBP'),
    Buffer.from('PERSISTENT_SCREENSHOT_2_WEBP_PAYLOAD_V1'),
  ]);

  beforeAll(async () => {
    prevEnv = {
      SESSION_SECRET: process.env.SESSION_SECRET,
      ADMIN_EMAIL: process.env.ADMIN_EMAIL,
      ADMIN_USERNAME: process.env.ADMIN_USERNAME,
      ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
      STORAGE_PROVIDER: process.env.STORAGE_PROVIDER,
    };

    process.env.SESSION_SECRET = 'persistent-test-session-secret-32chars!';
    process.env.ADMIN_EMAIL = ADMIN_EMAIL;
    process.env.ADMIN_USERNAME = ADMIN_USERNAME;
    process.env.ADMIN_PASSWORD = ADMIN_PASSWORD;
    process.env.STORAGE_PROVIDER = 'db';

    pgCtx = await createIsolatedPgDatabase('persist');
  }, 30000);

  afterAll(async () => {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await pgCtx?.cleanup();
  }, 30000);

  it('persists newly added project, edited title/description, and uploaded cover + screenshots across backend restarts and fresh SQL pool connections', async () => {
    // -----------------------------------------
    // INSTANCE 1: Create project, upload images, edit title & description
    // -----------------------------------------
    const srv1 = await bootAppServer(pgCtx);

    const loginRes = await fetch(`${srv1.baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: ADMIN_EMAIL,
        password: ADMIN_PASSWORD,
      }),
    });
    expect(loginRes.status).toBe(200);
    const cookie = extractCookie(loginRes);
    const { csrfToken } = (await loginRes.json()) as { csrfToken: string };

    // Upload cover PNG
    const coverForm = new FormData();
    coverForm.append(
      'file',
      new Blob([coverPngBytes], { type: 'image/png' }),
      'cover-art.png'
    );
    const coverUploadRes = await fetch(`${srv1.baseUrl}/api/admin/upload/image`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: coverForm,
    });
    expect(coverUploadRes.status).toBe(201);
    const coverUpload = (await coverUploadRes.json()) as {
      url: string;
      storageKey: string;
      storageProvider: string;
    };
    expect(coverUpload.storageProvider).toBe('db');
    expect(coverUpload.url).toMatch(/^\/api\/assets\/public\//);

    // Upload screenshot 1 (JPEG) & screenshot 2 (WebP)
    const shot1Form = new FormData();
    shot1Form.append(
      'file',
      new Blob([shot1JpgBytes], { type: 'image/jpeg' }),
      'arch-view.jpg'
    );
    const shot1Res = await fetch(`${srv1.baseUrl}/api/admin/upload/image`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: shot1Form,
    });
    expect(shot1Res.status).toBe(201);
    const shot1Upload = (await shot1Res.json()) as { url: string };

    const shot2Form = new FormData();
    shot2Form.append(
      'file',
      new Blob([shot2WebpBytes], { type: 'image/webp' }),
      'metrics-view.webp'
    );
    const shot2Res = await fetch(`${srv1.baseUrl}/api/admin/upload/image`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrfToken },
      body: shot2Form,
    });
    expect(shot2Res.status).toBe(201);
    const shot2Upload = (await shot2Res.json()) as { url: string };

    // Create new project via Admin CMS
    const createRes = await fetch(`${srv1.baseUrl}/api/admin/projects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        title: 'INITIAL PERSISTENCE PROJECT',
        shortDescription: 'Initial short description before edit.',
        fullDescription: 'Initial full description before edit.',
        category: 'Generative AI',
        technologies: ['Python', 'FastAPI', 'PostgreSQL'],
        coverImageUrl: coverUpload.url,
        statusLabel: 'Production Build',
        featured: true,
        isPublished: true,
        screenshots: [
          { imageUrl: shot1Upload.url, caption: 'Architecture Diagram' },
          { imageUrl: shot2Upload.url, caption: 'Latency Benchmarks' },
        ],
      }),
    });
    expect(createRes.status).toBe(201);
    const { id: createdProjectId } = (await createRes.json()) as { id: string };

    // Edit the new project's title & description
    const updatedTitle = 'PERSISTENT AGENT ENGINE V2';
    const updatedShortDesc =
      'Updated persistent short description that survives restarts and redeploys.';
    const updatedFullDesc =
      'Updated persistent full description with cover image and two screenshots stored durably in Cloud SQL bytea.';

    const editRes = await fetch(
      `${srv1.baseUrl}/api/admin/projects/${createdProjectId}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({
          title: updatedTitle,
          shortDescription: updatedShortDesc,
          fullDescription: updatedFullDesc,
          coverImageUrl: coverUpload.url,
          screenshots: [
            { imageUrl: shot1Upload.url, caption: 'Architecture Diagram' },
            { imageUrl: shot2Upload.url, caption: 'Latency Benchmarks' },
          ],
        }),
      }
    );
    expect(editRes.status).toBe(200);

    // Edit an existing seeded project to confirm edits persist
    const editSeededRes = await fetch(`${srv1.baseUrl}/api/admin/projects/saathi`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({ statusLabel: 'Persistent Custom Status' }),
    });
    expect(editSeededRes.status).toBe(200);

    // Immediate verification + proxy-decoded slash URL byte check
    const pub1 = await (await fetch(`${srv1.baseUrl}/api/portfolio`)).json();
    expect(pub1.projects.length).toBe(7);

    const proxyDecodedCoverUrl = coverUpload.url.replace('%2F', '/');
    const decodedFetch = await fetch(`${srv1.baseUrl}${proxyDecodedCoverUrl}`);
    expect(decodedFetch.status).toBe(200);
    expect(decodedFetch.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await decodedFetch.arrayBuffer())).toEqual(coverPngBytes);

    await srv1.shutdown();

    // -----------------------------------------
    // INSTANCE 2: Brand-new cold server + brand-new PostgreSQL pool against Cloud SQL
    // -----------------------------------------
    const srv2 = await bootAppServer(pgCtx);

    // Existing session cookie from Instance 1 remains valid after cold restart
    const adminProjRes2 = await fetch(`${srv2.baseUrl}/api/admin/projects`, {
      headers: { Cookie: cookie },
    });
    expect(adminProjRes2.status).toBe(200);
    const adminProj2 = (await adminProjRes2.json()) as {
      projects: Array<{ id: string; title: string; statusLabel: string }>;
    };
    expect(adminProj2.projects.length).toBe(7);
    expect(
      adminProj2.projects.find((p) => p.id === 'saathi')?.statusLabel
    ).toBe('Persistent Custom Status');

    const pub2 = await (await fetch(`${srv2.baseUrl}/api/portfolio`)).json();
    const p2 = pub2.projects.find(
      (p: { id: string }) => p.id === createdProjectId
    );
    expect(p2).toBeTruthy();
    expect(p2.title).toBe(updatedTitle);
    expect(p2.shortDescription).toBe(updatedShortDesc);
    expect(p2.fullDescription).toBe(updatedFullDesc);
    expect(p2.coverImageUrl).toBe(coverUpload.url);
    expect(p2.screenshots.map((s: { imageUrl: string }) => s.imageUrl)).toEqual([
      shot1Upload.url,
      shot2Upload.url,
    ]);

    const [coverFetch2, shot1Fetch2, shot2Fetch2] = await Promise.all([
      fetch(`${srv2.baseUrl}${p2.coverImageUrl}`),
      fetch(`${srv2.baseUrl}${p2.screenshots[0].imageUrl}`),
      fetch(`${srv2.baseUrl}${p2.screenshots[1].imageUrl}`),
    ]);

    expect(coverFetch2.status).toBe(200);
    expect(coverFetch2.headers.get('content-type')).toBe('image/png');
    expect(Buffer.from(await coverFetch2.arrayBuffer())).toEqual(coverPngBytes);

    expect(shot1Fetch2.status).toBe(200);
    expect(shot1Fetch2.headers.get('content-type')).toBe('image/jpeg');
    expect(Buffer.from(await shot1Fetch2.arrayBuffer())).toEqual(shot1JpgBytes);

    expect(shot2Fetch2.status).toBe(200);
    expect(shot2Fetch2.headers.get('content-type')).toBe('image/webp');
    expect(Buffer.from(await shot2Fetch2.arrayBuffer())).toEqual(shot2WebpBytes);

    await srv2.shutdown();
  });
});

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import http from 'node:http';
import zlib from 'node:zlib';
import type { AddressInfo } from 'node:net';
import {
  ensureAdminFromEnv,
  seedInitialPortfolioDataIfEmpty,
  type AppDatabase,
} from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import { createApiApp } from '../app.ts';
import {
  createIsolatedPgDatabase,
  type IsolatedPgTestContext,
} from './pgTestHelper.ts';

function extractCookie(res: Response): string {
  const setCookie = res.headers.get('set-cookie') || '';
  return setCookie.split(';')[0] || '';
}

function parseZipEntries(zipBuf: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  let offset = 0;

  while (offset + 4 <= zipBuf.length) {
    const sig = zipBuf.readUInt32LE(offset);
    if (sig !== 0x04034b50) {
      break;
    }
    const method = zipBuf.readUInt16LE(offset + 8);
    const compressedSize = zipBuf.readUInt32LE(offset + 18);
    const nameLen = zipBuf.readUInt16LE(offset + 26);
    const extraLen = zipBuf.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLen + extraLen;
    const name = zipBuf.subarray(nameStart, nameStart + nameLen).toString('utf-8');
    const rawPayload = zipBuf.subarray(dataStart, dataStart + compressedSize);
    const data =
      method === 8 ? zlib.inflateRawSync(rawPayload) : Buffer.from(rawPayload);

    entries.set(name, data);
    offset = dataStart + compressedSize;
  }

  return entries;
}

function sha256(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

describe('Authenticated Admin CMS Export Archive (Cloud SQL PostgreSQL)', () => {
  let pgCtx: IsolatedPgTestContext;
  let server: http.Server;
  let baseUrl: string;
  let db: AppDatabase;
  let prevEnv: Record<string, string | undefined>;

  const ADMIN_EMAIL = 'export-admin@example.com';
  const ADMIN_USERNAME = 'exportadmin';
  const ADMIN_PASSWORD = 'ExportTestStrongPassword123!';

  const coverBytes = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from('EXPORT_TEST_PNG_COVER_IMAGE_PAYLOAD'),
  ]);
  const shotBytes = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]),
    Buffer.from('EXPORT_TEST_JPG_SCREENSHOT_PAYLOAD'),
  ]);
  const pdfBytes = Buffer.from('%PDF-1.4\n%EXPORT_TEST_RESUME_PDF\n%%EOF');

  beforeAll(async () => {
    prevEnv = {
      SESSION_SECRET: process.env.SESSION_SECRET,
      ADMIN_EMAIL: process.env.ADMIN_EMAIL,
      ADMIN_USERNAME: process.env.ADMIN_USERNAME,
      ADMIN_PASSWORD: process.env.ADMIN_PASSWORD,
      STORAGE_PROVIDER: process.env.STORAGE_PROVIDER,
    };

    process.env.SESSION_SECRET = 'export-test-session-secret-32-chars!';
    process.env.ADMIN_EMAIL = ADMIN_EMAIL;
    process.env.ADMIN_USERNAME = ADMIN_USERNAME;
    process.env.ADMIN_PASSWORD = ADMIN_PASSWORD;
    process.env.STORAGE_PROVIDER = 'db';

    pgCtx = await createIsolatedPgDatabase('export');
    db = pgCtx.db;
    await seedInitialPortfolioDataIfEmpty(db);
    await ensureAdminFromEnv(db);

    const app = createApiApp({ db, disableRateLimit: true });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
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

  it('blocks unauthenticated and CSRF-missing export requests', async () => {
    const unauthPost = await fetch(`${baseUrl}/api/admin/export`, {
      method: 'POST',
    });
    expect(unauthPost.status).toBe(401);

    const unauthGet = await fetch(`${baseUrl}/api/admin/export`);
    expect([401, 404]).toContain(unauthGet.status);

    const loginRes = await fetch(`${baseUrl}/api/admin/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: ADMIN_EMAIL,
        password: ADMIN_PASSWORD,
      }),
    });
    const cookie = extractCookie(loginRes);

    const missingCsrf = await fetch(`${baseUrl}/api/admin/export`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    expect(missingCsrf.status).toBe(403);
  });

  it('exports all CMS records, uploaded images, resume PDFs, preserved URLs, and SHA-256 manifest without mutating DB', async () => {
    const loginRes = await fetch(`${baseUrl}/api/admin/auth/login`, {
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

    // Upload cover image & screenshot
    const coverForm = new FormData();
    coverForm.append(
      'file',
      new Blob([coverBytes], { type: 'image/png' }),
      'cover-export.png'
    );
    const coverUpload = (await (
      await fetch(`${baseUrl}/api/admin/upload/image`, {
        method: 'POST',
        headers: { Cookie: cookie, 'X-CSRF-Token': csrfToken },
        body: coverForm,
      })
    ).json()) as { url: string; storageKey: string };

    const shotForm = new FormData();
    shotForm.append(
      'file',
      new Blob([shotBytes], { type: 'image/jpeg' }),
      'shot-export.jpg'
    );
    const shotUpload = (await (
      await fetch(`${baseUrl}/api/admin/upload/image`, {
        method: 'POST',
        headers: { Cookie: cookie, 'X-CSRF-Token': csrfToken },
        body: shotForm,
      })
    ).json()) as { url: string; storageKey: string };

    // Create project with uploaded cover, uploaded screenshot, and preserved external screenshot URL
    const externalUrl = 'http://127.0.0.1:9/non-routable-external.png';
    const createProjRes = await fetch(`${baseUrl}/api/admin/projects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookie,
        'X-CSRF-Token': csrfToken,
      },
      body: JSON.stringify({
        title: 'EXPORTED CLOUD PROJECT',
        shortDescription: 'Export verification short description.',
        fullDescription: 'Export verification full description.',
        category: 'Generative AI',
        technologies: ['TypeScript', 'Cloud Run'],
        coverImageUrl: coverUpload.url,
        statusLabel: 'Active',
        featured: true,
        isPublished: true,
        screenshots: [
          { imageUrl: shotUpload.url, caption: 'Uploaded Shot' },
          { imageUrl: externalUrl, caption: 'External Ref' },
        ],
      }),
    });
    expect(createProjRes.status).toBe(201);

    // Create resume role & upload resume PDF
    const roleRes = (await (
      await fetch(`${baseUrl}/api/admin/resumes/roles`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ roleName: 'AI Engineer' }),
      })
    ).json()) as { id: string };

    const pdfForm = new FormData();
    pdfForm.append(
      'file',
      new Blob([pdfBytes], { type: 'application/pdf' }),
      'shiv-resume.pdf'
    );
    const pdfUploadRes = await fetch(
      `${baseUrl}/api/admin/resumes/roles/${roleRes.id}/upload`,
      {
        method: 'POST',
        headers: { Cookie: cookie, 'X-CSRF-Token': csrfToken },
        body: pdfForm,
      }
    );
    expect(pdfUploadRes.status).toBe(201);

    const beforeProjectsCount = (await db.select().from(schema.projects)).length;
    const beforeObjectsCount = (await db.select().from(schema.storedObjects)).length;

    // Trigger authenticated export
    const exportRes = await fetch(`${baseUrl}/api/admin/export`, {
      method: 'POST',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrfToken },
    });

    expect(exportRes.status).toBe(200);
    expect(exportRes.headers.get('content-type')).toBe('application/zip');
    expect(exportRes.headers.get('cache-control')).toBe('no-store');
    expect(exportRes.headers.get('content-disposition')).toMatch(
      /^attachment; filename="portfolio-cms-export-.*\.zip"$/
    );

    const zipBuf = Buffer.from(await exportRes.arrayBuffer());
    expect(zipBuf.subarray(0, 4).toString('hex')).toBe('504b0304');

    const entries = parseZipEntries(zipBuf);
    expect(entries.has('manifest.json')).toBe(true);
    expect(entries.has('database.json')).toBe(true);
    expect(entries.has('checksums.sha256')).toBe(true);

    const manifest = JSON.parse(entries.get('manifest.json')!.toString('utf-8'));
    const databaseJsonRaw = entries.get('database.json')!;
    const databaseJson = JSON.parse(databaseJsonRaw.toString('utf-8'));

    const databaseText = databaseJsonRaw.toString('utf-8');
    expect(databaseText).not.toContain('passwordHash');
    expect(databaseText).not.toContain('password_hash');
    expect(databaseText).not.toContain('tokenHash');

    expect(manifest.databaseJsonSha256).toBe(sha256(databaseJsonRaw));
    expect(manifest.recordCounts.projects).toBe(7);
    expect(manifest.recordCounts.stored_objects).toBe(3);
    expect(manifest.recordCounts.resume_roles).toBe(1);
    expect(manifest.recordCounts.resume_files).toBe(1);

    const exportedProj = databaseJson.tables.projects.find(
      (p: { title: string }) => p.title === 'EXPORTED CLOUD PROJECT'
    );
    expect(exportedProj).toBeTruthy();
    expect(exportedProj.coverImageUrl).toBe(coverUpload.url);

    const extAssetRef = manifest.assets.find(
      (a: { originalUrl: string | null }) => a.originalUrl === externalUrl
    );
    expect(extAssetRef).toBeTruthy();
    expect(extAssetRef.sourceKind).toBe('external_url');
    expect(extAssetRef.includedInArchive).toBe(false);

    const coverEntry = manifest.assets.find(
      (a: { storageKey: string | null }) => a.storageKey === coverUpload.storageKey
    );
    expect(coverEntry.includedInArchive).toBe(true);
    expect(coverEntry.mimeType).toBe('image/png');
    expect(coverEntry.sha256).toBe(sha256(coverBytes));
    expect(entries.get(coverEntry.archivePath)).toEqual(coverBytes);

    const shotEntry = manifest.assets.find(
      (a: { storageKey: string | null }) => a.storageKey === shotUpload.storageKey
    );
    expect(shotEntry.includedInArchive).toBe(true);
    expect(shotEntry.mimeType).toBe('image/jpeg');
    expect(shotEntry.sha256).toBe(sha256(shotBytes));
    expect(entries.get(shotEntry.archivePath)).toEqual(shotBytes);

    const pdfEntry = manifest.assets.find(
      (a: { mimeType: string }) => a.mimeType === 'application/pdf'
    );
    expect(pdfEntry.includedInArchive).toBe(true);
    expect(pdfEntry.sha256).toBe(sha256(pdfBytes));
    expect(entries.get(pdfEntry.archivePath)).toEqual(pdfBytes);

    expect((await db.select().from(schema.projects)).length).toBe(beforeProjectsCount);
    expect((await db.select().from(schema.storedObjects)).length).toBe(beforeObjectsCount);
  });
});

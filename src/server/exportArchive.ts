import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { asc, desc } from 'drizzle-orm';
import type { AppDatabase } from '../db/index.ts';
import * as schema from '../db/schema.ts';
import { getActiveStorageDriver, readObjectBuffer } from './storage.ts';

export interface ZipEntryInput {
  name: string;
  data: Buffer;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getUTCFullYear());
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  const hours = date.getUTCHours();
  const minutes = date.getUTCMinutes();
  const seconds = Math.floor(date.getUTCSeconds() / 2);
  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

export function buildZipArchive(entries: ZipEntryInput[]): Buffer {
  const now = new Date();
  const { dosTime, dosDate } = toDosDateTime(now);
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const cleanName = entry.name.replace(/^\/+/, '');
    const nameBuf = Buffer.from(cleanName, 'utf-8');
    const uncompressed = entry.data;
    const crc = crc32(uncompressed);
    const compressed = zlib.deflateRawSync(uncompressed);
    const useDeflate = compressed.length < uncompressed.length;
    const payload = useDeflate ? compressed : uncompressed;
    const method = useDeflate ? 8 : 0;

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, payload);

    // Central directory header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra len
    centralHeader.writeUInt16LE(0, 32); // comment len
    centralHeader.writeUInt16LE(0, 34); // disk start
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(0, 38); // external attrs
    centralHeader.writeUInt32LE(offset, 42); // relative offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function sha256Hex(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function sanitizeSegment(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9._/-]+/g, '_').replace(/^\/+/, '');
}

function inferMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.svg') return 'image/svg+xml';
  if (ext === '.pdf') return 'application/pdf';
  return 'application/octet-stream';
}

function extractPublicStorageKey(url: string): string | null {
  const prefix = '/api/assets/public/';
  if (!url.startsWith(prefix)) return null;
  let rest = url.slice(prefix.length).split('?')[0] || '';
  if (rest.includes('%')) {
    try {
      rest = decodeURIComponent(rest);
    } catch {
      // Keep raw key if malformed percent encoding
    }
  }
  if (!rest.startsWith('public/') || rest.includes('..')) return null;
  return rest;
}

function resolveWorkspaceAssetFile(url: string): { fullPath: string; relArchivePath: string } | null {
  const cleanUrl = url.split('?')[0].split('#')[0];
  if (cleanUrl.startsWith('/src/assets/')) {
    const allowedRoot = path.resolve(process.cwd(), 'src', 'assets');
    const rel = cleanUrl.slice('/src/assets/'.length);
    const candidate = path.resolve(allowedRoot, rel);
    const relCheck = path.relative(allowedRoot, candidate);
    if (!relCheck || relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
      return null;
    }
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return {
        fullPath: candidate,
        relArchivePath: `assets/workspace/src-assets/${sanitizeSegment(relCheck)}`,
      };
    }
  }
  if (cleanUrl.startsWith('/assets/')) {
    const allowedRoot = path.resolve(process.cwd(), 'public', 'assets');
    const rel = cleanUrl.slice('/assets/'.length);
    const candidate = path.resolve(allowedRoot, rel);
    const relCheck = path.relative(allowedRoot, candidate);
    if (!relCheck || relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
      return null;
    }
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return {
        fullPath: candidate,
        relArchivePath: `assets/workspace/public-assets/${sanitizeSegment(relCheck)}`,
      };
    }
  }
  return null;
}

function isSafeExternalHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export interface ExportManifestAsset {
  id: string;
  sourceKind: 'stored_object' | 'resume_file' | 'workspace_asset' | 'external_url';
  includedInArchive: boolean;
  archivePath: string | null;
  storageKey: string | null;
  storageProvider: string | null;
  originalUrl: string | null;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string | null;
  referencedBy: string[];
  note?: string;
}

export interface AdminCmsExportManifest {
  formatVersion: string;
  exportedAt: string;
  exportedBy: {
    username: string;
    email: string;
  };
  storageDriver: string;
  recordCounts: Record<string, number>;
  totalRecords: number;
  totalAssetsIncluded: number;
  totalAssetBytes: number;
  databaseJsonSha256: string;
  assets: ExportManifestAsset[];
}

export async function buildAdminCmsExportArchive(
  db: AppDatabase,
  exportedBy: { username: string; email: string }
): Promise<{
  filename: string;
  zipBuffer: Buffer;
  manifest: AdminCmsExportManifest;
}> {
  const exportedAt = new Date().toISOString();
  const safeTimestamp = exportedAt.replace(/[:.]/g, '-');
  const activeDriver = getActiveStorageDriver();

  // Read all CMS-managed records cleanly without modifying any table
  const aboutRows = await db.select().from(schema.aboutContent);
  const projectRows = await db
    .select()
    .from(schema.projects)
    .orderBy(asc(schema.projects.displayOrder), desc(schema.projects.createdAt));
  const projectImageRows = await db
    .select()
    .from(schema.projectImages)
    .orderBy(asc(schema.projectImages.displayOrder));
  const roadmapChapterRows = await db
    .select()
    .from(schema.roadmapChapters)
    .orderBy(asc(schema.roadmapChapters.displayOrder));
  const roadmapMilestoneRows = await db
    .select()
    .from(schema.roadmapMilestones)
    .orderBy(asc(schema.roadmapMilestones.displayOrder));
  const resumeRoleRows = await db
    .select()
    .from(schema.resumeRoles)
    .orderBy(asc(schema.resumeRoles.displayOrder));
  const resumeFileRows = await db.select().from(schema.resumeFiles);
  const contactMessageRows = await db
    .select()
    .from(schema.contactMessages)
    .orderBy(desc(schema.contactMessages.createdAt));
  const githubRepoRows = await db
    .select()
    .from(schema.githubRepositorySelections)
    .orderBy(asc(schema.githubRepositorySelections.displayOrder));
  // Safe admin metadata only (never include password hashes or session tokens)
  const adminUsersMetadata = await db
    .select({
      id: schema.adminUsers.id,
      username: schema.adminUsers.username,
      email: schema.adminUsers.email,
      createdAt: schema.adminUsers.createdAt,
      updatedAt: schema.adminUsers.updatedAt,
    })
    .from(schema.adminUsers);

  const storedObjectRows = await db.select().from(schema.storedObjects);

  const zipEntries: ZipEntryInput[] = [];
  const usedArchivePaths = new Set<string>();
  const assetsManifest: ExportManifestAsset[] = [];
  const exportedByStorageKey = new Map<string, ExportManifestAsset>();
  const exportedByUrl = new Map<string, ExportManifestAsset>();

  const allocateArchivePath = (preferred: string): string => {
    let candidate = preferred;
    let suffix = 1;
    while (usedArchivePaths.has(candidate)) {
      const ext = path.extname(preferred);
      const base = ext ? preferred.slice(0, -ext.length) : preferred;
      candidate = `${base}-${suffix}${ext}`;
      suffix++;
    }
    usedArchivePaths.add(candidate);
    return candidate;
  };

  // 1. Export all stored_objects binary records (cover images, screenshots, uploaded assets, DB resumes)
  const storedObjectsMetadata = storedObjectRows.map((row) => {
    const buffer = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
    const hash = sha256Hex(buffer);
    const safeKeyPath = sanitizeSegment(row.storageKey);
    const archivePath = allocateArchivePath(`assets/stored/${safeKeyPath}`);
    const publicUrl =
      row.bucketType === 'public'
        ? `/api/assets/public/${encodeURIComponent(row.storageKey)}`
        : null;

    zipEntries.push({ name: archivePath, data: buffer });

    const assetRecord: ExportManifestAsset = {
      id: `stored:${row.storageKey}`,
      sourceKind: 'stored_object',
      includedInArchive: true,
      archivePath,
      storageKey: row.storageKey,
      storageProvider: 'db',
      originalUrl: publicUrl,
      originalFilename: row.originalFilename,
      mimeType: row.mimeType,
      sizeBytes: buffer.length,
      sha256: hash,
      referencedBy: [],
    };
    assetsManifest.push(assetRecord);
    exportedByStorageKey.set(row.storageKey, assetRecord);
    if (publicUrl) {
      exportedByUrl.set(publicUrl, assetRecord);
      exportedByUrl.set(`/api/assets/public/${row.storageKey}`, assetRecord);
    }

    return {
      storageKey: row.storageKey,
      bucketType: row.bucketType,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      actualBytes: buffer.length,
      originalFilename: row.originalFilename,
      createdAt: row.createdAt,
      sha256: hash,
      archivePath,
    };
  });

  // 2. Ensure all resume_files are exported (including external S3 / Supabase providers)
  for (const rf of resumeFileRows) {
    const existing = exportedByStorageKey.get(rf.storageKey);
    if (existing) {
      existing.referencedBy.push(`resume_files:${rf.id}`);
      continue;
    }

    const obj = await readObjectBuffer({
      db,
      storageKey: rf.storageKey,
      storageProvider: rf.storageProvider,
      bucketType: 'private',
    });
    if (obj) {
      const hash = sha256Hex(obj.buffer);
      const archivePath = allocateArchivePath(
        `assets/resumes/${sanitizeSegment(rf.id)}-${sanitizeSegment(rf.originalFilename)}`
      );
      zipEntries.push({ name: archivePath, data: obj.buffer });
      const assetRecord: ExportManifestAsset = {
        id: `resume:${rf.id}`,
        sourceKind: 'resume_file',
        includedInArchive: true,
        archivePath,
        storageKey: rf.storageKey,
        storageProvider: rf.storageProvider,
        originalUrl: `/api/resumes/${rf.roleId}/file`,
        originalFilename: rf.originalFilename,
        mimeType: rf.mimeType || obj.mimeType,
        sizeBytes: obj.buffer.length,
        sha256: hash,
        referencedBy: [`resume_files:${rf.id}`],
      };
      assetsManifest.push(assetRecord);
      exportedByStorageKey.set(rf.storageKey, assetRecord);
    } else {
      assetsManifest.push({
        id: `resume:${rf.id}`,
        sourceKind: 'resume_file',
        includedInArchive: false,
        archivePath: null,
        storageKey: rf.storageKey,
        storageProvider: rf.storageProvider,
        originalUrl: `/api/resumes/${rf.roleId}/file`,
        originalFilename: rf.originalFilename,
        mimeType: rf.mimeType,
        sizeBytes: rf.sizeBytes,
        sha256: null,
        referencedBy: [`resume_files:${rf.id}`],
        note: 'Resume binary object could not be retrieved from storage provider.',
      });
    }
  }

  // 3. Collect all image URLs referenced by about_content, projects, and project_images
  const urlRefs: Array<{ url: string; ref: string }> = [];
  for (const a of aboutRows) {
    if (a.portraitUrl) {
      urlRefs.push({ url: a.portraitUrl, ref: `about_content:${a.id}.portraitUrl` });
    }
  }
  for (const p of projectRows) {
    if (p.coverImageUrl) {
      urlRefs.push({ url: p.coverImageUrl, ref: `projects:${p.id}.coverImageUrl` });
    }
  }
  for (const img of projectImageRows) {
    if (img.imageUrl) {
      urlRefs.push({ url: img.imageUrl, ref: `project_images:${img.id}.imageUrl` });
    }
  }

  for (const { url, ref } of urlRefs) {
    const already = exportedByUrl.get(url);
    if (already) {
      already.referencedBy.push(ref);
      continue;
    }

    const storageKey = extractPublicStorageKey(url);
    if (storageKey) {
      const byKey = exportedByStorageKey.get(storageKey);
      if (byKey) {
        byKey.referencedBy.push(ref);
        exportedByUrl.set(url, byKey);
        continue;
      }

      // Attempt reading from active external storage provider (e.g. s3 / supabase)
      const obj = await readObjectBuffer({
        db,
        storageKey,
        storageProvider: activeDriver,
        bucketType: 'public',
      });
      if (obj) {
        const hash = sha256Hex(obj.buffer);
        const archivePath = allocateArchivePath(
          `assets/stored/${sanitizeSegment(storageKey)}`
        );
        zipEntries.push({ name: archivePath, data: obj.buffer });
        const assetRecord: ExportManifestAsset = {
          id: `stored:${storageKey}`,
          sourceKind: 'stored_object',
          includedInArchive: true,
          archivePath,
          storageKey,
          storageProvider: activeDriver,
          originalUrl: url,
          originalFilename: obj.originalFilename,
          mimeType: obj.mimeType,
          sizeBytes: obj.buffer.length,
          sha256: hash,
          referencedBy: [ref],
        };
        assetsManifest.push(assetRecord);
        exportedByStorageKey.set(storageKey, assetRecord);
        exportedByUrl.set(url, assetRecord);
      } else {
        const missingRecord: ExportManifestAsset = {
          id: `missing:${storageKey}`,
          sourceKind: 'stored_object',
          includedInArchive: false,
          archivePath: null,
          storageKey,
          storageProvider: activeDriver,
          originalUrl: url,
          originalFilename: path.basename(storageKey),
          mimeType: inferMimeType(storageKey),
          sizeBytes: 0,
          sha256: null,
          referencedBy: [ref],
          note: 'Referenced /api/assets/public object was not found in active storage.',
        };
        assetsManifest.push(missingRecord);
        exportedByUrl.set(url, missingRecord);
      }
      continue;
    }

    const workspaceAsset = resolveWorkspaceAssetFile(url);
    if (workspaceAsset) {
      const buf = fs.readFileSync(workspaceAsset.fullPath);
      const hash = sha256Hex(buf);
      const archivePath = allocateArchivePath(workspaceAsset.relArchivePath);
      zipEntries.push({ name: archivePath, data: buf });
      const assetRecord: ExportManifestAsset = {
        id: `workspace:${url}`,
        sourceKind: 'workspace_asset',
        includedInArchive: true,
        archivePath,
        storageKey: null,
        storageProvider: 'workspace',
        originalUrl: url,
        originalFilename: path.basename(workspaceAsset.fullPath),
        mimeType: inferMimeType(workspaceAsset.fullPath),
        sizeBytes: buf.length,
        sha256: hash,
        referencedBy: [ref],
      };
      assetsManifest.push(assetRecord);
      exportedByUrl.set(url, assetRecord);
      continue;
    }

    // External HTTPS/HTTP reference: preserve URL and safely attempt download if public HTTPS
    let fetchedBuf: Buffer | null = null;
    let fetchedMime = inferMimeType(url);
    let fetchNote = 'External URL reference preserved.';

    if (isSafeExternalHttpsUrl(url)) {
      try {
        const resp = await fetch(url, { signal: AbortSignal.timeout(4000) });
        const contentType = (resp.headers.get('content-type') || '').toLowerCase();
        if (
          resp.ok &&
          (contentType.startsWith('image/') || contentType === 'application/pdf')
        ) {
          const arr = Buffer.from(await resp.arrayBuffer());
          if (arr.length > 0 && arr.length <= 10 * 1024 * 1024) {
            fetchedBuf = arr;
            fetchedMime = contentType.split(';')[0].trim();
          }
        } else {
          fetchNote = `External URL returned HTTP ${resp.status}; reference preserved.`;
        }
      } catch {
        fetchNote = 'External URL could not be fetched during export; reference preserved.';
      }
    }

    if (fetchedBuf) {
      const hash = sha256Hex(fetchedBuf);
      const baseName =
        sanitizeSegment(path.basename(new URL(url).pathname) || 'external-asset') ||
        'external-asset';
      const archivePath = allocateArchivePath(
        `assets/external/${hash.slice(0, 12)}-${baseName}`
      );
      zipEntries.push({ name: archivePath, data: fetchedBuf });
      const assetRecord: ExportManifestAsset = {
        id: `external:${hash.slice(0, 12)}`,
        sourceKind: 'external_url',
        includedInArchive: true,
        archivePath,
        storageKey: null,
        storageProvider: 'external',
        originalUrl: url,
        originalFilename: baseName,
        mimeType: fetchedMime,
        sizeBytes: fetchedBuf.length,
        sha256: hash,
        referencedBy: [ref],
        note: 'Fetched copy of external asset; original URL preserved.',
      };
      assetsManifest.push(assetRecord);
      exportedByUrl.set(url, assetRecord);
    } else {
      const externalRecord: ExportManifestAsset = {
        id: `external-ref:${url.slice(0, 48)}`,
        sourceKind: 'external_url',
        includedInArchive: false,
        archivePath: null,
        storageKey: null,
        storageProvider: 'external',
        originalUrl: url,
        originalFilename: path.basename(url.split('?')[0] || 'external'),
        mimeType: fetchedMime,
        sizeBytes: 0,
        sha256: null,
        referencedBy: [ref],
        note: fetchNote,
      };
      assetsManifest.push(externalRecord);
      exportedByUrl.set(url, externalRecord);
    }
  }

  const recordCounts: Record<string, number> = {
    about_content: aboutRows.length,
    projects: projectRows.length,
    project_images: projectImageRows.length,
    roadmap_chapters: roadmapChapterRows.length,
    roadmap_milestones: roadmapMilestoneRows.length,
    resume_roles: resumeRoleRows.length,
    resume_files: resumeFileRows.length,
    contact_messages: contactMessageRows.length,
    github_repository_selections: githubRepoRows.length,
    admin_users: adminUsersMetadata.length,
    stored_objects: storedObjectRows.length,
  };

  const totalRecords = Object.values(recordCounts).reduce((acc, n) => acc + n, 0);

  const databaseJsonObject = {
    exportedAt,
    storageDriver: activeDriver,
    recordCounts,
    tables: {
      about_content: aboutRows,
      projects: projectRows,
      project_images: projectImageRows,
      roadmap_chapters: roadmapChapterRows,
      roadmap_milestones: roadmapMilestoneRows,
      resume_roles: resumeRoleRows,
      resume_files: resumeFileRows,
      contact_messages: contactMessageRows,
      github_repository_selections: githubRepoRows,
      admin_users: adminUsersMetadata,
      stored_objects: storedObjectsMetadata,
    },
  };

  const databaseJsonBuffer = Buffer.from(
    JSON.stringify(databaseJsonObject, null, 2),
    'utf-8'
  );
  const databaseJsonSha256 = sha256Hex(databaseJsonBuffer);

  const includedAssets = assetsManifest.filter((a) => a.includedInArchive);
  const totalAssetBytes = includedAssets.reduce((acc, a) => acc + a.sizeBytes, 0);

  const manifest: AdminCmsExportManifest = {
    formatVersion: '1.0.0',
    exportedAt,
    exportedBy,
    storageDriver: activeDriver,
    recordCounts,
    totalRecords,
    totalAssetsIncluded: includedAssets.length,
    totalAssetBytes,
    databaseJsonSha256,
    assets: assetsManifest,
  };

  const manifestBuffer = Buffer.from(JSON.stringify(manifest, null, 2), 'utf-8');
  const manifestSha256 = sha256Hex(manifestBuffer);

  const checksumLines = [
    `${databaseJsonSha256}  database.json`,
    `${manifestSha256}  manifest.json`,
    ...includedAssets
      .filter((a) => a.archivePath && a.sha256)
      .map((a) => `${a.sha256}  ${a.archivePath}`),
  ];
  const checksumBuffer = Buffer.from(`${checksumLines.join('\n')}\n`, 'utf-8');

  const allEntries: ZipEntryInput[] = [
    { name: 'manifest.json', data: manifestBuffer },
    { name: 'database.json', data: databaseJsonBuffer },
    { name: 'checksums.sha256', data: checksumBuffer },
    ...zipEntries,
  ];

  const zipBuffer = buildZipArchive(allEntries);
  const filename = `portfolio-cms-export-${safeTimestamp}.zip`;

  return { filename, zipBuffer, manifest };
}

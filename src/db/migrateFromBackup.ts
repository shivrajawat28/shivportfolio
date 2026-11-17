import 'dotenv/config';
import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { eq } from 'drizzle-orm';
import { closeDatabase, db } from './index.ts';
import * as schema from './schema.ts';

function sha256Hex(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function parseZipEntries(zipBuf: Buffer): Map<string, Buffer> {
  const entries = new Map<string, Buffer>();
  let offset = 0;

  while (offset + 4 <= zipBuf.length) {
    const sig = zipBuf.readUInt32LE(offset);
    if (sig !== 0x04034b50) break;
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

function parseArgs(argv: string[]) {
  let sqlitePath: string | null = null;
  let zipPath: string | null = null;

  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--sqlite' && argv[i + 1]) {
      sqlitePath = argv[++i];
    } else if (argv[i] === '--zip' && argv[i + 1]) {
      zipPath = argv[++i];
    }
  }

  if (!sqlitePath) {
    const defaultSqlite = path.resolve(process.cwd(), 'data/portfolio.db');
    if (fs.existsSync(defaultSqlite)) {
      sqlitePath = defaultSqlite;
    }
  }

  return { sqlitePath, zipPath };
}

async function importFromSqlite(sqlitePath: string) {
  const sqlite = new Database(sqlitePath, { readonly: true });
  const expectedBlobs: Array<{ storageKey: string; sha256: string; sizeBytes: number }> = [];

  try {
    const adminRows = sqlite
      .prepare('SELECT * FROM admin_users')
      .all() as Array<{
      id: string;
      username: string;
      email: string;
      password_hash: string;
      created_at: number;
      updated_at: number;
    }>;

    const aboutRows = sqlite
      .prepare('SELECT * FROM about_content')
      .all() as Array<Record<string, unknown>>;

    const projectRows = sqlite
      .prepare('SELECT * FROM projects ORDER BY display_order ASC')
      .all() as Array<Record<string, unknown>>;

    const projectImageRows = sqlite
      .prepare('SELECT * FROM project_images ORDER BY display_order ASC')
      .all() as Array<Record<string, unknown>>;

    const chapterRows = sqlite
      .prepare('SELECT * FROM roadmap_chapters ORDER BY display_order ASC')
      .all() as Array<Record<string, unknown>>;

    const milestoneRows = sqlite
      .prepare('SELECT * FROM roadmap_milestones ORDER BY display_order ASC')
      .all() as Array<Record<string, unknown>>;

    const resumeRoleRows = sqlite
      .prepare('SELECT * FROM resume_roles ORDER BY display_order ASC')
      .all() as Array<Record<string, unknown>>;

    const resumeFileRows = sqlite
      .prepare('SELECT * FROM resume_files')
      .all() as Array<Record<string, unknown>>;

    const contactRows = sqlite
      .prepare('SELECT * FROM contact_messages')
      .all() as Array<Record<string, unknown>>;

    const githubRows = sqlite
      .prepare('SELECT * FROM github_repository_selections')
      .all() as Array<Record<string, unknown>>;

    const storedRows = sqlite
      .prepare('SELECT * FROM stored_objects')
      .all() as Array<{
      storage_key: string;
      bucket_type: string;
      mime_type: string;
      size_bytes: number;
      original_filename: string;
      data: Buffer;
      created_at: number;
    }>;

    const migrationRows = sqlite
      .prepare('SELECT * FROM _schema_migrations')
      .all() as Array<{ id: string; applied_at: number }>;

    await db.transaction(async (tx) => {
      for (const m of migrationRows) {
        await tx
          .insert(schema.schemaMigrations)
          .values({ id: m.id, appliedAt: Number(m.applied_at) })
          .onConflictDoNothing();
      }

      for (const a of adminRows) {
        await tx
          .insert(schema.adminUsers)
          .values({
            id: a.id,
            username: a.username,
            email: a.email,
            passwordHash: a.password_hash,
            firebaseUid: null,
            createdAt: Number(a.created_at),
            updatedAt: Number(a.updated_at),
          })
          .onConflictDoNothing();
      }

      for (const ab of aboutRows) {
        const incomingUpdated = Number(ab.updated_at);
        const [existing] = await tx
          .select()
          .from(schema.aboutContent)
          .where(eq(schema.aboutContent.id, String(ab.id)));

        if (!existing) {
          await tx.insert(schema.aboutContent).values({
            id: String(ab.id),
            name: String(ab.name),
            professionalTitle: String(ab.professional_title),
            secondaryPositioning: String(ab.secondary_positioning),
            education: String(ab.education),
            college: String(ab.college),
            location: String(ab.location),
            email: String(ab.email),
            githubUrl: String(ab.github_url),
            githubUsername: String(ab.github_username),
            linkedinUrl: String(ab.linkedin_url),
            heroTagline: String(ab.hero_tagline),
            aboutHeading: String(ab.about_heading),
            shortBio: String(ab.short_bio),
            personalPhilosophy: String(ab.personal_philosophy),
            secondaryDescription: String(ab.secondary_description),
            portraitUrl: String(ab.portrait_url),
            updatedAt: incomingUpdated,
          });
        } else if (incomingUpdated > existing.updatedAt) {
          await tx
            .update(schema.aboutContent)
            .set({
              name: String(ab.name),
              professionalTitle: String(ab.professional_title),
              secondaryPositioning: String(ab.secondary_positioning),
              education: String(ab.education),
              college: String(ab.college),
              location: String(ab.location),
              email: String(ab.email),
              githubUrl: String(ab.github_url),
              githubUsername: String(ab.github_username),
              linkedinUrl: String(ab.linkedin_url),
              heroTagline: String(ab.hero_tagline),
              aboutHeading: String(ab.about_heading),
              shortBio: String(ab.short_bio),
              personalPhilosophy: String(ab.personal_philosophy),
              secondaryDescription: String(ab.secondary_description),
              portraitUrl: String(ab.portrait_url),
              updatedAt: incomingUpdated,
            })
            .where(eq(schema.aboutContent.id, String(ab.id)));
        }
      }

      for (const p of projectRows) {
        const incomingUpdated = Number(p.updated_at);
        const [existing] = await tx
          .select()
          .from(schema.projects)
          .where(eq(schema.projects.id, String(p.id)));

        const rowValues = {
          id: String(p.id),
          slug: String(p.slug),
          title: String(p.title),
          fullName: p.full_name ? String(p.full_name) : null,
          shortDescription: String(p.short_description),
          fullDescription: String(p.full_description),
          category: String(p.category),
          categoryLabel: String(p.category_label),
          technologiesJson: String(p.technologies_json),
          coverImageUrl: String(p.cover_image_url),
          githubUrl: p.github_url ? String(p.github_url) : null,
          liveUrl: p.live_url ? String(p.live_url) : null,
          statusLabel: String(p.status_label),
          featured: Number(p.featured),
          isPublished: Number(p.is_published),
          displayOrder: Number(p.display_order),
          projectDate: p.project_date ? String(p.project_date) : null,
          createdAt: Number(p.created_at),
          updatedAt: incomingUpdated,
        };

        if (!existing) {
          await tx.insert(schema.projects).values(rowValues).onConflictDoNothing();
        } else if (incomingUpdated > existing.updatedAt) {
          await tx
            .update(schema.projects)
            .set(rowValues)
            .where(eq(schema.projects.id, rowValues.id));
        }
      }

      for (const img of projectImageRows) {
        await tx
          .insert(schema.projectImages)
          .values({
            id: String(img.id),
            projectId: String(img.project_id),
            imageUrl: String(img.image_url),
            caption: String(img.caption),
            displayOrder: Number(img.display_order),
            createdAt: Number(img.created_at),
          })
          .onConflictDoNothing();
      }

      for (const ch of chapterRows) {
        const incomingUpdated = Number(ch.updated_at);
        const [existing] = await tx
          .select()
          .from(schema.roadmapChapters)
          .where(eq(schema.roadmapChapters.id, String(ch.id)));

        const rowValues = {
          id: String(ch.id),
          chapterNumber: String(ch.chapter_number),
          title: String(ch.title),
          shortDescription: String(ch.short_description),
          detailedDescription: String(ch.detailed_description),
          status: String(ch.status),
          timeframe: ch.timeframe ? String(ch.timeframe) : null,
          displayOrder: Number(ch.display_order),
          isPublished: Number(ch.is_published),
          createdAt: Number(ch.created_at),
          updatedAt: incomingUpdated,
        };

        if (!existing) {
          await tx.insert(schema.roadmapChapters).values(rowValues).onConflictDoNothing();
        } else if (incomingUpdated > existing.updatedAt) {
          await tx
            .update(schema.roadmapChapters)
            .set(rowValues)
            .where(eq(schema.roadmapChapters.id, rowValues.id));
        }
      }

      for (const m of milestoneRows) {
        await tx
          .insert(schema.roadmapMilestones)
          .values({
            id: String(m.id),
            chapterId: String(m.chapter_id),
            title: String(m.title),
            description: m.description ? String(m.description) : null,
            technologiesJson: String(m.technologies_json || '[]'),
            status: String(m.status),
            timeframe: m.timeframe ? String(m.timeframe) : null,
            displayOrder: Number(m.display_order),
            createdAt: Number(m.created_at),
            updatedAt: Number(m.updated_at),
          })
          .onConflictDoNothing();
      }

      for (const r of resumeRoleRows) {
        await tx
          .insert(schema.resumeRoles)
          .values({
            id: String(r.id),
            roleName: String(r.role_name),
            shortDescription: r.short_description ? String(r.short_description) : null,
            isPublished: Number(r.is_published),
            displayOrder: Number(r.display_order),
            createdAt: Number(r.created_at),
            updatedAt: Number(r.updated_at),
          })
          .onConflictDoNothing();
      }

      for (const rf of resumeFileRows) {
        await tx
          .insert(schema.resumeFiles)
          .values({
            id: String(rf.id),
            roleId: String(rf.role_id),
            originalFilename: String(rf.original_filename),
            storageKey: String(rf.storage_key),
            storageProvider: String(rf.storage_provider),
            mimeType: String(rf.mime_type),
            sizeBytes: Number(rf.size_bytes),
            isActive: Number(rf.is_active),
            uploadedAt: Number(rf.uploaded_at),
          })
          .onConflictDoNothing();
      }

      for (const msg of contactRows) {
        await tx
          .insert(schema.contactMessages)
          .values({
            id: String(msg.id),
            fullName: String(msg.full_name),
            email: String(msg.email),
            phone: msg.phone ? String(msg.phone) : null,
            organization: msg.organization ? String(msg.organization) : null,
            subject: msg.subject ? String(msg.subject) : null,
            message: String(msg.message),
            isRead: Number(msg.is_read),
            ipHash: msg.ip_hash ? String(msg.ip_hash) : null,
            createdAt: Number(msg.created_at),
          })
          .onConflictDoNothing();
      }

      for (const gh of githubRows) {
        await tx
          .insert(schema.githubRepositorySelections)
          .values({
            id: String(gh.id),
            githubRepoId: Number(gh.github_repo_id),
            repositoryName: String(gh.repository_name),
            fullName: String(gh.full_name),
            repositoryUrl: String(gh.repository_url),
            defaultDescription: gh.default_description ? String(gh.default_description) : null,
            descriptionOverride: gh.description_override ? String(gh.description_override) : null,
            language: gh.language ? String(gh.language) : null,
            starsCount: Number(gh.stars_count),
            forksCount: Number(gh.forks_count),
            isArchived: Number(gh.is_archived),
            visibility: String(gh.visibility),
            githubUpdatedAt: String(gh.github_updated_at),
            isSelected: Number(gh.is_selected),
            isVisible: Number(gh.is_visible),
            isFeatured: Number(gh.is_featured),
            isAvailable: Number(gh.is_available),
            displayOrder: Number(gh.display_order),
            createdAt: Number(gh.created_at),
            updatedAt: Number(gh.updated_at),
          })
          .onConflictDoNothing();
      }

      for (const obj of storedRows) {
        const buf = Buffer.isBuffer(obj.data) ? obj.data : Buffer.from(obj.data);
        expectedBlobs.push({
          storageKey: obj.storage_key,
          sha256: sha256Hex(buf),
          sizeBytes: buf.length,
        });
        await tx
          .insert(schema.storedObjects)
          .values({
            storageKey: obj.storage_key,
            bucketType: obj.bucket_type,
            mimeType: obj.mime_type,
            sizeBytes: buf.length,
            originalFilename: obj.original_filename,
            data: buf,
            createdAt: Number(obj.created_at),
          })
          .onConflictDoNothing();
      }
    });
  } finally {
    sqlite.close();
  }

  return expectedBlobs;
}

async function importFromZipArchive(zipPath: string) {
  const zipBuf = fs.readFileSync(zipPath);
  const entries = parseZipEntries(zipBuf);
  const dbEntry = entries.get('database.json');
  const manifestEntry = entries.get('manifest.json');
  if (!dbEntry || !manifestEntry) {
    throw new Error('ZIP export archive is missing database.json or manifest.json');
  }

  const databaseJson = JSON.parse(dbEntry.toString('utf-8')) as {
    tables: Record<string, Array<Record<string, unknown>>>;
  };
  const manifest = JSON.parse(manifestEntry.toString('utf-8')) as {
    databaseJsonSha256?: string;
  };

  if (manifest.databaseJsonSha256 && sha256Hex(dbEntry) !== manifest.databaseJsonSha256) {
    throw new Error('ZIP archive database.json SHA-256 verification failed');
  }

  const expectedBlobs: Array<{ storageKey: string; sha256: string; sizeBytes: number }> = [];
  const tables = databaseJson.tables || {};

  await db.transaction(async (tx) => {
    for (const ab of tables.about_content || []) {
      const incomingUpdated = Number(ab.updatedAt);
      const [existing] = await tx
        .select()
        .from(schema.aboutContent)
        .where(eq(schema.aboutContent.id, String(ab.id)));
      const rowValues = {
        id: String(ab.id),
        name: String(ab.name),
        professionalTitle: String(ab.professionalTitle),
        secondaryPositioning: String(ab.secondaryPositioning),
        education: String(ab.education),
        college: String(ab.college),
        location: String(ab.location),
        email: String(ab.email),
        githubUrl: String(ab.githubUrl),
        githubUsername: String(ab.githubUsername),
        linkedinUrl: String(ab.linkedinUrl),
        heroTagline: String(ab.heroTagline),
        aboutHeading: String(ab.aboutHeading),
        shortBio: String(ab.shortBio),
        personalPhilosophy: String(ab.personalPhilosophy),
        secondaryDescription: String(ab.secondaryDescription),
        portraitUrl: String(ab.portraitUrl),
        updatedAt: incomingUpdated,
      };
      if (!existing) {
        await tx.insert(schema.aboutContent).values(rowValues);
      } else if (incomingUpdated > existing.updatedAt) {
        await tx
          .update(schema.aboutContent)
          .set(rowValues)
          .where(eq(schema.aboutContent.id, rowValues.id));
      }
    }

    for (const p of tables.projects || []) {
      const incomingUpdated = Number(p.updatedAt);
      const [existing] = await tx
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.id, String(p.id)));
      const rowValues = {
        id: String(p.id),
        slug: String(p.slug),
        title: String(p.title),
        fullName: p.fullName ? String(p.fullName) : null,
        shortDescription: String(p.shortDescription),
        fullDescription: String(p.fullDescription),
        category: String(p.category),
        categoryLabel: String(p.categoryLabel),
        technologiesJson: String(p.technologiesJson),
        coverImageUrl: String(p.coverImageUrl),
        githubUrl: p.githubUrl ? String(p.githubUrl) : null,
        liveUrl: p.liveUrl ? String(p.liveUrl) : null,
        statusLabel: String(p.statusLabel),
        featured: Number(p.featured),
        isPublished: Number(p.isPublished),
        displayOrder: Number(p.displayOrder),
        projectDate: p.projectDate ? String(p.projectDate) : null,
        createdAt: Number(p.createdAt),
        updatedAt: incomingUpdated,
      };
      if (!existing) {
        await tx.insert(schema.projects).values(rowValues).onConflictDoNothing();
      } else if (incomingUpdated > existing.updatedAt) {
        await tx
          .update(schema.projects)
          .set(rowValues)
          .where(eq(schema.projects.id, rowValues.id));
      }
    }

    for (const img of tables.project_images || []) {
      await tx
        .insert(schema.projectImages)
        .values({
          id: String(img.id),
          projectId: String(img.projectId),
          imageUrl: String(img.imageUrl),
          caption: String(img.caption),
          displayOrder: Number(img.displayOrder),
          createdAt: Number(img.createdAt),
        })
        .onConflictDoNothing();
    }

    for (const ch of tables.roadmap_chapters || []) {
      const incomingUpdated = Number(ch.updatedAt);
      const [existing] = await tx
        .select()
        .from(schema.roadmapChapters)
        .where(eq(schema.roadmapChapters.id, String(ch.id)));
      const rowValues = {
        id: String(ch.id),
        chapterNumber: String(ch.chapterNumber),
        title: String(ch.title),
        shortDescription: String(ch.shortDescription),
        detailedDescription: String(ch.detailedDescription),
        status: String(ch.status),
        timeframe: ch.timeframe ? String(ch.timeframe) : null,
        displayOrder: Number(ch.displayOrder),
        isPublished: Number(ch.isPublished),
        createdAt: Number(ch.createdAt),
        updatedAt: incomingUpdated,
      };
      if (!existing) {
        await tx.insert(schema.roadmapChapters).values(rowValues).onConflictDoNothing();
      } else if (incomingUpdated > existing.updatedAt) {
        await tx
          .update(schema.roadmapChapters)
          .set(rowValues)
          .where(eq(schema.roadmapChapters.id, rowValues.id));
      }
    }

    for (const m of tables.roadmap_milestones || []) {
      await tx
        .insert(schema.roadmapMilestones)
        .values({
          id: String(m.id),
          chapterId: String(m.chapterId),
          title: String(m.title),
          description: m.description ? String(m.description) : null,
          technologiesJson: String(m.technologiesJson || '[]'),
          status: String(m.status),
          timeframe: m.timeframe ? String(m.timeframe) : null,
          displayOrder: Number(m.displayOrder),
          createdAt: Number(m.createdAt),
          updatedAt: Number(m.updatedAt),
        })
        .onConflictDoNothing();
    }

    for (const r of tables.resume_roles || []) {
      await tx
        .insert(schema.resumeRoles)
        .values({
          id: String(r.id),
          roleName: String(r.roleName),
          shortDescription: r.shortDescription ? String(r.shortDescription) : null,
          isPublished: Number(r.isPublished),
          displayOrder: Number(r.displayOrder),
          createdAt: Number(r.createdAt),
          updatedAt: Number(r.updatedAt),
        })
        .onConflictDoNothing();
    }

    for (const rf of tables.resume_files || []) {
      await tx
        .insert(schema.resumeFiles)
        .values({
          id: String(rf.id),
          roleId: String(rf.roleId),
          originalFilename: String(rf.originalFilename),
          storageKey: String(rf.storageKey),
          storageProvider: String(rf.storageProvider),
          mimeType: String(rf.mimeType),
          sizeBytes: Number(rf.sizeBytes),
          isActive: Number(rf.isActive),
          uploadedAt: Number(rf.uploadedAt),
        })
        .onConflictDoNothing();
    }

    for (const msg of tables.contact_messages || []) {
      await tx
        .insert(schema.contactMessages)
        .values({
          id: String(msg.id),
          fullName: String(msg.fullName),
          email: String(msg.email),
          phone: msg.phone ? String(msg.phone) : null,
          organization: msg.organization ? String(msg.organization) : null,
          subject: msg.subject ? String(msg.subject) : null,
          message: String(msg.message),
          isRead: Number(msg.isRead),
          ipHash: msg.ipHash ? String(msg.ipHash) : null,
          createdAt: Number(msg.createdAt),
        })
        .onConflictDoNothing();
    }

    for (const gh of tables.github_repository_selections || []) {
      await tx
        .insert(schema.githubRepositorySelections)
        .values({
          id: String(gh.id),
          githubRepoId: Number(gh.githubRepoId),
          repositoryName: String(gh.repositoryName),
          fullName: String(gh.fullName),
          repositoryUrl: String(gh.repositoryUrl),
          defaultDescription: gh.defaultDescription ? String(gh.defaultDescription) : null,
          descriptionOverride: gh.descriptionOverride ? String(gh.descriptionOverride) : null,
          language: gh.language ? String(gh.language) : null,
          starsCount: Number(gh.starsCount),
          forksCount: Number(gh.forksCount),
          isArchived: Number(gh.isArchived),
          visibility: String(gh.visibility),
          githubUpdatedAt: String(gh.githubUpdatedAt),
          isSelected: Number(gh.isSelected),
          isVisible: Number(gh.isVisible),
          isFeatured: Number(gh.isFeatured),
          isAvailable: Number(gh.isAvailable),
          displayOrder: Number(gh.displayOrder),
          createdAt: Number(gh.createdAt),
          updatedAt: Number(gh.updatedAt),
        })
        .onConflictDoNothing();
    }

    for (const obj of tables.stored_objects || []) {
      const archivePath = String(obj.archivePath || '');
      const buf = entries.get(archivePath);
      if (!buf) {
        throw new Error(`Missing stored object binary in ZIP archive: ${archivePath}`);
      }
      const actualHash = sha256Hex(buf);
      if (obj.sha256 && actualHash !== String(obj.sha256)) {
        throw new Error(`SHA-256 mismatch for ${obj.storageKey} in ZIP archive`);
      }
      expectedBlobs.push({
        storageKey: String(obj.storageKey),
        sha256: actualHash,
        sizeBytes: buf.length,
      });
      await tx
        .insert(schema.storedObjects)
        .values({
          storageKey: String(obj.storageKey),
          bucketType: String(obj.bucketType),
          mimeType: String(obj.mimeType),
          sizeBytes: buf.length,
          originalFilename: String(obj.originalFilename),
          data: buf,
          createdAt: Number(obj.createdAt),
        })
        .onConflictDoNothing();
    }
  });

  return expectedBlobs;
}

async function main() {
  const { sqlitePath, zipPath } = parseArgs(process.argv.slice(2));
  const expectedBlobs: Array<{ storageKey: string; sha256: string; sizeBytes: number }> = [];

  if (sqlitePath && fs.existsSync(sqlitePath)) {
    console.log(`[migrate] Importing SQLite source: ${sqlitePath}`);
    expectedBlobs.push(...(await importFromSqlite(sqlitePath)));
  }

  if (zipPath && fs.existsSync(zipPath)) {
    console.log(`[migrate] Merging Admin CMS ZIP export: ${zipPath}`);
    expectedBlobs.push(...(await importFromZipArchive(zipPath)));
  }

  // Verify stored object checksums in PostgreSQL
  for (const expected of expectedBlobs) {
    const [row] = await db
      .select()
      .from(schema.storedObjects)
      .where(eq(schema.storedObjects.storageKey, expected.storageKey));
    if (!row) {
      throw new Error(`Post-migration check failed: missing ${expected.storageKey} in Cloud SQL`);
    }
    const buf = Buffer.isBuffer(row.data) ? row.data : Buffer.from(row.data);
    if (sha256Hex(buf) !== expected.sha256 || buf.length !== expected.sizeBytes) {
      throw new Error(`Post-migration SHA-256 mismatch for ${expected.storageKey}`);
    }
  }

  const counts = {
    admin_users: (await db.select().from(schema.adminUsers)).length,
    about_content: (await db.select().from(schema.aboutContent)).length,
    projects: (await db.select().from(schema.projects)).length,
    project_images: (await db.select().from(schema.projectImages)).length,
    roadmap_chapters: (await db.select().from(schema.roadmapChapters)).length,
    roadmap_milestones: (await db.select().from(schema.roadmapMilestones)).length,
    resume_roles: (await db.select().from(schema.resumeRoles)).length,
    resume_files: (await db.select().from(schema.resumeFiles)).length,
    contact_messages: (await db.select().from(schema.contactMessages)).length,
    github_repository_selections: (await db.select().from(schema.githubRepositorySelections)).length,
    stored_objects: (await db.select().from(schema.storedObjects)).length,
  };

  console.log('[migrate] Cloud SQL PostgreSQL migration verified cleanly:', JSON.stringify(counts, null, 2));
  await closeDatabase();
}

main().catch(async (err) => {
  console.error('[migrate] Migration failed:', err);
  await closeDatabase();
  process.exit(1);
});

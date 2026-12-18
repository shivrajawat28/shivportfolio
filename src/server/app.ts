import crypto from 'crypto';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import { asc, count, desc, eq, or } from 'drizzle-orm';
import {
  CANONICAL_FERTOBOT_GITHUB_URL,
  CANONICAL_FERTOBOT_SLUG,
  db as defaultDb,
  ensureFertobotSlugMigration,
  LEGACY_FERTOBOT_SLUG,
  type AppDatabase,
} from '../db/index.ts';
import * as schema from '../db/schema.ts';
import { getOrCreateUser } from '../db/users.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  clearSessionCookie,
  createAdminSession,
  hashToken,
  requireAdminAuth,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  type AuthenticatedAdminRequest,
} from './auth.ts';
import { SlidingWindowRateLimiter } from './rateLimit.ts';
import {
  deleteStoredObject,
  getActiveStorageDriver,
  readObjectBuffer,
  uploadObject,
} from './storage.ts';
import {
  isValidEmail,
  MAX_IMAGE_BYTES,
  MAX_PDF_BYTES,
  sanitizeOptionalHttpUrl,
  slugify,
  validateImageUpload,
  validatePdfUpload,
} from './validation.ts';
import { notifyAdminNewContactMessage } from './notifications.ts';
import {
  getAdminGitHubRepositories,
  getPublicCuratedGitHubRepos,
  GITHUB_ACCOUNT_USERNAME,
  GITHUB_PROFILE_URL,
  GitHubValidationError,
  saveGitHubSelections,
  updateGitHubRepositoryOrder,
} from './github.ts';
import { buildAdminCmsExportArchive } from './exportArchive.ts';
import {
  buildLlmsTxt,
  buildRobotsTxt,
  buildSitemapXml,
  getCanonicalSiteOrigin,
  loadPublicSeoData,
} from './seo.ts';

export interface CreateApiAppOptions {
  db?: AppDatabase;
  disableRateLimit?: boolean;
  fetchImpl?: typeof fetch;
}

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

function asyncHandler<TReq extends Request = Request>(
  fn: (req: TReq, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req as TReq, res, next)).catch(next);
  };
}

function isDatabaseConnectivityError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const code = (err as { code?: unknown }).code;
  const msg = err.message.toLowerCase();
  if (
    code === 'ECONNREFUSED' ||
    code === 'ENOTFOUND' ||
    code === 'ETIMEDOUT' ||
    code === 'ECONNRESET' ||
    code === '57P01' ||
    code === '57P03' ||
    code === '53300'
  ) {
    return true;
  }
  return (
    msg.includes('connection terminated') ||
    msg.includes('timeout exceeded when trying to connect') ||
    msg.includes('database operation failed') ||
    msg.includes('cloud sql postgresql configuration missing')
  );
}

export function createApiApp(options: CreateApiAppOptions = {}) {
  const db = options.db ?? defaultDb;
  const fetchImpl = options.fetchImpl || globalThis.fetch;

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  const loginLimiter = new SlidingWindowRateLimiter(5, 15 * 60 * 1000);
  const contactLimiter = new SlidingWindowRateLimiter(5, 15 * 60 * 1000);

  const imageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_IMAGE_BYTES },
  });

  const pdfUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_PDF_BYTES },
  });

  const authGuard = requireAdminAuth(db);

  // -----------------------------
  // CRAWLER, SITEMAP & AI DISCOVERY ENDPOINTS
  // -----------------------------

  app.get('/robots.txt', (_req: Request, res: Response) => {
    const origin = getCanonicalSiteOrigin();
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buildRobotsTxt(origin));
  });

  app.get(
    '/sitemap.xml',
    asyncHandler(async (_req: Request, res: Response) => {
      const origin = getCanonicalSiteOrigin();
      const data = await loadPublicSeoData(db);
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=1800');
      res.send(buildSitemapXml(origin, data));
    })
  );

  app.get(
    '/llms.txt',
    asyncHandler(async (_req: Request, res: Response) => {
      const origin = getCanonicalSiteOrigin();
      const data = await loadPublicSeoData(db);
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=1800');
      res.send(buildLlmsTxt(origin, data));
    })
  );

  // Prevent search indexing of internal JSON APIs while allowing public image assets
  app.use('/api', (req, res, next) => {
    if (!req.path.startsWith('/assets/public/')) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    next();
  });

  // -----------------------------
  // PUBLIC HEALTH & PORTFOLIO API
  // -----------------------------

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.use('/api/admin', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    next();
  });

  app.get(
    '/api/portfolio',
    asyncHandler(async (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');

      await ensureFertobotSlugMigration(db).catch(() => {});

      const [
        aboutRows,
        publishedProjects,
        allProjectImages,
        publishedChapters,
        allMilestones,
      ] = await Promise.all([
        db
          .select()
          .from(schema.aboutContent)
          .where(eq(schema.aboutContent.id, 'primary')),
        db
          .select()
          .from(schema.projects)
          .where(eq(schema.projects.isPublished, 1))
          .orderBy(asc(schema.projects.displayOrder), desc(schema.projects.createdAt)),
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
      ]);

      const [about] = aboutRows;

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
      const formattedProjects = publishedProjects.map((proj) => {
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

      const formattedRoadmap = publishedChapters.map((ch) => ({
        id: ch.id,
        chapterNumber: ch.chapterNumber,
        title: ch.title,
        shortDescription: ch.shortDescription,
        detailedDescription: ch.detailedDescription,
        status: ch.status,
        timeframe: ch.timeframe,
        milestones: milestonesByChapter.get(ch.id) || [],
      }));

      res.json({
        about: about || null,
        projects: formattedProjects,
        roadmap: formattedRoadmap,
      });
    })
  );

  app.get(
    '/api/resumes',
    asyncHandler(async (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const [publishedRoles, activeFiles] = await Promise.all([
        db
          .select()
          .from(schema.resumeRoles)
          .where(eq(schema.resumeRoles.isPublished, 1))
          .orderBy(asc(schema.resumeRoles.displayOrder)),
        db
          .select()
          .from(schema.resumeFiles)
          .where(eq(schema.resumeFiles.isActive, 1)),
      ]);

      const fileByRoleId = new Map(activeFiles.map((f) => [f.roleId, f]));

      // Never expose roles without an active resume file
      const availableRoles = publishedRoles
        .filter((role) => fileByRoleId.has(role.id))
        .map((role) => {
          const file = fileByRoleId.get(role.id)!;
          return {
            id: role.id,
            roleName: role.roleName,
            shortDescription: role.shortDescription,
            originalFilename: file.originalFilename,
            updatedAt: file.uploadedAt,
            viewUrl: `/api/resumes/${encodeURIComponent(role.id)}/file`,
            downloadUrl: `/api/resumes/${encodeURIComponent(role.id)}/file?download=1`,
          };
        });

      res.json({ roles: availableRoles });
    })
  );

  app.get(
    '/api/resumes/:roleId/file',
    asyncHandler(async (req: Request, res: Response) => {
      const roleId = String(req.params.roleId || '');
      const [role] = await db
        .select()
        .from(schema.resumeRoles)
        .where(eq(schema.resumeRoles.id, roleId));

      if (!role || role.isPublished !== 1) {
        res.status(404).json({ error: 'Resume not found.' });
        return;
      }

      const roleFiles = await db
        .select()
        .from(schema.resumeFiles)
        .where(eq(schema.resumeFiles.roleId, role.id));
      const activeFile = roleFiles.find((f) => f.isActive === 1);

      if (!activeFile) {
        res.status(404).json({ error: 'Resume PDF not available.' });
        return;
      }

      const obj = await readObjectBuffer({
        db,
        storageKey: activeFile.storageKey,
        storageProvider: activeFile.storageProvider,
        bucketType: 'private',
      });

      if (!obj) {
        res.status(404).json({ error: 'Stored resume file missing.' });
        return;
      }

      const isDownload = req.query.download === '1';
      const safeName = activeFile.originalFilename.replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `${isDownload ? 'attachment' : 'inline'}; filename="${safeName}"`
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(obj.buffer);
    })
  );

  app.get(
    '/api/assets/public/*',
    asyncHandler(async (req: Request, res: Response) => {
      const rawParam = String((req.params as Record<string, string>)[0] || '');
      let storageKey = rawParam;
      if (storageKey.includes('%')) {
        try {
          storageKey = decodeURIComponent(storageKey);
        } catch {
          // Retain raw key if '%' appears literally
        }
      }

      if (!storageKey.startsWith('public/') || storageKey.includes('..')) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const driver = getActiveStorageDriver();
      const obj = await readObjectBuffer({
        db,
        storageKey,
        storageProvider: driver,
        bucketType: 'public',
      });

      if (!obj) {
        // Check DB fallback in case item was stored while driver was db
        const dbFallback = await readObjectBuffer({
          db,
          storageKey,
          storageProvider: 'db',
          bucketType: 'public',
        });
        if (!dbFallback) {
          res.status(404).json({ error: 'Asset not found.' });
          return;
        }
        res.setHeader('Content-Type', dbFallback.mimeType);
        res.setHeader('Content-Length', String(dbFallback.buffer.length));
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.send(dbFallback.buffer);
        return;
      }

      res.setHeader('Content-Type', obj.mimeType);
      res.setHeader('Content-Length', String(obj.buffer.length));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.send(obj.buffer);
    })
  );

  app.get(
    '/api/github/repos',
    asyncHandler(async (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const repos = await getPublicCuratedGitHubRepos(db);
      res.json({
        source: 'curated',
        username: GITHUB_ACCOUNT_USERNAME,
        profileUrl: GITHUB_PROFILE_URL,
        repos,
      });
    })
  );

  app.post(
    '/api/contact',
    asyncHandler(async (req: Request, res: Response) => {
      if (!options.disableRateLimit) {
        const rateKey = req.ip || 'unknown';
        const limitCheck = contactLimiter.check(rateKey);
        if (!limitCheck.allowed) {
          res.setHeader('Retry-After', String(limitCheck.retryAfterSeconds));
          res.status(429).json({
            error:
              'Too many contact submissions. Please wait a few minutes and try again.',
          });
          return;
        }
      }

      const body = req.body || {};

      // Silent spam honeypot check
      if (typeof body.website === 'string' && body.website.trim().length > 0) {
        res.status(400).json({ error: 'Invalid submission.' });
        return;
      }

      const fullName =
        typeof body.fullName === 'string' ? body.fullName.trim() : '';
      const email = typeof body.email === 'string' ? body.email.trim() : '';
      const phone =
        typeof body.phone === 'string' ? body.phone.trim().slice(0, 40) : '';
      const organization =
        typeof body.organization === 'string'
          ? body.organization.trim().slice(0, 120)
          : '';
      const subject =
        typeof body.subject === 'string' ? body.subject.trim().slice(0, 160) : '';
      const message =
        typeof body.message === 'string' ? body.message.trim() : '';

      if (fullName.length < 2 || fullName.length > 120) {
        res.status(400).json({
          error: 'Please enter your full name (2–120 characters).',
        });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please provide a valid email address.' });
        return;
      }
      if (message.length < 10 || message.length > 5000) {
        res.status(400).json({
          error: 'Message must be between 10 and 5000 characters.',
        });
        return;
      }

      const id = crypto.randomUUID();
      const createdAt = Date.now();
      const ipHash = crypto
        .createHash('sha256')
        .update(req.ip || 'unknown')
        .digest('hex')
        .slice(0, 16);

      await db.insert(schema.contactMessages).values({
        id,
        fullName,
        email,
        phone: phone || null,
        organization: organization || null,
        subject: subject || null,
        message,
        isRead: 0,
        ipHash,
        createdAt,
      });

      // Optional email notification (best-effort, non-blocking)
      void notifyAdminNewContactMessage({
        messageId: id,
        fullName,
        email,
        phone: phone || null,
        organization: organization || null,
        subject: subject || null,
        message,
      });

      res.status(201).json({
        id,
        createdAt,
        message: 'Your message has been received and saved.',
      });
    })
  );

  // -----------------------------
  // ADMIN AUTHENTICATION ROUTES
  // (No public signup/register route)
  // -----------------------------

  app.get(
    '/api/admin/auth/me',
    asyncHandler(async (req: Request, res: Response) => {
      const [adminCountRow] = await db
        .select({ value: count() })
        .from(schema.adminUsers);
      const adminConfigured = Boolean(
        adminCountRow && Number(adminCountRow.value) > 0
      );

      const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
      if (!rawToken || typeof rawToken !== 'string') {
        res.json({ authenticated: false, adminConfigured });
        return;
      }

      const tokenHash = hashToken(rawToken);
      const [session] = await db
        .select()
        .from(schema.sessions)
        .where(eq(schema.sessions.tokenHash, tokenHash));

      if (!session || session.expiresAt <= Date.now()) {
        if (session) {
          await db
            .delete(schema.sessions)
            .where(eq(schema.sessions.id, session.id));
        }
        res.json({ authenticated: false, adminConfigured });
        return;
      }

      const [adminUser] = await db
        .select({
          id: schema.adminUsers.id,
          username: schema.adminUsers.username,
          email: schema.adminUsers.email,
        })
        .from(schema.adminUsers)
        .where(eq(schema.adminUsers.id, session.adminUserId));

      if (!adminUser) {
        res.json({ authenticated: false, adminConfigured });
        return;
      }

      res.json({
        authenticated: true,
        adminConfigured,
        adminUser,
        csrfToken: session.csrfToken,
      });
    })
  );

  app.post(
    '/api/admin/auth/login',
    asyncHandler(async (req: Request, res: Response) => {
      if (!options.disableRateLimit) {
        const rateKey = req.ip || 'unknown';
        const limitCheck = loginLimiter.check(rateKey);
        if (!limitCheck.allowed) {
          res.setHeader('Retry-After', String(limitCheck.retryAfterSeconds));
          res.status(429).json({
            error: 'Too many login attempts. Please wait before trying again.',
          });
          return;
        }
      }

      const identifier =
        typeof req.body?.identifier === 'string'
          ? req.body.identifier.trim().toLowerCase()
          : '';
      const password =
        typeof req.body?.password === 'string' ? req.body.password : '';

      if (!identifier || !password) {
        res.status(400).json({ error: 'Email/username and password are required.' });
        return;
      }

      const [user] = await db
        .select()
        .from(schema.adminUsers)
        .where(
          or(
            eq(schema.adminUsers.email, identifier),
            eq(schema.adminUsers.username, identifier)
          )
        );

      if (!user) {
        res.status(401).json({ error: 'Invalid credentials.' });
        return;
      }

      const matches = await bcrypt.compare(password, user.passwordHash);
      if (!matches) {
        res.status(401).json({ error: 'Invalid credentials.' });
        return;
      }

      const { rawToken, csrfToken } = await createAdminSession(db, user.id, req);
      setSessionCookie(res, rawToken, req);

      res.json({
        adminUser: {
          id: user.id,
          username: user.username,
          email: user.email,
        },
        csrfToken,
      });
    })
  );

  app.post(
    '/api/admin/auth/firebase',
    asyncHandler(async (req: Request, res: Response) => {
      if (!options.disableRateLimit) {
        const rateKey = req.ip || 'unknown';
        const limitCheck = loginLimiter.check(rateKey);
        if (!limitCheck.allowed) {
          res.setHeader('Retry-After', String(limitCheck.retryAfterSeconds));
          res.status(429).json({
            error: 'Too many login attempts. Please wait before trying again.',
          });
          return;
        }
      }

      const authHeader = req.headers.authorization || '';
      const match = authHeader.match(/^Bearer\s+(.+)$/i);
      const idToken = match?.[1]?.trim();

      if (!idToken) {
        res.status(401).json({ error: 'Missing Firebase ID token.' });
        return;
      }

      let decoded: { uid: string; email?: string; email_verified?: boolean };
      try {
        decoded = await adminAuth.verifyIdToken(idToken);
      } catch (err) {
        console.warn('[auth] Invalid Firebase ID token rejected:', {
          message: err instanceof Error ? err.message : 'Unknown error',
        });
        res.status(401).json({ error: 'Invalid or expired Google sign-in token.' });
        return;
      }

      const email = decoded.email?.trim().toLowerCase();
      if (!email || !decoded.email_verified) {
        res.status(403).json({
          error: 'A verified Google email address is required for admin access.',
        });
        return;
      }

      const [adminUser] = await db
        .select()
        .from(schema.adminUsers)
        .where(eq(schema.adminUsers.email, email));

      if (!adminUser) {
        console.warn('[auth] Rejected unauthorized Google account for admin login:', {
          email,
        });
        res.status(403).json({
          error: 'This Google account is not authorized as a CMS administrator.',
          code: 'ADMIN_NOT_AUTHORIZED',
        });
        return;
      }

      // Sync authenticated admin record into users table & link firebaseUid
      await getOrCreateUser(decoded.uid, email, db);
      if (adminUser.firebaseUid !== decoded.uid) {
        await db
          .update(schema.adminUsers)
          .set({ firebaseUid: decoded.uid, updatedAt: Date.now() })
          .where(eq(schema.adminUsers.id, adminUser.id));
      }

      const { rawToken, csrfToken } = await createAdminSession(
        db,
        adminUser.id,
        req
      );
      setSessionCookie(res, rawToken, req);

      res.json({
        adminUser: {
          id: adminUser.id,
          username: adminUser.username,
          email: adminUser.email,
        },
        csrfToken,
      });
    })
  );

  app.post(
    '/api/admin/auth/logout',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      if (req.adminSession) {
        await db
          .delete(schema.sessions)
          .where(eq(schema.sessions.id, req.adminSession.id));
      }
      clearSessionCookie(res, req);
      res.json({ ok: true });
    })
  );

  // -----------------------------
  // PROTECTED ADMIN CMS ENDPOINTS
  // -----------------------------

  app.get(
    '/api/admin/overview',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (_req, res) => {
      const [
        allProjects,
        allMessages,
        allRoles,
        aboutRows,
        allChapters,
        allGithubSelections,
      ] = await Promise.all([
        db.select().from(schema.projects),
        db.select().from(schema.contactMessages),
        db.select().from(schema.resumeRoles),
        db
          .select()
          .from(schema.aboutContent)
          .where(eq(schema.aboutContent.id, 'primary')),
        db.select().from(schema.roadmapChapters),
        db.select().from(schema.githubRepositorySelections),
      ]);

      const [about] = aboutRows;
      const publishedProjects = allProjects.filter((p) => p.isPublished === 1).length;
      const draftProjects = allProjects.length - publishedProjects;
      const totalMessages = allMessages.length;
      const unreadMessages = allMessages.filter((m) => m.isRead === 0).length;
      const selectedGithubReposCount = allGithubSelections.filter(
        (g) => g.isSelected === 1 && g.isVisible === 1 && g.isAvailable === 1
      ).length;

      const timestamps = [
        about?.updatedAt || 0,
        ...allProjects.map((p) => p.updatedAt),
        ...allChapters.map((c) => c.updatedAt),
        ...allRoles.map((r) => r.updatedAt),
        ...allGithubSelections.map((g) => g.updatedAt),
      ].filter((t) => t > 0);

      const lastContentUpdate =
        timestamps.length > 0 ? Math.max(...timestamps) : null;

      res.json({
        publishedProjects,
        draftProjects,
        totalMessages,
        unreadMessages,
        resumeRolesCount: allRoles.length,
        roadmapChaptersCount: allChapters.length,
        selectedGithubReposCount,
        lastContentUpdate,
        storageDriver: getActiveStorageDriver(),
      });
    })
  );

  // --- Image Upload ---
  app.post(
    '/api/admin/upload/image',
    authGuard,
    imageUpload.single('file'),
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No image file provided.' });
        return;
      }

      const validation = validateImageUpload(
        file.buffer,
        file.mimetype,
        file.originalname
      );
      if (!validation.valid) {
        res.status(400).json({ error: validation.error });
        return;
      }

      const stored = await uploadObject({
        db,
        buffer: file.buffer,
        mimeType: validation.mimeType,
        originalFilename: file.originalname,
        bucketType: 'public',
      });

      res.status(201).json({
        url: stored.publicUrl,
        storageKey: stored.storageKey,
        storageProvider: stored.storageProvider,
      });
    })
  );

  // --- About Management ---
  app.get(
    '/api/admin/about',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (_req, res) => {
      const [about] = await db
        .select()
        .from(schema.aboutContent)
        .where(eq(schema.aboutContent.id, 'primary'));
      res.json({ about: about || null });
    })
  );

  app.put(
    '/api/admin/about',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const body = req.body || {};
      const [existing] = await db
        .select()
        .from(schema.aboutContent)
        .where(eq(schema.aboutContent.id, 'primary'));

      if (!existing) {
        res.status(404).json({ error: 'About record not found.' });
        return;
      }

      const nextEmail =
        typeof body.email === 'string' && body.email.trim()
          ? body.email.trim()
          : existing.email;

      if (!isValidEmail(nextEmail)) {
        res.status(400).json({ error: 'Invalid email address.' });
        return;
      }

      const githubUrl =
        sanitizeOptionalHttpUrl(body.githubUrl) || existing.githubUrl;
      const linkedinUrl =
        sanitizeOptionalHttpUrl(body.linkedinUrl) || existing.linkedinUrl;

      const updated = {
        name:
          typeof body.name === 'string' && body.name.trim()
            ? body.name.trim()
            : existing.name,
        professionalTitle:
          typeof body.professionalTitle === 'string' &&
          body.professionalTitle.trim()
            ? body.professionalTitle.trim()
            : existing.professionalTitle,
        secondaryPositioning:
          typeof body.secondaryPositioning === 'string'
            ? body.secondaryPositioning.trim()
            : existing.secondaryPositioning,
        education:
          typeof body.education === 'string'
            ? body.education.trim()
            : existing.education,
        college:
          typeof body.college === 'string'
            ? body.college.trim()
            : existing.college,
        location:
          typeof body.location === 'string' && body.location.trim()
            ? body.location.trim()
            : existing.location,
        email: nextEmail,
        githubUrl,
        githubUsername:
          typeof body.githubUsername === 'string' && body.githubUsername.trim()
            ? body.githubUsername.trim()
            : existing.githubUsername,
        linkedinUrl,
        heroTagline:
          typeof body.heroTagline === 'string' && body.heroTagline.trim()
            ? body.heroTagline.trim()
            : existing.heroTagline,
        aboutHeading:
          typeof body.aboutHeading === 'string' && body.aboutHeading.trim()
            ? body.aboutHeading.trim()
            : existing.aboutHeading,
        shortBio:
          typeof body.shortBio === 'string' && body.shortBio.trim()
            ? body.shortBio.trim()
            : existing.shortBio,
        personalPhilosophy:
          typeof body.personalPhilosophy === 'string'
            ? body.personalPhilosophy.trim()
            : existing.personalPhilosophy,
        secondaryDescription:
          typeof body.secondaryDescription === 'string'
            ? body.secondaryDescription.trim()
            : existing.secondaryDescription,
        portraitUrl:
          typeof body.portraitUrl === 'string' && body.portraitUrl.trim()
            ? body.portraitUrl.trim()
            : existing.portraitUrl,
        updatedAt: Date.now(),
      };

      const [fresh] = await db
        .update(schema.aboutContent)
        .set(updated)
        .where(eq(schema.aboutContent.id, 'primary'))
        .returning();

      res.json({ about: fresh });
    })
  );

  // --- Projects Management (Full CRUD) ---
  app.get(
    '/api/admin/projects',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (_req, res) => {
      const [allProjects, allImages] = await Promise.all([
        db
          .select()
          .from(schema.projects)
          .orderBy(asc(schema.projects.displayOrder), desc(schema.projects.createdAt)),
        db
          .select()
          .from(schema.projectImages)
          .orderBy(asc(schema.projectImages.displayOrder)),
      ]);

      const imagesByProject = new Map<string, typeof allImages>();
      for (const img of allImages) {
        const list = imagesByProject.get(img.projectId) || [];
        list.push(img);
        imagesByProject.set(img.projectId, list);
      }

      res.json({
        projects: allProjects.map((p) => ({
          ...p,
          technologies: parseJsonArray(p.technologiesJson),
          featured: p.featured === 1,
          isPublished: p.isPublished === 1,
          screenshots: imagesByProject.get(p.id) || [],
        })),
      });
    })
  );

  app.post(
    '/api/admin/projects',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const body = req.body || {};
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const shortDescription =
        typeof body.shortDescription === 'string'
          ? body.shortDescription.trim()
          : '';
      const fullDescription =
        typeof body.fullDescription === 'string'
          ? body.fullDescription.trim()
          : shortDescription;
      const category =
        typeof body.category === 'string' && body.category.trim()
          ? body.category.trim()
          : 'Machine Learning';

      if (!title || !shortDescription) {
        res.status(400).json({
          error: 'Project title and short description are required.',
        });
        return;
      }

      const technologies = Array.isArray(body.technologies)
        ? body.technologies
            .filter((t: unknown): t is string => typeof t === 'string')
            .map((t: string) => t.trim())
            .filter(Boolean)
        : [];

      const coverImageUrl =
        typeof body.coverImageUrl === 'string'
          ? body.coverImageUrl.trim()
          : '';

      const id = crypto.randomUUID();
      const baseSlug = slugify(title);
      const slug = `${baseSlug}-${id.slice(0, 6)}`;
      const now = Date.now();

      const [existingCount] = await db
        .select({ value: count() })
        .from(schema.projects);

      const displayOrder =
        typeof body.displayOrder === 'number'
          ? body.displayOrder
          : Number(existingCount?.value || 0);

      const screenshots = Array.isArray(body.screenshots) ? body.screenshots : [];

      await db.transaction(async (tx) => {
        await tx.insert(schema.projects).values({
          id,
          slug,
          title,
          fullName:
            typeof body.fullName === 'string' && body.fullName.trim()
              ? body.fullName.trim()
              : null,
          shortDescription,
          fullDescription,
          category,
          categoryLabel:
            typeof body.categoryLabel === 'string' && body.categoryLabel.trim()
              ? body.categoryLabel.trim().toUpperCase()
              : category.toUpperCase(),
          technologiesJson: JSON.stringify(technologies),
          coverImageUrl,
          githubUrl: sanitizeOptionalHttpUrl(body.githubUrl),
          liveUrl: sanitizeOptionalHttpUrl(body.liveUrl),
          statusLabel:
            typeof body.statusLabel === 'string' && body.statusLabel.trim()
              ? body.statusLabel.trim()
              : 'Project',
          featured: body.featured ? 1 : 0,
          isPublished: body.isPublished === false ? 0 : 1,
          displayOrder,
          projectDate:
            typeof body.projectDate === 'string' && body.projectDate.trim()
              ? body.projectDate.trim()
              : new Date().getFullYear().toString(),
          createdAt: now,
          updatedAt: now,
        });

        for (let idx = 0; idx < screenshots.length; idx++) {
          const shot = screenshots[idx] as { imageUrl?: string; caption?: string };
          if (typeof shot?.imageUrl === 'string' && shot.imageUrl.trim()) {
            await tx.insert(schema.projectImages).values({
              id: crypto.randomUUID(),
              projectId: id,
              imageUrl: shot.imageUrl.trim(),
              caption:
                typeof shot.caption === 'string' && shot.caption.trim()
                  ? shot.caption.trim()
                  : `${title} Visual ${idx + 1}`,
              displayOrder: idx,
              createdAt: now,
            });
          }
        }
      });

      res.status(201).json({ id, slug });
    })
  );

  app.put(
    '/api/admin/projects/:id',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const id = String(req.params.id || '');
      const [existing] = await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.id, id));

      if (!existing) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }

      const body = req.body || {};
      const title =
        typeof body.title === 'string' && body.title.trim()
          ? body.title.trim()
          : existing.title;
      const shortDescription =
        typeof body.shortDescription === 'string' && body.shortDescription.trim()
          ? body.shortDescription.trim()
          : existing.shortDescription;
      const fullDescription =
        typeof body.fullDescription === 'string'
          ? body.fullDescription.trim()
          : existing.fullDescription;
      const category =
        typeof body.category === 'string' && body.category.trim()
          ? body.category.trim()
          : existing.category;

      const technologies = Array.isArray(body.technologies)
        ? body.technologies
            .filter((t: unknown): t is string => typeof t === 'string')
            .map((t: string) => t.trim())
            .filter(Boolean)
        : parseJsonArray(existing.technologiesJson);

      const now = Date.now();
      await db.transaction(async (tx) => {
        await tx
          .update(schema.projects)
          .set({
            title,
            fullName:
              typeof body.fullName === 'string'
                ? body.fullName.trim() || null
                : existing.fullName,
            shortDescription,
            fullDescription,
            category,
            categoryLabel:
              typeof body.categoryLabel === 'string' && body.categoryLabel.trim()
                ? body.categoryLabel.trim().toUpperCase()
                : category.toUpperCase(),
            technologiesJson: JSON.stringify(technologies),
            coverImageUrl:
              typeof body.coverImageUrl === 'string'
                ? body.coverImageUrl.trim()
                : existing.coverImageUrl,
            githubUrl:
              body.githubUrl !== undefined
                ? sanitizeOptionalHttpUrl(body.githubUrl)
                : existing.githubUrl,
            liveUrl:
              body.liveUrl !== undefined
                ? sanitizeOptionalHttpUrl(body.liveUrl)
                : existing.liveUrl,
            statusLabel:
              typeof body.statusLabel === 'string' && body.statusLabel.trim()
                ? body.statusLabel.trim()
                : existing.statusLabel,
            featured:
              typeof body.featured === 'boolean'
                ? body.featured
                  ? 1
                  : 0
                : existing.featured,
            isPublished:
              typeof body.isPublished === 'boolean'
                ? body.isPublished
                  ? 1
                  : 0
                : existing.isPublished,
            displayOrder:
              typeof body.displayOrder === 'number'
                ? body.displayOrder
                : existing.displayOrder,
            projectDate:
              typeof body.projectDate === 'string'
                ? body.projectDate.trim() || null
                : existing.projectDate,
            updatedAt: now,
          })
          .where(eq(schema.projects.id, id));

        if (Array.isArray(body.screenshots)) {
          await tx
            .delete(schema.projectImages)
            .where(eq(schema.projectImages.projectId, id));
          for (let idx = 0; idx < body.screenshots.length; idx++) {
            const shot = body.screenshots[idx] as {
              imageUrl?: string;
              caption?: string;
            };
            if (typeof shot?.imageUrl === 'string' && shot.imageUrl.trim()) {
              await tx.insert(schema.projectImages).values({
                id: crypto.randomUUID(),
                projectId: id,
                imageUrl: shot.imageUrl.trim(),
                caption:
                  typeof shot.caption === 'string' && shot.caption.trim()
                    ? shot.caption.trim()
                    : `${title} Visual ${idx + 1}`,
                displayOrder: idx,
                createdAt: now,
              });
            }
          }
        }
      });

      res.json({ ok: true });
    })
  );

  app.patch(
    '/api/admin/projects/:id/publish',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const id = String(req.params.id || '');
      const [existing] = await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.id, id));

      if (!existing) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }

      const nextPublished =
        typeof req.body?.isPublished === 'boolean'
          ? req.body.isPublished
            ? 1
            : 0
          : existing.isPublished === 1
            ? 0
            : 1;

      await db
        .update(schema.projects)
        .set({ isPublished: nextPublished, updatedAt: Date.now() })
        .where(eq(schema.projects.id, id));

      res.json({ isPublished: nextPublished === 1 });
    })
  );

  app.delete(
    '/api/admin/projects/:id',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const id = String(req.params.id || '');
      const [existing] = await db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.id, id));

      if (!existing) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }

      await db.delete(schema.projects).where(eq(schema.projects.id, id));
      res.json({ ok: true });
    })
  );

  // --- GitHub Repository Showcase Manager ---
  app.get(
    '/api/admin/github/repos',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (_req, res) => {
      const result = await getAdminGitHubRepositories(db, fetchImpl);
      res.json(result);
    })
  );

  app.post(
    '/api/admin/github/refresh',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (_req, res) => {
      const result = await getAdminGitHubRepositories(db, fetchImpl);
      res.json(result);
    })
  );

  app.put(
    '/api/admin/github/selections',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      try {
        const result = await saveGitHubSelections(
          db,
          req.body?.selections,
          fetchImpl
        );
        res.json(result);
      } catch (err) {
        if (err instanceof GitHubValidationError) {
          res.status(err.status).json({
            error: err.message,
            code: 'INVALID_REPO_SELECTION',
          });
          return;
        }
        console.error('[github] Failed to persist GitHub repository selections:', {
          message: err instanceof Error ? err.message : 'Unknown error',
        });
        res.status(500).json({
          error: 'Database save failed. Your selections could not be saved.',
          code: 'DB_SAVE_FAILED',
        });
      }
    })
  );

  app.put(
    '/api/admin/github/order',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      try {
        await updateGitHubRepositoryOrder(db, req.body?.items);
        res.json({ ok: true, curated: await getPublicCuratedGitHubRepos(db) });
      } catch (err) {
        if (err instanceof GitHubValidationError) {
          res.status(err.status).json({
            error: err.message,
            code: 'INVALID_REPO_SELECTION',
          });
          return;
        }
        console.error('[github] Failed to persist GitHub repository order:', {
          message: err instanceof Error ? err.message : 'Unknown error',
        });
        res.status(500).json({
          error: 'Database save failed. Repository order could not be saved.',
          code: 'DB_SAVE_FAILED',
        });
      }
    })
  );

  // --- Roadmap Management ---
  app.get(
    '/api/admin/roadmap',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (_req, res) => {
      const [chapters, milestones] = await Promise.all([
        db
          .select()
          .from(schema.roadmapChapters)
          .orderBy(asc(schema.roadmapChapters.displayOrder)),
        db
          .select()
          .from(schema.roadmapMilestones)
          .orderBy(asc(schema.roadmapMilestones.displayOrder)),
      ]);

      const byChapter = new Map<string, typeof milestones>();
      for (const m of milestones) {
        const list = byChapter.get(m.chapterId) || [];
        list.push(m);
        byChapter.set(m.chapterId, list);
      }

      res.json({
        chapters: chapters.map((ch) => ({
          ...ch,
          isPublished: ch.isPublished === 1,
          milestones: (byChapter.get(ch.id) || []).map((m) => ({
            ...m,
            technologies: parseJsonArray(m.technologiesJson),
          })),
        })),
      });
    })
  );

  app.post(
    '/api/admin/roadmap/chapters',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const body = req.body || {};
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const shortDescription =
        typeof body.shortDescription === 'string'
          ? body.shortDescription.trim()
          : '';
      if (!title || !shortDescription) {
        res.status(400).json({
          error: 'Chapter title and short description are required.',
        });
        return;
      }

      const [existingCount] = await db
        .select({ value: count() })
        .from(schema.roadmapChapters);
      const order =
        typeof body.displayOrder === 'number'
          ? body.displayOrder
          : Number(existingCount?.value || 0);
      const chapterNumber =
        typeof body.chapterNumber === 'string' && body.chapterNumber.trim()
          ? body.chapterNumber.trim()
          : String(order + 1).padStart(2, '0');
      const status =
        typeof body.status === 'string' && body.status.trim()
          ? body.status.trim()
          : 'Upcoming';
      const now = Date.now();
      const id = crypto.randomUUID();
      const milestones = Array.isArray(body.milestones) ? body.milestones : [];

      await db.transaction(async (tx) => {
        await tx.insert(schema.roadmapChapters).values({
          id,
          chapterNumber,
          title,
          shortDescription,
          detailedDescription:
            typeof body.detailedDescription === 'string'
              ? body.detailedDescription.trim()
              : shortDescription,
          status,
          timeframe:
            typeof body.timeframe === 'string' && body.timeframe.trim()
              ? body.timeframe.trim()
              : null,
          displayOrder: order,
          isPublished: body.isPublished === false ? 0 : 1,
          createdAt: now,
          updatedAt: now,
        });

        for (let idx = 0; idx < milestones.length; idx++) {
          const m = milestones[idx] as { title?: string; status?: string };
          if (typeof m?.title === 'string' && m.title.trim()) {
            await tx.insert(schema.roadmapMilestones).values({
              id: crypto.randomUUID(),
              chapterId: id,
              title: m.title.trim(),
              description: null,
              technologiesJson: JSON.stringify([m.title.trim()]),
              status:
                typeof m.status === 'string' && m.status.trim()
                  ? m.status.trim()
                  : status,
              timeframe: null,
              displayOrder: idx,
              createdAt: now,
              updatedAt: now,
            });
          }
        }
      });

      res.status(201).json({ id });
    })
  );

  app.put(
    '/api/admin/roadmap/chapters/reorder',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const orderedIds = Array.isArray(req.body?.orderedIds)
        ? req.body.orderedIds.filter((id: unknown): id is string => typeof id === 'string')
        : [];
      const now = Date.now();
      await db.transaction(async (tx) => {
        for (let idx = 0; idx < orderedIds.length; idx++) {
          const chapterId = orderedIds[idx];
          await tx
            .update(schema.roadmapChapters)
            .set({
              displayOrder: idx,
              chapterNumber: String(idx + 1).padStart(2, '0'),
              updatedAt: now,
            })
            .where(eq(schema.roadmapChapters.id, chapterId));
        }
      });
      res.json({ ok: true });
    })
  );

  app.put(
    '/api/admin/roadmap/chapters/:id',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const id = String(req.params.id || '');
      const [existing] = await db
        .select()
        .from(schema.roadmapChapters)
        .where(eq(schema.roadmapChapters.id, id));
      if (!existing) {
        res.status(404).json({ error: 'Roadmap chapter not found.' });
        return;
      }

      const body = req.body || {};
      const now = Date.now();
      const status =
        typeof body.status === 'string' && body.status.trim()
          ? body.status.trim()
          : existing.status;

      await db.transaction(async (tx) => {
        await tx
          .update(schema.roadmapChapters)
          .set({
            chapterNumber:
              typeof body.chapterNumber === 'string' && body.chapterNumber.trim()
                ? body.chapterNumber.trim()
                : existing.chapterNumber,
            title:
              typeof body.title === 'string' && body.title.trim()
                ? body.title.trim()
                : existing.title,
            shortDescription:
              typeof body.shortDescription === 'string' &&
              body.shortDescription.trim()
                ? body.shortDescription.trim()
                : existing.shortDescription,
            detailedDescription:
              typeof body.detailedDescription === 'string'
                ? body.detailedDescription.trim()
                : existing.detailedDescription,
            status,
            timeframe:
              typeof body.timeframe === 'string'
                ? body.timeframe.trim() || null
                : existing.timeframe,
            isPublished:
              typeof body.isPublished === 'boolean'
                ? body.isPublished
                  ? 1
                  : 0
                : existing.isPublished,
            updatedAt: now,
          })
          .where(eq(schema.roadmapChapters.id, id));

        if (Array.isArray(body.milestones)) {
          await tx
            .delete(schema.roadmapMilestones)
            .where(eq(schema.roadmapMilestones.chapterId, id));
          for (let idx = 0; idx < body.milestones.length; idx++) {
            const m = body.milestones[idx] as { title?: string; status?: string };
            if (typeof m?.title === 'string' && m.title.trim()) {
              await tx.insert(schema.roadmapMilestones).values({
                id: crypto.randomUUID(),
                chapterId: id,
                title: m.title.trim(),
                description: null,
                technologiesJson: JSON.stringify([m.title.trim()]),
                status:
                  typeof m.status === 'string' && m.status.trim()
                    ? m.status.trim()
                    : status,
                timeframe: null,
                displayOrder: idx,
                createdAt: now,
                updatedAt: now,
              });
            }
          }
        }
      });

      res.json({ ok: true });
    })
  );

  app.delete(
    '/api/admin/roadmap/chapters/:id',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const id = String(req.params.id || '');
      const [existing] = await db
        .select()
        .from(schema.roadmapChapters)
        .where(eq(schema.roadmapChapters.id, id));
      if (!existing) {
        res.status(404).json({ error: 'Roadmap chapter not found.' });
        return;
      }

      await db
        .delete(schema.roadmapChapters)
        .where(eq(schema.roadmapChapters.id, id));
      res.json({ ok: true });
    })
  );

  // --- Resume Role & PDF Management ---
  app.get(
    '/api/admin/resumes',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (_req, res) => {
      const [roles, files] = await Promise.all([
        db
          .select()
          .from(schema.resumeRoles)
          .orderBy(asc(schema.resumeRoles.displayOrder)),
        db
          .select()
          .from(schema.resumeFiles)
          .orderBy(desc(schema.resumeFiles.uploadedAt)),
      ]);

      const activeFileByRole = new Map<string, (typeof files)[number]>();
      for (const f of files) {
        if (f.isActive === 1 && !activeFileByRole.has(f.roleId)) {
          activeFileByRole.set(f.roleId, f);
        }
      }

      res.json({
        roles: roles.map((role) => {
          const activeFile = activeFileByRole.get(role.id) || null;
          return {
            ...role,
            isPublished: role.isPublished === 1,
            activeFile: activeFile
              ? {
                  id: activeFile.id,
                  originalFilename: activeFile.originalFilename,
                  sizeBytes: activeFile.sizeBytes,
                  storageProvider: activeFile.storageProvider,
                  uploadedAt: activeFile.uploadedAt,
                  previewUrl: `/api/admin/resumes/files/${encodeURIComponent(activeFile.id)}/preview`,
                }
              : null,
          };
        }),
      });
    })
  );

  app.post(
    '/api/admin/resumes/roles',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const roleName =
        typeof req.body?.roleName === 'string' ? req.body.roleName.trim() : '';
      if (!roleName) {
        res.status(400).json({ error: 'Role name is required.' });
        return;
      }

      const [existingCount] = await db
        .select({ value: count() })
        .from(schema.resumeRoles);
      const now = Date.now();
      const id = crypto.randomUUID();

      await db.insert(schema.resumeRoles).values({
        id,
        roleName,
        shortDescription:
          typeof req.body?.shortDescription === 'string'
            ? req.body.shortDescription.trim() || null
            : null,
        isPublished: req.body?.isPublished === false ? 0 : 1,
        displayOrder:
          typeof req.body?.displayOrder === 'number'
            ? req.body.displayOrder
            : Number(existingCount?.value || 0),
        createdAt: now,
        updatedAt: now,
      });

      res.status(201).json({ id });
    })
  );

  app.put(
    '/api/admin/resumes/roles/reorder',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const orderedIds = Array.isArray(req.body?.orderedIds)
        ? req.body.orderedIds.filter((id: unknown): id is string => typeof id === 'string')
        : [];
      const now = Date.now();
      await db.transaction(async (tx) => {
        for (let idx = 0; idx < orderedIds.length; idx++) {
          const roleId = orderedIds[idx];
          await tx
            .update(schema.resumeRoles)
            .set({ displayOrder: idx, updatedAt: now })
            .where(eq(schema.resumeRoles.id, roleId));
        }
      });
      res.json({ ok: true });
    })
  );

  app.put(
    '/api/admin/resumes/roles/:id',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const id = String(req.params.id || '');
      const [existing] = await db
        .select()
        .from(schema.resumeRoles)
        .where(eq(schema.resumeRoles.id, id));
      if (!existing) {
        res.status(404).json({ error: 'Resume role not found.' });
        return;
      }

      const body = req.body || {};
      await db
        .update(schema.resumeRoles)
        .set({
          roleName:
            typeof body.roleName === 'string' && body.roleName.trim()
              ? body.roleName.trim()
              : existing.roleName,
          shortDescription:
            typeof body.shortDescription === 'string'
              ? body.shortDescription.trim() || null
              : existing.shortDescription,
          isPublished:
            typeof body.isPublished === 'boolean'
              ? body.isPublished
                ? 1
                : 0
              : existing.isPublished,
          updatedAt: Date.now(),
        })
        .where(eq(schema.resumeRoles.id, id));

      res.json({ ok: true });
    })
  );

  app.delete(
    '/api/admin/resumes/roles/:id',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const id = String(req.params.id || '');
      const [existing] = await db
        .select()
        .from(schema.resumeRoles)
        .where(eq(schema.resumeRoles.id, id));
      if (!existing) {
        res.status(404).json({ error: 'Resume role not found.' });
        return;
      }

      const files = await db
        .select()
        .from(schema.resumeFiles)
        .where(eq(schema.resumeFiles.roleId, id));

      await db.transaction(async (tx) => {
        for (const f of files) {
          if (f.storageProvider === 'db') {
            await tx
              .delete(schema.storedObjects)
              .where(eq(schema.storedObjects.storageKey, f.storageKey));
          }
        }
        await tx.delete(schema.resumeRoles).where(eq(schema.resumeRoles.id, id));
      });

      for (const f of files) {
        if (f.storageProvider !== 'db') {
          await deleteStoredObject({
            db,
            storageKey: f.storageKey,
            storageProvider: f.storageProvider,
            bucketType: 'private',
          });
        }
      }

      res.json({ ok: true });
    })
  );

  app.post(
    '/api/admin/resumes/roles/:id/upload',
    authGuard,
    pdfUpload.single('file'),
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const roleId = String(req.params.id || '');
      const [role] = await db
        .select()
        .from(schema.resumeRoles)
        .where(eq(schema.resumeRoles.id, roleId));
      if (!role) {
        res.status(404).json({ error: 'Resume role not found.' });
        return;
      }

      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No PDF file provided.' });
        return;
      }

      const validation = validatePdfUpload(
        file.buffer,
        file.mimetype,
        file.originalname
      );
      if (!validation.valid) {
        res.status(400).json({ error: validation.error });
        return;
      }

      const stored = await uploadObject({
        db,
        buffer: file.buffer,
        mimeType: 'application/pdf',
        originalFilename: file.originalname,
        bucketType: 'private',
      });

      const now = Date.now();
      const fileId = crypto.randomUUID();

      const priorFiles = await db
        .select()
        .from(schema.resumeFiles)
        .where(eq(schema.resumeFiles.roleId, roleId));

      await db.transaction(async (tx) => {
        for (const old of priorFiles) {
          if (old.storageProvider === 'db') {
            await tx
              .delete(schema.storedObjects)
              .where(eq(schema.storedObjects.storageKey, old.storageKey));
          }
          await tx
            .delete(schema.resumeFiles)
            .where(eq(schema.resumeFiles.id, old.id));
        }

        await tx.insert(schema.resumeFiles).values({
          id: fileId,
          roleId,
          originalFilename: file.originalname,
          storageKey: stored.storageKey,
          storageProvider: stored.storageProvider,
          mimeType: 'application/pdf',
          sizeBytes: file.buffer.length,
          isActive: 1,
          uploadedAt: now,
        });

        await tx
          .update(schema.resumeRoles)
          .set({ updatedAt: now })
          .where(eq(schema.resumeRoles.id, roleId));
      });

      for (const old of priorFiles) {
        if (old.storageProvider !== 'db') {
          await deleteStoredObject({
            db,
            storageKey: old.storageKey,
            storageProvider: old.storageProvider,
            bucketType: 'private',
          });
        }
      }

      res.status(201).json({
        fileId,
        originalFilename: file.originalname,
        sizeBytes: file.buffer.length,
        uploadedAt: now,
      });
    })
  );

  app.get(
    '/api/admin/resumes/files/:fileId/preview',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const fileId = String(req.params.fileId || '');
      const [fileRecord] = await db
        .select()
        .from(schema.resumeFiles)
        .where(eq(schema.resumeFiles.id, fileId));

      if (!fileRecord) {
        res.status(404).json({ error: 'Resume file not found.' });
        return;
      }

      const obj = await readObjectBuffer({
        db,
        storageKey: fileRecord.storageKey,
        storageProvider: fileRecord.storageProvider,
        bucketType: 'private',
      });

      if (!obj) {
        res.status(404).json({ error: 'Stored PDF missing.' });
        return;
      }

      const safeName = fileRecord.originalFilename.replace(/[^a-zA-Z0-9._-]/g, '_');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${safeName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(obj.buffer);
    })
  );

  // --- Contact Inbox Management ---
  app.get(
    '/api/admin/messages',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const status = String(req.query.status || 'all');
      const query = String(req.query.q || '').trim().toLowerCase();
      const sort = String(req.query.sort || 'newest');

      let messages = await db
        .select()
        .from(schema.contactMessages)
        .orderBy(
          sort === 'oldest'
            ? asc(schema.contactMessages.createdAt)
            : desc(schema.contactMessages.createdAt)
        );

      if (status === 'read') {
        messages = messages.filter((m) => m.isRead === 1);
      } else if (status === 'unread') {
        messages = messages.filter((m) => m.isRead === 0);
      }

      if (query) {
        messages = messages.filter((m) =>
          [m.fullName, m.email, m.organization || '', m.subject || '', m.message]
            .join(' ')
            .toLowerCase()
            .includes(query)
        );
      }

      res.json({
        messages: messages.map((m) => ({
          ...m,
          isRead: m.isRead === 1,
        })),
      });
    })
  );

  app.patch(
    '/api/admin/messages/:id/read',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const id = String(req.params.id || '');
      const [existing] = await db
        .select()
        .from(schema.contactMessages)
        .where(eq(schema.contactMessages.id, id));
      if (!existing) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }

      const isRead =
        typeof req.body?.isRead === 'boolean'
          ? req.body.isRead
            ? 1
            : 0
          : existing.isRead === 1
            ? 0
            : 1;

      await db
        .update(schema.contactMessages)
        .set({ isRead })
        .where(eq(schema.contactMessages.id, id));
      res.json({ isRead: isRead === 1 });
    })
  );

  app.delete(
    '/api/admin/messages/:id',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const id = String(req.params.id || '');
      const [existing] = await db
        .select()
        .from(schema.contactMessages)
        .where(eq(schema.contactMessages.id, id));
      if (!existing) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }

      await db
        .delete(schema.contactMessages)
        .where(eq(schema.contactMessages.id, id));
      res.json({ ok: true });
    })
  );

  // --- Admin Settings & Password Update ---
  app.get(
    '/api/admin/settings',
    authGuard,
    (req: AuthenticatedAdminRequest, res: Response) => {
      res.json({
        adminUser: req.adminUser,
        storageDriver: getActiveStorageDriver(),
        emailNotificationsConfigured: Boolean(
          process.env.RESEND_API_KEY && process.env.CONTACT_NOTIFY_TO
        ),
      });
    }
  );

  app.post(
    '/api/admin/settings/password',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      const currentPassword =
        typeof req.body?.currentPassword === 'string'
          ? req.body.currentPassword
          : '';
      const newPassword =
        typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

      if (!currentPassword || newPassword.length < 8) {
        res.status(400).json({
          error:
            'Current password and a new password (min 8 characters) are required.',
        });
        return;
      }

      const [adminUser] = await db
        .select()
        .from(schema.adminUsers)
        .where(eq(schema.adminUsers.id, req.adminUser!.id));

      if (!adminUser) {
        res.status(404).json({ error: 'Administrator not found.' });
        return;
      }

      const valid = await bcrypt.compare(currentPassword, adminUser.passwordHash);
      if (!valid) {
        res.status(401).json({ error: 'Current password is incorrect.' });
        return;
      }

      const nextHash = await bcrypt.hash(newPassword, 12);
      await db
        .update(schema.adminUsers)
        .set({ passwordHash: nextHash, updatedAt: Date.now() })
        .where(eq(schema.adminUsers.id, adminUser.id));

      res.json({ ok: true });
    })
  );

  app.post(
    '/api/admin/export',
    authGuard,
    asyncHandler<AuthenticatedAdminRequest>(async (req, res) => {
      try {
        const { filename, zipBuffer, manifest } =
          await buildAdminCmsExportArchive(db, {
            username: req.adminUser!.username,
            email: req.adminUser!.email,
          });

        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${filename}"`
        );
        res.setHeader('Content-Length', String(zipBuffer.length));
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader(
          'X-Export-Records-Total',
          String(manifest.totalRecords)
        );
        res.setHeader(
          'X-Export-Assets-Total',
          String(manifest.totalAssetsIncluded)
        );
        res.send(zipBuffer);
      } catch (err) {
        console.error('[export] Failed to generate admin CMS archive:', err);
        res.status(500).json({
          error: 'Failed to generate CMS export archive.',
        });
      }
    })
  );

  // Centralized error handler (e.g. Multer file size errors & DB availability)
  app.use(
    (
      err: Error & { code?: string },
      _req: Request,
      res: Response,
      _next: NextFunction
    ) => {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'Uploaded file exceeds maximum allowed size.' });
        return;
      }
      if (isDatabaseConnectivityError(err)) {
        console.error('[api] Database connectivity error:', err.message);
        res.status(503).json({
          error: 'Database service temporarily unavailable. Please try again shortly.',
        });
        return;
      }
      console.error('[api] Unhandled route error:', err);
      res.status(500).json({ error: 'Internal server error.' });
    }
  );

  return app;
}

import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import { asc, count, desc, eq, or } from 'drizzle-orm';
import { initDatabase, type AppDatabase } from '../db/index.ts';
import * as schema from '../db/schema.ts';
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

export function createApiApp(options: CreateApiAppOptions = {}) {
  const { db } = options.db ? { db: options.db } : initDatabase();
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
  // PUBLIC HEALTH & PORTFOLIO API
  // -----------------------------

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/portfolio', (_req: Request, res: Response) => {
    const about = db
      .select()
      .from(schema.aboutContent)
      .where(eq(schema.aboutContent.id, 'primary'))
      .get();

    const publishedProjects = db
      .select()
      .from(schema.projects)
      .where(eq(schema.projects.isPublished, 1))
      .orderBy(asc(schema.projects.displayOrder), desc(schema.projects.createdAt))
      .all();

    const allProjectImages = db
      .select()
      .from(schema.projectImages)
      .orderBy(asc(schema.projectImages.displayOrder))
      .all();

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

    const formattedProjects = publishedProjects.map((proj) => ({
      id: proj.id,
      slug: proj.slug,
      title: proj.title,
      fullName: proj.fullName,
      shortDescription: proj.shortDescription,
      fullDescription: proj.fullDescription,
      category: proj.category,
      categoryLabel: proj.categoryLabel,
      technologies: parseJsonArray(proj.technologiesJson),
      coverImageUrl: proj.coverImageUrl,
      githubUrl: proj.githubUrl,
      liveUrl: proj.liveUrl,
      statusLabel: proj.statusLabel,
      featured: proj.featured === 1,
      projectDate: proj.projectDate,
      screenshots: imagesByProject.get(proj.id) || [],
    }));

    const publishedChapters = db
      .select()
      .from(schema.roadmapChapters)
      .where(eq(schema.roadmapChapters.isPublished, 1))
      .orderBy(asc(schema.roadmapChapters.displayOrder))
      .all();

    const allMilestones = db
      .select()
      .from(schema.roadmapMilestones)
      .orderBy(asc(schema.roadmapMilestones.displayOrder))
      .all();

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
  });

  app.get('/api/resumes', (_req: Request, res: Response) => {
    const publishedRoles = db
      .select()
      .from(schema.resumeRoles)
      .where(eq(schema.resumeRoles.isPublished, 1))
      .orderBy(asc(schema.resumeRoles.displayOrder))
      .all();

    const activeFiles = db
      .select()
      .from(schema.resumeFiles)
      .where(eq(schema.resumeFiles.isActive, 1))
      .all();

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
  });

  app.get('/api/resumes/:roleId/file', async (req: Request, res: Response) => {
    const roleId = String(req.params.roleId || '');
    const role = db
      .select()
      .from(schema.resumeRoles)
      .where(eq(schema.resumeRoles.id, roleId))
      .get();

    if (!role || role.isPublished !== 1) {
      res.status(404).json({ error: 'Resume not found.' });
      return;
    }

    const activeFile = db
      .select()
      .from(schema.resumeFiles)
      .where(eq(schema.resumeFiles.roleId, role.id))
      .all()
      .find((f) => f.isActive === 1);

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
  });

  app.get('/api/assets/public/:key', async (req: Request, res: Response) => {
    const storageKey = decodeURIComponent(String(req.params.key || ''));
    if (!storageKey.startsWith('public/')) {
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
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.send(dbFallback.buffer);
      return;
    }

    res.setHeader('Content-Type', obj.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(obj.buffer);
  });

  app.get('/api/github/repos', (_req: Request, res: Response) => {
    const repos = getPublicCuratedGitHubRepos(db);
    res.json({
      source: 'curated',
      username: GITHUB_ACCOUNT_USERNAME,
      profileUrl: GITHUB_PROFILE_URL,
      repos,
    });
  });

  app.post('/api/contact', async (req: Request, res: Response) => {
    if (!options.disableRateLimit) {
      const rateKey = req.ip || 'unknown';
      const limitCheck = contactLimiter.check(rateKey);
      if (!limitCheck.allowed) {
        res.setHeader('Retry-After', String(limitCheck.retryAfterSeconds));
        res.status(429).json({
          error: 'Too many contact submissions. Please wait a few minutes and try again.',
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

    db.insert(schema.contactMessages)
      .values({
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
      })
      .run();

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
  });

  // -----------------------------
  // ADMIN AUTHENTICATION ROUTES
  // (No public signup/register route)
  // -----------------------------

  app.get('/api/admin/auth/me', (req: Request, res: Response) => {
    const adminCountRow = db
      .select({ value: count() })
      .from(schema.adminUsers)
      .get();
    const adminConfigured = Boolean(adminCountRow && adminCountRow.value > 0);

    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (!rawToken || typeof rawToken !== 'string') {
      res.json({ authenticated: false, adminConfigured });
      return;
    }

    const tokenHash = hashToken(rawToken);
    const session = db
      .select()
      .from(schema.sessions)
      .where(eq(schema.sessions.tokenHash, tokenHash))
      .get();

    if (!session || session.expiresAt <= Date.now()) {
      if (session) {
        db.delete(schema.sessions)
          .where(eq(schema.sessions.id, session.id))
          .run();
      }
      res.json({ authenticated: false, adminConfigured });
      return;
    }

    const adminUser = db
      .select({
        id: schema.adminUsers.id,
        username: schema.adminUsers.username,
        email: schema.adminUsers.email,
      })
      .from(schema.adminUsers)
      .where(eq(schema.adminUsers.id, session.adminUserId))
      .get();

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
  });

  app.post('/api/admin/auth/login', async (req: Request, res: Response) => {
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

    const user = db
      .select()
      .from(schema.adminUsers)
      .where(
        or(
          eq(schema.adminUsers.email, identifier),
          eq(schema.adminUsers.username, identifier)
        )
      )
      .get();

    if (!user) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const matches = await bcrypt.compare(password, user.passwordHash);
    if (!matches) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const { rawToken, csrfToken } = createAdminSession(db, user.id, req);
    setSessionCookie(res, rawToken, req);

    res.json({
      adminUser: {
        id: user.id,
        username: user.username,
        email: user.email,
      },
      csrfToken,
    });
  });

  app.post(
    '/api/admin/auth/logout',
    authGuard,
    (req: AuthenticatedAdminRequest, res: Response) => {
      if (req.adminSession) {
        db.delete(schema.sessions)
          .where(eq(schema.sessions.id, req.adminSession.id))
          .run();
      }
      clearSessionCookie(res, req);
      res.json({ ok: true });
    }
  );

  // -----------------------------
  // PROTECTED ADMIN CMS ENDPOINTS
  // -----------------------------

  app.get(
    '/api/admin/overview',
    authGuard,
    (_req: AuthenticatedAdminRequest, res: Response) => {
      const allProjects = db.select().from(schema.projects).all();
      const publishedProjects = allProjects.filter((p) => p.isPublished === 1).length;
      const draftProjects = allProjects.length - publishedProjects;

      const allMessages = db.select().from(schema.contactMessages).all();
      const totalMessages = allMessages.length;
      const unreadMessages = allMessages.filter((m) => m.isRead === 0).length;

      const allRoles = db.select().from(schema.resumeRoles).all();
      const about = db
        .select()
        .from(schema.aboutContent)
        .where(eq(schema.aboutContent.id, 'primary'))
        .get();

      const allChapters = db.select().from(schema.roadmapChapters).all();
      const allGithubSelections = db
        .select()
        .from(schema.githubRepositorySelections)
        .all();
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
    }
  );

  // --- Image Upload ---
  app.post(
    '/api/admin/upload/image',
    authGuard,
    imageUpload.single('file'),
    async (req: AuthenticatedAdminRequest, res: Response) => {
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
    }
  );

  // --- About Management ---
  app.get(
    '/api/admin/about',
    authGuard,
    (_req: AuthenticatedAdminRequest, res: Response) => {
      const about = db
        .select()
        .from(schema.aboutContent)
        .where(eq(schema.aboutContent.id, 'primary'))
        .get();
      res.json({ about: about || null });
    }
  );

  app.put(
    '/api/admin/about',
    authGuard,
    (req: AuthenticatedAdminRequest, res: Response) => {
      const body = req.body || {};
      const existing = db
        .select()
        .from(schema.aboutContent)
        .where(eq(schema.aboutContent.id, 'primary'))
        .get();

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

      db.update(schema.aboutContent)
        .set(updated)
        .where(eq(schema.aboutContent.id, 'primary'))
        .run();

      const fresh = db
        .select()
        .from(schema.aboutContent)
        .where(eq(schema.aboutContent.id, 'primary'))
        .get();
      res.json({ about: fresh });
    }
  );

  // --- Projects Management (Full CRUD) ---
  app.get(
    '/api/admin/projects',
    authGuard,
    (_req: AuthenticatedAdminRequest, res: Response) => {
      const allProjects = db
        .select()
        .from(schema.projects)
        .orderBy(asc(schema.projects.displayOrder), desc(schema.projects.createdAt))
        .all();

      const allImages = db
        .select()
        .from(schema.projectImages)
        .orderBy(asc(schema.projectImages.displayOrder))
        .all();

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
    }
  );

  app.post(
    '/api/admin/projects',
    authGuard,
    (req: AuthenticatedAdminRequest, res: Response) => {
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

      const existingCount = db
        .select({ value: count() })
        .from(schema.projects)
        .get();

      const displayOrder =
        typeof body.displayOrder === 'number'
          ? body.displayOrder
          : existingCount?.value || 0;

      db.insert(schema.projects)
        .values({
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
        })
        .run();

      const screenshots = Array.isArray(body.screenshots) ? body.screenshots : [];
      screenshots.forEach(
        (shot: { imageUrl?: string; caption?: string }, idx: number) => {
          if (typeof shot?.imageUrl === 'string' && shot.imageUrl.trim()) {
            db.insert(schema.projectImages)
              .values({
                id: crypto.randomUUID(),
                projectId: id,
                imageUrl: shot.imageUrl.trim(),
                caption:
                  typeof shot.caption === 'string' && shot.caption.trim()
                    ? shot.caption.trim()
                    : `${title} Visual ${idx + 1}`,
                displayOrder: idx,
                createdAt: now,
              })
              .run();
          }
        }
      );

      res.status(201).json({ id, slug });
    }
  );

  app.put(
    '/api/admin/projects/:id',
    authGuard,
    (req: AuthenticatedAdminRequest, res: Response) => {
      const id = String(req.params.id || '');
      const existing = db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.id, id))
        .get();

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
      db.update(schema.projects)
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
        .where(eq(schema.projects.id, id))
        .run();

      if (Array.isArray(body.screenshots)) {
        db.delete(schema.projectImages)
          .where(eq(schema.projectImages.projectId, id))
          .run();
        body.screenshots.forEach(
          (shot: { imageUrl?: string; caption?: string }, idx: number) => {
            if (typeof shot?.imageUrl === 'string' && shot.imageUrl.trim()) {
              db.insert(schema.projectImages)
                .values({
                  id: crypto.randomUUID(),
                  projectId: id,
                  imageUrl: shot.imageUrl.trim(),
                  caption:
                    typeof shot.caption === 'string' && shot.caption.trim()
                      ? shot.caption.trim()
                      : `${title} Visual ${idx + 1}`,
                  displayOrder: idx,
                  createdAt: now,
                })
                .run();
            }
          }
        );
      }

      res.json({ ok: true });
    }
  );

  app.patch(
    '/api/admin/projects/:id/publish',
    authGuard,
    (req: AuthenticatedAdminRequest, res: Response) => {
      const id = String(req.params.id || '');
      const existing = db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.id, id))
        .get();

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

      db.update(schema.projects)
        .set({ isPublished: nextPublished, updatedAt: Date.now() })
        .where(eq(schema.projects.id, id))
        .run();

      res.json({ isPublished: nextPublished === 1 });
    }
  );

  app.delete(
    '/api/admin/projects/:id',
    authGuard,
    (req: AuthenticatedAdminRequest, res: Response) => {
      const id = String(req.params.id || '');
      const existing = db
        .select()
        .from(schema.projects)
        .where(eq(schema.projects.id, id))
        .get();

      if (!existing) {
        res.status(404).json({ error: 'Project not found.' });
        return;
      }

      db.delete(schema.projects).where(eq(schema.projects.id, id)).run();
      res.json({ ok: true });
    }
  );

  // --- GitHub Repository Showcase Manager ---
  app.get(
    '/api/admin/github/repos',
    authGuard,
    async (_req: AuthenticatedAdminRequest, res: Response) => {
      const result = await getAdminGitHubRepositories(db, fetchImpl);
      res.json(result);
    }
  );

  app.post(
    '/api/admin/github/refresh',
    authGuard,
    async (_req: AuthenticatedAdminRequest, res: Response) => {
      const result = await getAdminGitHubRepositories(db, fetchImpl);
      res.json(result);
    }
  );

  app.put(
    '/api/admin/github/selections',
    authGuard,
    async (req: AuthenticatedAdminRequest, res: Response) => {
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
    }
  );

  app.put(
    '/api/admin/github/order',
    authGuard,
    (req: AuthenticatedAdminRequest, res: Response) => {
      try {
        updateGitHubRepositoryOrder(db, req.body?.items);
        res.json({ ok: true, curated: getPublicCuratedGitHubRepos(db) });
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
    }
  );

  // --- Roadmap Management ---
  app.get(
    '/api/admin/roadmap',
    authGuard,
    (_req: AuthenticatedAdminRequest, res: Response) => {
      const chapters = db
        .select()
        .from(schema.roadmapChapters)
        .orderBy(asc(schema.roadmapChapters.displayOrder))
        .all();
      const milestones = db
        .select()
        .from(schema.roadmapMilestones)
        .orderBy(asc(schema.roadmapMilestones.displayOrder))
        .all();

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
    }
  );

  app.post(
    '/api/admin/roadmap/chapters',
    authGuard,
    (req: AuthenticatedAdminRequest, res: Response) => {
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

      const existingCount = db
        .select({ value: count() })
        .from(schema.roadmapChapters)
        .get();
      const order =
        typeof body.displayOrder === 'number'
          ? body.displayOrder
          : existingCount?.value || 0;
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

      db.insert(schema.roadmapChapters)
        .values({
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
        })
        .run();

      const milestones = Array.isArray(body.milestones) ? body.milestones : [];
      milestones.forEach((m: { title?: string; status?: string }, idx: number) => {
        if (typeof m?.title === 'string' && m.title.trim()) {
          db.insert(schema.roadmapMilestones)
            .values({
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
            })
            .run();
        }
      });

      res.status(201).json({ id });
    }
  );

  app.put(
    '/api/admin/roadmap/chapters/reorder',
    authGuard,
    (req: AuthenticatedAdminRequest, res: Response) => {
      const orderedIds = Array.isArray(req.body?.orderedIds)
        ? req.body.orderedIds.filter((id: unknown): id is string => typeof id === 'string')
        : [];
      const now = Date.now();
      orderedIds.forEach((chapterId: string, idx: number) => {
        db.update(schema.roadmapChapters)
          .set({
            displayOrder: idx,
            chapterNumber: String(idx + 1).padStart(2, '0'),
            updatedAt: now,
          })
          .where(eq(schema.roadmapChapters.id, chapterId))
          .run();
      });
      res.json({ ok: true });
    }
  );

  app.put(
    '/api/admin/roadmap/chapters/:id',
    authGuard,
    (req: AuthenticatedAdminRequest, res: Response) => {
      const id = String(req.params.id || '');
      const existing = db
        .select()
        .from(schema.roadmapChapters)
        .where(eq(schema.roadmapChapters.id, id))
        .get();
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

      db.update(schema.roadmapChapters)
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
        .where(eq(schema.roadmapChapters.id, id))
        .run();

      if (Array.isArray(body.milestones)) {
        db.delete(schema.roadmapMilestones)
          .where(eq(schema.roadmapMilestones.chapterId, id))
          .run();
        body.milestones.forEach(
          (m: { title?: string; status?: string }, idx: number) => {
            if (typeof m?.title === 'string' && m.title.trim()) {
              db.insert(schema.roadmapMilestones)
                .values({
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
                })
                .run();
            }
          }
        );
      }

      res.json({ ok: true });
    }
  );

  app.delete(
    '/api/admin/roadmap/chapters/:id',
    authGuard,
    (req: AuthenticatedAdminRequest, res: Response) => {
      const id = String(req.params.id || '');
      const existing = db
        .select()
        .from(schema.roadmapChapters)
        .where(eq(schema.roadmapChapters.id, id))
        .get();
      if (!existing) {
        res.status(404).json({ error: 'Roadmap chapter not found.' });
        return;
      }

      db.delete(schema.roadmapChapters)
        .where(eq(schema.roadmapChapters.id, id))
        .run();
      res.json({ ok: true });
    }
  );

  // --- Resume Role & PDF Management ---
  app.get(
    '/api/admin/resumes',
    authGuard,
    (_req: AuthenticatedAdminRequest, res: Response) => {
      const roles = db
        .select()
        .from(schema.resumeRoles)
        .orderBy(asc(schema.resumeRoles.displayOrder))
        .all();
      const files = db
        .select()
        .from(schema.resumeFiles)
        .orderBy(desc(schema.resumeFiles.uploadedAt))
        .all();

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
    }
  );

  app.post(
    '/api/admin/resumes/roles',
    authGuard,
    (req: AuthenticatedAdminRequest, res: Response) => {
      const roleName =
        typeof req.body?.roleName === 'string' ? req.body.roleName.trim() : '';
      if (!roleName) {
        res.status(400).json({ error: 'Role name is required.' });
        return;
      }

      const existingCount = db
        .select({ value: count() })
        .from(schema.resumeRoles)
        .get();
      const now = Date.now();
      const id = crypto.randomUUID();

      db.insert(schema.resumeRoles)
        .values({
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
              : existingCount?.value || 0,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      res.status(201).json({ id });
    }
  );

  app.put(
    '/api/admin/resumes/roles/reorder',
    authGuard,
    (req: AuthenticatedAdminRequest, res: Response) => {
      const orderedIds = Array.isArray(req.body?.orderedIds)
        ? req.body.orderedIds.filter((id: unknown): id is string => typeof id === 'string')
        : [];
      const now = Date.now();
      orderedIds.forEach((roleId: string, idx: number) => {
        db.update(schema.resumeRoles)
          .set({ displayOrder: idx, updatedAt: now })
          .where(eq(schema.resumeRoles.id, roleId))
          .run();
      });
      res.json({ ok: true });
    }
  );

  app.put(
    '/api/admin/resumes/roles/:id',
    authGuard,
    (req: AuthenticatedAdminRequest, res: Response) => {
      const id = String(req.params.id || '');
      const existing = db
        .select()
        .from(schema.resumeRoles)
        .where(eq(schema.resumeRoles.id, id))
        .get();
      if (!existing) {
        res.status(404).json({ error: 'Resume role not found.' });
        return;
      }

      const body = req.body || {};
      db.update(schema.resumeRoles)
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
        .where(eq(schema.resumeRoles.id, id))
        .run();

      res.json({ ok: true });
    }
  );

  app.delete(
    '/api/admin/resumes/roles/:id',
    authGuard,
    async (req: AuthenticatedAdminRequest, res: Response) => {
      const id = String(req.params.id || '');
      const existing = db
        .select()
        .from(schema.resumeRoles)
        .where(eq(schema.resumeRoles.id, id))
        .get();
      if (!existing) {
        res.status(404).json({ error: 'Resume role not found.' });
        return;
      }

      const files = db
        .select()
        .from(schema.resumeFiles)
        .where(eq(schema.resumeFiles.roleId, id))
        .all();

      for (const f of files) {
        await deleteStoredObject({
          db,
          storageKey: f.storageKey,
          storageProvider: f.storageProvider,
          bucketType: 'private',
        });
      }

      db.delete(schema.resumeRoles).where(eq(schema.resumeRoles.id, id)).run();
      res.json({ ok: true });
    }
  );

  app.post(
    '/api/admin/resumes/roles/:id/upload',
    authGuard,
    pdfUpload.single('file'),
    async (req: AuthenticatedAdminRequest, res: Response) => {
      const roleId = String(req.params.id || '');
      const role = db
        .select()
        .from(schema.resumeRoles)
        .where(eq(schema.resumeRoles.id, roleId))
        .get();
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
      const priorFiles = db
        .select()
        .from(schema.resumeFiles)
        .where(eq(schema.resumeFiles.roleId, roleId))
        .all();

      // Mark previous files inactive and remove old blobs cleanly
      db.update(schema.resumeFiles)
        .set({ isActive: 0 })
        .where(eq(schema.resumeFiles.roleId, roleId))
        .run();

      for (const old of priorFiles) {
        await deleteStoredObject({
          db,
          storageKey: old.storageKey,
          storageProvider: old.storageProvider,
          bucketType: 'private',
        });
        db.delete(schema.resumeFiles)
          .where(eq(schema.resumeFiles.id, old.id))
          .run();
      }

      const fileId = crypto.randomUUID();
      db.insert(schema.resumeFiles)
        .values({
          id: fileId,
          roleId,
          originalFilename: file.originalname,
          storageKey: stored.storageKey,
          storageProvider: stored.storageProvider,
          mimeType: 'application/pdf',
          sizeBytes: file.buffer.length,
          isActive: 1,
          uploadedAt: now,
        })
        .run();

      db.update(schema.resumeRoles)
        .set({ updatedAt: now })
        .where(eq(schema.resumeRoles.id, roleId))
        .run();

      res.status(201).json({
        fileId,
        originalFilename: file.originalname,
        sizeBytes: file.buffer.length,
        uploadedAt: now,
      });
    }
  );

  app.get(
    '/api/admin/resumes/files/:fileId/preview',
    authGuard,
    async (req: AuthenticatedAdminRequest, res: Response) => {
      const fileId = String(req.params.fileId || '');
      const fileRecord = db
        .select()
        .from(schema.resumeFiles)
        .where(eq(schema.resumeFiles.id, fileId))
        .get();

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
    }
  );

  // --- Contact Inbox Management ---
  app.get(
    '/api/admin/messages',
    authGuard,
    (req: AuthenticatedAdminRequest, res: Response) => {
      const status = String(req.query.status || 'all');
      const query = String(req.query.q || '').trim().toLowerCase();
      const sort = String(req.query.sort || 'newest');

      let messages = db
        .select()
        .from(schema.contactMessages)
        .orderBy(
          sort === 'oldest'
            ? asc(schema.contactMessages.createdAt)
            : desc(schema.contactMessages.createdAt)
        )
        .all();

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
    }
  );

  app.patch(
    '/api/admin/messages/:id/read',
    authGuard,
    (req: AuthenticatedAdminRequest, res: Response) => {
      const id = String(req.params.id || '');
      const existing = db
        .select()
        .from(schema.contactMessages)
        .where(eq(schema.contactMessages.id, id))
        .get();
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

      db.update(schema.contactMessages)
        .set({ isRead })
        .where(eq(schema.contactMessages.id, id))
        .run();
      res.json({ isRead: isRead === 1 });
    }
  );

  app.delete(
    '/api/admin/messages/:id',
    authGuard,
    (req: AuthenticatedAdminRequest, res: Response) => {
      const id = String(req.params.id || '');
      const existing = db
        .select()
        .from(schema.contactMessages)
        .where(eq(schema.contactMessages.id, id))
        .get();
      if (!existing) {
        res.status(404).json({ error: 'Message not found.' });
        return;
      }

      db.delete(schema.contactMessages)
        .where(eq(schema.contactMessages.id, id))
        .run();
      res.json({ ok: true });
    }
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
    async (req: AuthenticatedAdminRequest, res: Response) => {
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

      const adminUser = db
        .select()
        .from(schema.adminUsers)
        .where(eq(schema.adminUsers.id, req.adminUser!.id))
        .get();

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
      db.update(schema.adminUsers)
        .set({ passwordHash: nextHash, updatedAt: Date.now() })
        .where(eq(schema.adminUsers.id, adminUser.id))
        .run();

      res.json({ ok: true });
    }
  );

  // Centralized error handler (e.g. Multer file size errors)
  app.use(
    (
      err: Error & { code?: string },
      _req: Request,
      res: Response,
      _next: express.NextFunction
    ) => {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'Uploaded file exceeds maximum allowed size.' });
        return;
      }
      res.status(500).json({ error: 'Internal server error.' });
    }
  );

  return app;
}

import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { count, eq } from 'drizzle-orm';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import * as schema from './schema.ts';

export type AppDatabase = BetterSQLite3Database<typeof schema>;

let cachedDb: AppDatabase | null = null;
let cachedSqlite: Database.Database | null = null;

function resolveMigrationsDir(): string {
  return path.resolve(process.cwd(), 'src/db/migrations');
}

export function runMigrations(sqlite: Database.Database): void {
  const migrationsDir = resolveMigrationsDir();
  if (!fs.existsSync(migrationsDir)) return;

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS _schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `);

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const appliedStmt = sqlite.prepare('SELECT id FROM _schema_migrations WHERE id = ?');
  const insertStmt = sqlite.prepare(
    'INSERT INTO _schema_migrations (id, applied_at) VALUES (?, ?)'
  );

  for (const file of files) {
    const existing = appliedStmt.get(file);
    if (!existing) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');
      sqlite.exec('BEGIN');
      try {
        sqlite.exec(sql);
        insertStmt.run(file, Date.now());
        sqlite.exec('COMMIT');
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    }
  }
}

export function seedInitialPortfolioData(db: AppDatabase): void {
  const now = Date.now();

  const CANONICAL_ABOUT = {
    name: 'Shiv Rajawat',
    professionalTitle: 'AI Engineer / Applied AI Engineer',
    secondaryPositioning: 'AI/ML Developer | Generative AI | Agentic AI',
    education:
      'B.Tech Computer Science Engineering — Artificial Intelligence & Machine Learning.',
    college: 'ITS Engineering College, Greater Noida.',
    location: 'Greater Noida, Uttar Pradesh, India.',
    email: 'itsshiv801@gmail.com',
    githubUrl: 'https://github.com/shivrajawat28',
    githubUsername: 'shivrajawat28',
    linkedinUrl: 'https://www.linkedin.com/in/shiv-rajawat-aiml/',
    heroTagline:
      'an ai engineer exploring intelligence, building intelligent systems, and turning ideas into real products.',
    aboutHeading: 'About me',
    shortBio:
      'Just a CS student obsessed with AI, building things, experimenting with new tech, and figuring out how intelligence actually works.\n\nLess talking. More building.',
    personalPhilosophy:
      'Curiosity drives me. Engineering gives me the tools. Building gives those ideas a purpose.',
    secondaryDescription:
      'Currently exploring the world of AI engineering, one experiment at a time.',
    portraitUrl: '/assets/aistudio/instapfp_8f4f4c4e.png',
  };

  db.transaction((tx) => {
    const existingAbout = tx
      .select()
      .from(schema.aboutContent)
      .where(eq(schema.aboutContent.id, 'primary'))
      .get();

    if (!existingAbout) {
      tx.insert(schema.aboutContent)
        .values({
          id: 'primary',
          ...CANONICAL_ABOUT,
          updatedAt: now,
        })
        .run();
    } else {
      const isUneditedInitialSeed =
        existingAbout.personalPhilosophy === 'Less talking. More building.' &&
        existingAbout.location === 'India' &&
        existingAbout.shortBio ===
          'Just a CS student obsessed with AI, building things, experimenting with new tech, and figuring out how intelligence actually works.';

      if (isUneditedInitialSeed) {
        tx.update(schema.aboutContent)
          .set({
            ...CANONICAL_ABOUT,
            updatedAt: now,
          })
          .where(eq(schema.aboutContent.id, 'primary'))
          .run();
      } else {
        // Non-destructively fill only genuinely empty fields on existing user records
        const patch: Partial<typeof schema.aboutContent.$inferInsert> = {};
        if (!existingAbout.name.trim()) patch.name = CANONICAL_ABOUT.name;
        if (!existingAbout.professionalTitle.trim())
          patch.professionalTitle = CANONICAL_ABOUT.professionalTitle;
        if (!existingAbout.secondaryPositioning.trim())
          patch.secondaryPositioning = CANONICAL_ABOUT.secondaryPositioning;
        if (!existingAbout.education.trim())
          patch.education = CANONICAL_ABOUT.education;
        if (!existingAbout.college.trim())
          patch.college = CANONICAL_ABOUT.college;
        if (!existingAbout.location.trim())
          patch.location = CANONICAL_ABOUT.location;
        if (!existingAbout.email.trim()) patch.email = CANONICAL_ABOUT.email;
        if (!existingAbout.githubUrl.trim())
          patch.githubUrl = CANONICAL_ABOUT.githubUrl;
        if (!existingAbout.githubUsername.trim())
          patch.githubUsername = CANONICAL_ABOUT.githubUsername;
        if (!existingAbout.linkedinUrl.trim())
          patch.linkedinUrl = CANONICAL_ABOUT.linkedinUrl;
        if (!existingAbout.aboutHeading.trim())
          patch.aboutHeading = CANONICAL_ABOUT.aboutHeading;
        if (!existingAbout.shortBio.trim())
          patch.shortBio = CANONICAL_ABOUT.shortBio;
        if (!existingAbout.personalPhilosophy.trim())
          patch.personalPhilosophy = CANONICAL_ABOUT.personalPhilosophy;
        if (!existingAbout.secondaryDescription.trim())
          patch.secondaryDescription = CANONICAL_ABOUT.secondaryDescription;

        if (Object.keys(patch).length > 0) {
          tx.update(schema.aboutContent)
            .set({ ...patch, updatedAt: now })
            .where(eq(schema.aboutContent.id, 'primary'))
            .run();
        }
      }
    }

    const initialProjects = [
      {
        id: 'saathi',
        slug: 'saathi',
        title: 'SAATHI',
        fullName:
          'AI-Based Predictive Personnel Stress and Welfare Monitoring System for Uniformed Forces',
        shortDescription:
          'An AI-powered welfare monitoring platform designed to support personnel welfare through predictive analytics, data-driven insights, and welfare triage workflows.',
        fullDescription:
          'Saathi combines predictive machine learning models with structured welfare triage workflows to identify stress indicators early and surface actionable insights for personnel support teams. Engineered with a Python/FastAPI backend, SQLAlchemy data layer, and React interface.',
        category: 'Machine Learning',
        categoryLabel: 'AI / MACHINE LEARNING',
        technologiesJson: JSON.stringify([
          'Python',
          'FastAPI',
          'Machine Learning',
          'SQLAlchemy',
          'React',
        ]),
        coverImageUrl:
          '/src/assets/images/ai_neural_topology_1794840809771.jpg',
        githubUrl: null,
        liveUrl: null,
        statusLabel: 'Featured AI Project',
        featured: 1,
        isPublished: 1,
        displayOrder: 0,
        projectDate: '2026',
        images: [
          {
            url: '/src/assets/images/ai_data_waveforms_1794840809322.jpg',
            caption: 'Predictive Stress Signals & Analytics',
          },
          {
            url: '/src/assets/images/ai_compute_matrix_1794840813357.jpg',
            caption: 'FastAPI & Welfare Triage Pipeline',
          },
        ],
      },
      {
        id: 'uresphere',
        slug: 'uresphere',
        title: 'URESPHERE',
        fullName: null,
        shortDescription:
          'A digital campus ecosystem connecting students, clubs, communities, listings, academic activities, and campus interactions.',
        fullDescription:
          'Uresphere is a full-stack product-building project built to unify student communities, clubs, academic updates, and campus marketplace listings into one fast, structured digital hub powered by React, Tailwind CSS, NestJS, Prisma, and PostgreSQL.',
        category: 'Full-Stack Development',
        categoryLabel: 'FULL-STACK DEVELOPMENT',
        technologiesJson: JSON.stringify([
          'React',
          'Tailwind CSS',
          'NestJS',
          'Prisma',
          'PostgreSQL',
        ]),
        coverImageUrl: '/src/assets/images/ai_llm_prism_1794840810639.jpg',
        githubUrl: null,
        liveUrl: null,
        statusLabel: 'Full-Stack Product Build',
        featured: 1,
        isPublished: 1,
        displayOrder: 1,
        projectDate: '2026',
        images: [
          {
            url: '/src/assets/images/marquee_software_engineering_1794841852341.jpg',
            caption: 'Modular NestJS + PostgreSQL Architecture',
          },
          {
            url: '/src/assets/images/ai_agentic_graph_1794840810396.jpg',
            caption: 'Community & Club Interaction Graph',
          },
        ],
      },
      {
        id: 'curagennie',
        slug: 'curagennie',
        title: 'CURAGENNIE',
        fullName: null,
        shortDescription:
          'A voice-first conversational healthcare guidance concept that helps users understand symptoms and navigate healthcare services.',
        fullDescription:
          'An experimental generative and agentic AI product prototype exploring natural voice-first interactions for healthcare navigation. Uses LLM reasoning, tool-calling agent flows, and structured backend APIs to guide users through symptom questions and care pathways.',
        category: 'Generative AI',
        categoryLabel: 'GENERATIVE AI / AGENTIC AI',
        technologiesJson: JSON.stringify([
          'Generative AI',
          'LLMs',
          'Voice AI',
          'AI Agents',
          'Backend APIs',
        ]),
        coverImageUrl: '/src/assets/images/ai_agentic_graph_1794840810396.jpg',
        githubUrl: null,
        liveUrl: null,
        statusLabel: 'Experimental Prototype / Concept',
        featured: 1,
        isPublished: 1,
        displayOrder: 2,
        projectDate: '2026',
        images: [
          {
            url: '/src/assets/images/marquee_generative_ai_1794841851506.jpg',
            caption: 'Conversational LLM Core Prototype',
          },
          {
            url: '/src/assets/images/ai_data_waveforms_1794840809322.jpg',
            caption: 'Voice-First Interaction Flow',
          },
        ],
      },
      {
        id: 'ai-quant-trading-agent',
        slug: 'ai-quant-trading-agent',
        title: 'AI QUANT TRADING AGENT',
        fullName: null,
        shortDescription:
          'An experimental financial data analysis and intelligent trading workflow project.',
        fullDescription:
          'An experimental research workflow built in Python to study market time-series ingestion, feature construction with Pandas and NumPy, and rule/ML-assisted strategy evaluation in simulated research environments.',
        category: 'Agentic AI',
        categoryLabel: 'MACHINE LEARNING / EXPERIMENTAL AI',
        technologiesJson: JSON.stringify([
          'Python',
          'Pandas',
          'NumPy',
          'Machine Learning',
        ]),
        coverImageUrl: '/src/assets/images/ai_compute_matrix_1794840813357.jpg',
        githubUrl: null,
        liveUrl: null,
        statusLabel: 'Experimental Research Project',
        featured: 0,
        isPublished: 1,
        displayOrder: 3,
        projectDate: '2025',
        images: [
          {
            url: '/src/assets/images/marquee_predictive_modeling_1794841851190.jpg',
            caption: 'Quantitative Time-Series Study',
          },
          {
            url: '/src/assets/images/marquee_ai_agents_1794841850132.jpg',
            caption: 'Agentic Decision Workflow',
          },
        ],
      },
      {
        id: 'heart-disease-predictor',
        slug: 'heart-disease-predictor',
        title: 'HEART DISEASE PREDICTOR',
        fullName: null,
        shortDescription:
          'A machine learning application that estimates potential heart disease risk based on user-provided features.',
        fullDescription:
          'An interactive machine learning web application built with Scikit-learn, Pandas, and Streamlit that preprocesses clinical risk attributes and delivers instant model-backed risk estimations.',
        category: 'Machine Learning',
        categoryLabel: 'MACHINE LEARNING',
        technologiesJson: JSON.stringify([
          'Python',
          'Scikit-learn',
          'Pandas',
          'Streamlit',
        ]),
        coverImageUrl: '/src/assets/images/ai_data_waveforms_1794840809322.jpg',
        githubUrl: null,
        liveUrl: null,
        statusLabel: 'ML Application',
        featured: 0,
        isPublished: 1,
        displayOrder: 4,
        projectDate: '2025',
        images: [
          {
            url: '/src/assets/images/ai_neural_topology_1794840809771.jpg',
            caption: 'Classification Feature Space',
          },
          {
            url: '/src/assets/images/marquee_predictive_modeling_1794841851190.jpg',
            caption: 'Risk Estimation Modeling',
          },
        ],
      },
      {
        id: 'house-price-prediction',
        slug: 'house-price-prediction',
        title: 'HOUSE PRICE PREDICTION',
        fullName: null,
        shortDescription:
          'A regression-based project involving data cleaning, feature engineering, model evaluation, Ridge and Lasso regularization.',
        fullDescription:
          'A structured regression study applying data cleaning, exploratory analysis, feature engineering, and L1/L2 regularization (Lasso & Ridge Regression) to evaluate predictive accuracy and generalization.',
        category: 'Machine Learning',
        categoryLabel: 'MACHINE LEARNING',
        technologiesJson: JSON.stringify([
          'Python',
          'Pandas',
          'Scikit-learn',
          'Ridge Regression',
          'Lasso Regression',
        ]),
        coverImageUrl:
          '/src/assets/images/marquee_predictive_modeling_1794841851190.jpg',
        githubUrl: null,
        liveUrl: null,
        statusLabel: 'Regression ML Study',
        featured: 0,
        isPublished: 1,
        displayOrder: 5,
        projectDate: '2025',
        images: [
          {
            url: '/src/assets/images/ai_compute_matrix_1794840813357.jpg',
            caption: 'Feature Engineering Matrix',
          },
          {
            url: '/src/assets/images/ai_data_waveforms_1794840809322.jpg',
            caption: 'Ridge & Lasso Regularization Curves',
          },
        ],
      },
    ];

    const existingProjects = tx
      .select({ id: schema.projects.id, slug: schema.projects.slug })
      .from(schema.projects)
      .all();
    const existingProjectIds = new Set(existingProjects.map((p) => p.id));
    const existingProjectSlugs = new Set(existingProjects.map((p) => p.slug));

    for (const proj of initialProjects) {
      if (
        existingProjectIds.has(proj.id) ||
        existingProjectSlugs.has(proj.slug)
      ) {
        continue;
      }

      tx.insert(schema.projects)
        .values({
          id: proj.id,
          slug: proj.slug,
          title: proj.title,
          fullName: proj.fullName,
          shortDescription: proj.shortDescription,
          fullDescription: proj.fullDescription,
          category: proj.category,
          categoryLabel: proj.categoryLabel,
          technologiesJson: proj.technologiesJson,
          coverImageUrl: proj.coverImageUrl,
          githubUrl: proj.githubUrl,
          liveUrl: proj.liveUrl,
          statusLabel: proj.statusLabel,
          featured: proj.featured,
          isPublished: proj.isPublished,
          displayOrder: proj.displayOrder,
          projectDate: proj.projectDate,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      proj.images.forEach((img, idx) => {
        tx.insert(schema.projectImages)
          .values({
            id: `${proj.id}-img-${idx + 1}`,
            projectId: proj.id,
            imageUrl: img.url,
            caption: img.caption,
            displayOrder: idx,
            createdAt: now,
          })
          .run();
      });
    }

    const initialChapters = [
      {
        id: 'chapter-01',
        chapterNumber: '01',
        title: 'FOUNDATIONS',
        shortDescription:
          'Core programming, data manipulation, and classical machine learning fundamentals.',
        detailedDescription:
          'Building strong intuition in Python, exploratory data analysis, supervised/unsupervised modeling, and rigorous validation metrics.',
        status: 'Completed / Explored',
        timeframe: 'Foundation Stage',
        displayOrder: 0,
        milestones: [
          { title: 'Python Programming', status: 'Completed / Explored' },
          { title: 'Data Science', status: 'Completed / Explored' },
          { title: 'NumPy and Pandas', status: 'Completed / Explored' },
          { title: 'Machine Learning', status: 'Completed / Explored' },
          {
            title: 'Deep Learning Fundamentals',
            status: 'Completed / Explored',
          },
          { title: 'Model Evaluation', status: 'Completed / Explored' },
        ],
      },
      {
        id: 'chapter-02',
        chapterNumber: '02',
        title: 'INTELLIGENT SYSTEMS',
        shortDescription:
          'Hands-on experimentation with language models, retrieval pipelines, and stateful agent workflows.',
        detailedDescription:
          'Currently building and iterating on LLM applications, RAG architectures, tool-calling interfaces, and multi-agent orchestration.',
        status: 'Currently Learning',
        timeframe: 'Active Focus',
        displayOrder: 1,
        milestones: [
          { title: 'Generative AI', status: 'Currently Learning' },
          { title: 'LLM Applications', status: 'Currently Learning' },
          { title: 'RAG', status: 'Currently Learning' },
          { title: 'LangChain', status: 'Currently Learning' },
          { title: 'LangGraph', status: 'Currently Learning' },
          { title: 'AI Agents', status: 'Currently Learning' },
          { title: 'Multi-Agent Systems', status: 'Currently Learning' },
        ],
      },
      {
        id: 'chapter-03',
        chapterNumber: '03',
        title: "WHAT'S NEXT",
        shortDescription:
          'Where my focus is heading next as I grow from experiments to reliable production systems.',
        detailedDescription:
          'Future learning and engineering goals centered on scalable AI infrastructure, system observability, and real-world product launches.',
        status: 'Upcoming',
        timeframe: 'Next Horizon',
        displayOrder: 2,
        milestones: [
          { title: 'Advanced AI Engineering', status: 'Upcoming' },
          { title: 'Production-Ready AI Systems', status: 'Upcoming' },
          { title: 'Scalable Agent Architectures', status: 'Upcoming' },
          { title: 'Advanced Deep Learning', status: 'Upcoming' },
          { title: 'Real-World AI Product Development', status: 'Upcoming' },
          { title: 'Research and Experimentation', status: 'Upcoming' },
        ],
      },
    ];

    const existingChapters = tx
      .select({
        id: schema.roadmapChapters.id,
        chapterNumber: schema.roadmapChapters.chapterNumber,
      })
      .from(schema.roadmapChapters)
      .all();
    const existingChapterIds = new Set(existingChapters.map((c) => c.id));
    const existingChapterNumbers = new Set(
      existingChapters.map((c) => c.chapterNumber)
    );

    for (const ch of initialChapters) {
      if (
        existingChapterIds.has(ch.id) ||
        existingChapterNumbers.has(ch.chapterNumber)
      ) {
        continue;
      }

      tx.insert(schema.roadmapChapters)
        .values({
          id: ch.id,
          chapterNumber: ch.chapterNumber,
          title: ch.title,
          shortDescription: ch.shortDescription,
          detailedDescription: ch.detailedDescription,
          status: ch.status,
          timeframe: ch.timeframe,
          displayOrder: ch.displayOrder,
          isPublished: 1,
          createdAt: now,
          updatedAt: now,
        })
        .run();

      ch.milestones.forEach((m, idx) => {
        tx.insert(schema.roadmapMilestones)
          .values({
            id: `${ch.id}-m-${idx + 1}`,
            chapterId: ch.id,
            title: m.title,
            description: null,
            technologiesJson: JSON.stringify([m.title]),
            status: m.status,
            timeframe: ch.timeframe,
            displayOrder: idx,
            createdAt: now,
            updatedAt: now,
          })
          .run();
      });
    }
  });
}

export async function ensureAdminFromEnv(db: AppDatabase): Promise<boolean> {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminUsername =
    process.env.ADMIN_USERNAME?.trim().toLowerCase() ||
    (adminEmail ? adminEmail.split('@')[0] : '');
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!adminEmail || !adminPassword || adminPassword.length < 8) {
    return false;
  }

  const countRow = db.select({ value: count() }).from(schema.adminUsers).get();
  if (countRow && countRow.value > 0) {
    return false;
  }

  const now = Date.now();
  const passwordHash = await bcrypt.hash(adminPassword, 12);
  db.insert(schema.adminUsers)
    .values({
      id: crypto.randomUUID(),
      username: adminUsername,
      email: adminEmail,
      passwordHash,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return true;
}

export function initDatabase(customPath?: string): {
  db: AppDatabase;
  sqlite: Database.Database;
} {
  if (cachedDb && cachedSqlite && !customPath) {
    return { db: cachedDb, sqlite: cachedSqlite };
  }

  const dbPath =
    customPath ||
    process.env.DATABASE_PATH ||
    path.resolve(process.cwd(), 'data/portfolio.db');

  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const sqlite = new Database(dbPath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');

  runMigrations(sqlite);

  const db = drizzle(sqlite, { schema });
  seedInitialPortfolioData(db);

  if (!customPath) {
    cachedDb = db;
    cachedSqlite = sqlite;
  }

  return { db, sqlite };
}

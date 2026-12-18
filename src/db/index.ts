import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { count, eq, or } from 'drizzle-orm';
import { Pool } from 'pg';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import * as schema from './schema.ts';

export type AppDatabase = NodePgDatabase<typeof schema>;

declare global {
  var _postgresPool: Pool | undefined;
}

export function createPool(): Pool {
  if (!global._postgresPool) {
    const host = process.env.SQL_HOST?.trim();
    const user = process.env.SQL_USER?.trim();
    const password = process.env.SQL_PASSWORD;
    const database = process.env.SQL_DB_NAME?.trim();

    if (!host || !user || !password || !database) {
      throw new Error(
        'Cloud SQL PostgreSQL configuration missing (SQL_HOST, SQL_USER, SQL_PASSWORD, SQL_DB_NAME are required).'
      );
    }

    global._postgresPool = new Pool({
      host,
      user,
      password,
      database,
      max: 10,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
}

export function getDatabase(): AppDatabase {
  const pool = createPool();
  return drizzle(pool, { schema });
}

// Lazily initializes pg.Pool on first property access so importing this module
// does not open eager connections or fail module evaluation before requests arrive.
let cachedDbInstance: AppDatabase | null = null;
export const db: AppDatabase = new Proxy({} as AppDatabase, {
  get(_target, prop, receiver) {
    if (!cachedDbInstance) {
      cachedDbInstance = getDatabase();
    }
    const value = Reflect.get(cachedDbInstance as object, prop, receiver);
    return typeof value === 'function' ? value.bind(cachedDbInstance) : value;
  },
});

export async function closeDatabase(): Promise<void> {
  if (global._postgresPool) {
    try {
      await global._postgresPool.end();
    } catch {
      // Ignore pool close errors during shutdown
    }
    global._postgresPool = undefined;
  }
  cachedDbInstance = null;
}

export function sanitizeDbError(error: unknown, context: string): Error {
  console.error(`[db] ${context}:`, error);
  return new Error('Database operation failed. Please try again later.', {
    cause: error,
  });
}

export async function ensureAdminFromEnv(
  database: AppDatabase = db
): Promise<boolean> {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminUsername =
    process.env.ADMIN_USERNAME?.trim().toLowerCase() ||
    (adminEmail ? adminEmail.split('@')[0] : '');
  const adminPassword = process.env.ADMIN_PASSWORD;

  if (!adminEmail || !adminPassword || adminPassword.length < 8) {
    return false;
  }

  try {
    const [countRow] = await database
      .select({ value: count() })
      .from(schema.adminUsers);
    if (countRow && Number(countRow.value) > 0) {
      return false;
    }

    const now = Date.now();
    const passwordHash = await bcrypt.hash(adminPassword, 12);
    await database
      .insert(schema.adminUsers)
      .values({
        id: crypto.randomUUID(),
        username: adminUsername,
        email: adminEmail,
        passwordHash,
        firebaseUid: null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();

    return true;
  } catch (error) {
    throw sanitizeDbError(error, 'ensureAdminFromEnv');
  }
}

export const LEGACY_FERTOBOT_SLUG = 'ai-quant-trading-agent';
export const CANONICAL_FERTOBOT_SLUG = 'fertobot-voice-agent';
export const CANONICAL_FERTOBOT_GITHUB_URL =
  'https://github.com/shivrajawat28/fertobot-voice-agent';

const migratedFertobotDbs = new WeakSet<object>();
const inFlightFertobotMigrations = new WeakMap<object, Promise<void>>();

/**
 * Idempotently migrates the legacy "ai-quant-trading-agent" slug/metadata
 * to "fertobot-voice-agent" without overwriting custom Admin CMS descriptions,
 * uploaded cover images, or live demo URLs already saved in production.
 */
export async function ensureFertobotSlugMigration(
  database: AppDatabase = db
): Promise<void> {
  const key = database as object;
  if (migratedFertobotDbs.has(key)) return;

  const existingPromise = inFlightFertobotMigrations.get(key);
  if (existingPromise) {
    return existingPromise;
  }

  const run = (async () => {
    const now = Date.now();
    try {
      const legacyOrTargetRows = await database
        .select()
        .from(schema.projects)
        .where(
          or(
            eq(schema.projects.slug, LEGACY_FERTOBOT_SLUG),
            eq(schema.projects.id, LEGACY_FERTOBOT_SLUG),
            eq(schema.projects.slug, CANONICAL_FERTOBOT_SLUG)
          )
        );

      const alreadyCanonical = legacyOrTargetRows.find(
        (r) => r.slug === CANONICAL_FERTOBOT_SLUG
      );
      const legacyRow = legacyOrTargetRows.find(
        (r) => r.slug === LEGACY_FERTOBOT_SLUG || r.id === LEGACY_FERTOBOT_SLUG
      );

      if (legacyRow && !alreadyCanonical) {
        const hasLegacyQuantCopy =
          /financial data analysis|market time-series/i.test(
            `${legacyRow.shortDescription} ${legacyRow.fullDescription}`
          );
        const shouldUpdateTitle =
          legacyRow.title === 'AI QUANT TRADING AGENT' ||
          legacyRow.title === 'Voice Agent';
        const hasStaleGithub =
          !legacyRow.githubUrl ||
          /voice-agent-demo|ai-quant-trading-agent/i.test(legacyRow.githubUrl);

        await database
          .update(schema.projects)
          .set({
            slug: CANONICAL_FERTOBOT_SLUG,
            title: shouldUpdateTitle ? 'FERTOBOT VOICE AGENT' : legacyRow.title,
            fullName:
              legacyRow.fullName ||
              'FertoBot — Multilingual Voice & Text IoT AI Agronomist',
            category: 'Agentic AI',
            categoryLabel: 'VOICE AI / AGENTIC AI',
            shortDescription: hasLegacyQuantCopy
              ? 'An intelligent IoT soil-monitoring, smart-fertigation, and multilingual Indian voice-and-text AI agronomist platform.'
              : legacyRow.shortDescription,
            fullDescription: hasLegacyQuantCopy
              ? 'FertoBot — AI Agronomist is a multilingual agricultural voice and agentic AI assistant enabling farmers to monitor multi-zone soil N-P-K, moisture, pH, and temperature, receive weather-aware irrigation guidance, and confirm MQTT/HTTP timed spray and fertigation controls in Hindi, Hinglish, Marathi, Punjabi, and Indian English.'
              : legacyRow.fullDescription,
            githubUrl: hasStaleGithub
              ? CANONICAL_FERTOBOT_GITHUB_URL
              : legacyRow.githubUrl,
            updatedAt: now,
          })
          .where(eq(schema.projects.id, legacyRow.id));
      }

      const staleRepoRows = await database
        .select()
        .from(schema.githubRepositorySelections)
        .where(eq(schema.githubRepositorySelections.repositoryName, 'voice-agent-demo'));

      for (const repo of staleRepoRows) {
        await database
          .update(schema.githubRepositorySelections)
          .set({
            repositoryName: 'fertobot-voice-agent',
            fullName: 'shivrajawat28/fertobot-voice-agent',
            repositoryUrl: CANONICAL_FERTOBOT_GITHUB_URL,
            defaultDescription:
              repo.defaultDescription ||
              'FertoBot — Intelligent IoT soil-monitoring, smart-fertigation, and multilingual Indian voice-and-text AI agronomist platform.',
            updatedAt: now,
          })
          .where(eq(schema.githubRepositorySelections.id, repo.id));
      }

      migratedFertobotDbs.add(key);
    } finally {
      inFlightFertobotMigrations.delete(key);
    }
  })();

  inFlightFertobotMigrations.set(key, run);
  return run;
}

/**
 * Strictly non-destructive initial portfolio bootstrap.
 * Only populates tables that are completely empty (COUNT === 0) on a brand-new
 * database; never overwrites or recreates production records once data exists.
 */
export async function seedInitialPortfolioDataIfEmpty(
  database: AppDatabase = db
): Promise<void> {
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

  try {
    await database.transaction(async (tx) => {
      const [existingAbout] = await tx
        .select()
        .from(schema.aboutContent)
        .where(eq(schema.aboutContent.id, 'primary'));

      if (!existingAbout) {
        await tx
          .insert(schema.aboutContent)
          .values({
            id: 'primary',
            ...CANONICAL_ABOUT,
            updatedAt: now,
          })
          .onConflictDoNothing();
      }

      const [projectCountRow] = await tx
        .select({ value: count() })
        .from(schema.projects);
      if (!projectCountRow || Number(projectCountRow.value) === 0) {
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
            coverImageUrl:
              '/src/assets/images/ai_agentic_graph_1794840810396.jpg',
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
            id: 'fertobot-voice-agent',
            slug: 'fertobot-voice-agent',
            title: 'FERTOBOT VOICE AGENT',
            fullName: 'FertoBot — Multilingual Voice & Text IoT AI Agronomist',
            shortDescription:
              'An intelligent IoT soil-monitoring, smart-fertigation, and multilingual Indian voice-and-text AI agronomist platform.',
            fullDescription:
              'FertoBot — AI Agronomist is a multilingual agricultural voice and agentic AI assistant enabling farmers to monitor multi-zone soil N-P-K, moisture, pH, and temperature, receive weather-aware irrigation guidance, and confirm MQTT/HTTP timed spray and fertigation controls in Hindi, Hinglish, Marathi, Punjabi, and Indian English.',
            category: 'Agentic AI',
            categoryLabel: 'VOICE AI / AGENTIC AI',
            technologiesJson: JSON.stringify([
              'Python',
              'FastAPI',
              'LangGraph',
              'Groq',
              'MQTT',
              'Voice AI',
            ]),
            coverImageUrl:
              '/src/assets/images/ai_compute_matrix_1794840813357.jpg',
            githubUrl: 'https://github.com/shivrajawat28/fertobot-voice-agent',
            liveUrl: null,
            statusLabel: 'Voice & Agentic AI System',
            featured: 0,
            isPublished: 1,
            displayOrder: 3,
            projectDate: '2026',
            images: [
              {
                url: '/src/assets/images/marquee_predictive_modeling_1794841851190.jpg',
                caption: 'Multi-Zone IoT Soil & Voice Telemetry',
              },
              {
                url: '/src/assets/images/marquee_ai_agents_1794841850132.jpg',
                caption: 'LangGraph & MQTT Fertigation Workflow',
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
            coverImageUrl:
              '/src/assets/images/ai_data_waveforms_1794840809322.jpg',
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

        for (const proj of initialProjects) {
          await tx
            .insert(schema.projects)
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
            .onConflictDoNothing();

          for (let idx = 0; idx < proj.images.length; idx++) {
            const img = proj.images[idx];
            await tx
              .insert(schema.projectImages)
              .values({
                id: `${proj.id}-img-${idx + 1}`,
                projectId: proj.id,
                imageUrl: img.url,
                caption: img.caption,
                displayOrder: idx,
                createdAt: now,
              })
              .onConflictDoNothing();
          }
        }
      }

      const [roadmapCountRow] = await tx
        .select({ value: count() })
        .from(schema.roadmapChapters);
      if (!roadmapCountRow || Number(roadmapCountRow.value) === 0) {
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
              {
                title: 'Real-World AI Product Development',
                status: 'Upcoming',
              },
              { title: 'Research and Experimentation', status: 'Upcoming' },
            ],
          },
        ];

        for (const ch of initialChapters) {
          await tx
            .insert(schema.roadmapChapters)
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
            .onConflictDoNothing();

          for (let idx = 0; idx < ch.milestones.length; idx++) {
            const m = ch.milestones[idx];
            await tx
              .insert(schema.roadmapMilestones)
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
              .onConflictDoNothing();
          }
        }
      }
    });
  } catch (error) {
    throw sanitizeDbError(error, 'seedInitialPortfolioDataIfEmpty');
  }
}

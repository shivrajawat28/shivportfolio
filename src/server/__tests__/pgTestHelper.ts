import 'dotenv/config';
import crypto from 'node:crypto';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import type { AppDatabase } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';

function getAdminPool(): Pool {
  const host = process.env.SQL_HOST?.trim();
  const database = process.env.SQL_DB_NAME?.trim();
  const user = (process.env.SQL_ADMIN_USER || process.env.SQL_USER)?.trim();
  const password = process.env.SQL_ADMIN_PASSWORD || process.env.SQL_PASSWORD;

  if (!host || !database || !user || !password) {
    throw new Error(
      'Missing Cloud SQL configuration (SQL_HOST, SQL_DB_NAME, SQL_ADMIN_USER/SQL_USER, passwords) for PostgreSQL tests.'
    );
  }

  return new Pool({
    host,
    user,
    password,
    database,
    max: 3,
    connectionTimeoutMillis: 15000,
  });
}

function createSchemaPool(schemaName: string): Pool {
  const host = process.env.SQL_HOST?.trim();
  const database = process.env.SQL_DB_NAME?.trim();
  const user = process.env.SQL_USER?.trim();
  const password = process.env.SQL_PASSWORD;

  if (!host || !database || !user || !password) {
    throw new Error(
      'Missing SQL_HOST/SQL_DB_NAME/SQL_USER/SQL_PASSWORD for PostgreSQL tests.'
    );
  }

  return new Pool({
    host,
    user,
    password,
    database,
    max: 5,
    connectionTimeoutMillis: 15000,
    options: `-c search_path=${schemaName}`,
  });
}

const TEST_SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS _schema_migrations (
  id text PRIMARY KEY,
  applied_at bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id serial PRIMARY KEY,
  uid text NOT NULL UNIQUE,
  email text NOT NULL,
  created_at timestamp DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_users (
  id text PRIMARY KEY,
  username text NOT NULL UNIQUE,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  firebase_uid text UNIQUE,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id text PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  admin_user_id text NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  csrf_token text NOT NULL,
  expires_at bigint NOT NULL,
  user_agent text,
  ip_address text,
  created_at bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_admin_user ON sessions(admin_user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS about_content (
  id text PRIMARY KEY,
  name text NOT NULL,
  professional_title text NOT NULL,
  secondary_positioning text NOT NULL,
  education text NOT NULL,
  college text NOT NULL,
  location text NOT NULL,
  email text NOT NULL,
  github_url text NOT NULL,
  github_username text NOT NULL,
  linkedin_url text NOT NULL,
  hero_tagline text NOT NULL,
  about_heading text NOT NULL,
  short_bio text NOT NULL,
  personal_philosophy text NOT NULL,
  secondary_description text NOT NULL,
  portrait_url text NOT NULL,
  updated_at bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id text PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  full_name text,
  short_description text NOT NULL,
  full_description text NOT NULL,
  category text NOT NULL,
  category_label text NOT NULL,
  technologies_json text NOT NULL,
  cover_image_url text NOT NULL,
  github_url text,
  live_url text,
  status_label text NOT NULL,
  featured integer NOT NULL DEFAULT 0,
  is_published integer NOT NULL DEFAULT 1,
  display_order integer NOT NULL DEFAULT 0,
  project_date text,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_projects_published_order ON projects(is_published, display_order);
CREATE INDEX IF NOT EXISTS idx_projects_category ON projects(category);

CREATE TABLE IF NOT EXISTS project_images (
  id text PRIMARY KEY,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  image_url text NOT NULL,
  caption text NOT NULL,
  display_order integer NOT NULL DEFAULT 0,
  created_at bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_project_images_project ON project_images(project_id);

CREATE TABLE IF NOT EXISTS roadmap_chapters (
  id text PRIMARY KEY,
  chapter_number text NOT NULL,
  title text NOT NULL,
  short_description text NOT NULL,
  detailed_description text NOT NULL,
  status text NOT NULL,
  timeframe text,
  display_order integer NOT NULL DEFAULT 0,
  is_published integer NOT NULL DEFAULT 1,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_roadmap_chapters_order ON roadmap_chapters(display_order);

CREATE TABLE IF NOT EXISTS roadmap_milestones (
  id text PRIMARY KEY,
  chapter_id text NOT NULL REFERENCES roadmap_chapters(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  technologies_json text NOT NULL DEFAULT '[]',
  status text NOT NULL DEFAULT 'Upcoming',
  timeframe text,
  display_order integer NOT NULL DEFAULT 0,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_roadmap_milestones_chapter ON roadmap_milestones(chapter_id);

CREATE TABLE IF NOT EXISTS resume_roles (
  id text PRIMARY KEY,
  role_name text NOT NULL,
  short_description text,
  is_published integer NOT NULL DEFAULT 1,
  display_order integer NOT NULL DEFAULT 0,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_resume_roles_published_order ON resume_roles(is_published, display_order);

CREATE TABLE IF NOT EXISTS resume_files (
  id text PRIMARY KEY,
  role_id text NOT NULL REFERENCES resume_roles(id) ON DELETE CASCADE,
  original_filename text NOT NULL,
  storage_key text NOT NULL,
  storage_provider text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL,
  is_active integer NOT NULL DEFAULT 1,
  uploaded_at bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_resume_files_role_active ON resume_files(role_id, is_active);

CREATE TABLE IF NOT EXISTS contact_messages (
  id text PRIMARY KEY,
  full_name text NOT NULL,
  email text NOT NULL,
  phone text,
  organization text,
  subject text,
  message text NOT NULL,
  is_read integer NOT NULL DEFAULT 0,
  ip_hash text,
  created_at bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_contact_messages_read_created ON contact_messages(is_read, created_at);

CREATE TABLE IF NOT EXISTS stored_objects (
  storage_key text PRIMARY KEY,
  bucket_type text NOT NULL,
  mime_type text NOT NULL,
  size_bytes integer NOT NULL,
  original_filename text NOT NULL,
  data bytea NOT NULL,
  created_at bigint NOT NULL
);

CREATE TABLE IF NOT EXISTS github_repository_selections (
  id text PRIMARY KEY,
  github_repo_id bigint NOT NULL UNIQUE,
  repository_name text NOT NULL,
  full_name text NOT NULL,
  repository_url text NOT NULL,
  default_description text,
  description_override text,
  language text,
  stars_count integer NOT NULL DEFAULT 0,
  forks_count integer NOT NULL DEFAULT 0,
  is_archived integer NOT NULL DEFAULT 0,
  visibility text NOT NULL DEFAULT 'public',
  github_updated_at text NOT NULL,
  is_selected integer NOT NULL DEFAULT 0,
  is_visible integer NOT NULL DEFAULT 1,
  is_featured integer NOT NULL DEFAULT 0,
  is_available integer NOT NULL DEFAULT 1,
  display_order integer NOT NULL DEFAULT 0,
  created_at bigint NOT NULL,
  updated_at bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_github_repos_selected_order
  ON github_repository_selections(is_selected, is_visible, is_available, display_order);
`;

export interface IsolatedPgTestContext {
  schemaName: string;
  db: AppDatabase;
  pool: Pool;
  openFreshConnection: () => {
    db: AppDatabase;
    pool: Pool;
    close: () => Promise<void>;
  };
  cleanup: () => Promise<void>;
}

export async function createIsolatedPgDatabase(
  prefix: string
): Promise<IsolatedPgTestContext> {
  const safePrefix = prefix.toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const schemaName = `vitest_${safePrefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const sqlUser = process.env.SQL_USER?.trim() || '';

  const adminPool = getAdminPool();
  try {
    await adminPool.query(`CREATE SCHEMA "${schemaName}"`);
    if (sqlUser) {
      await adminPool.query(
        `GRANT ALL ON SCHEMA "${schemaName}" TO "${sqlUser.replace(/"/g, '')}"`
      );
    }
  } finally {
    await adminPool.end();
  }

  const createdPools: Pool[] = [];

  const openFreshConnection = () => {
    const pool = createSchemaPool(schemaName);
    createdPools.push(pool);
    const db = drizzle(pool, { schema });
    return {
      db,
      pool,
      close: async () => {
        await pool.end().catch(() => {});
      },
    };
  };

  const primary = openFreshConnection();
  await primary.pool.query(TEST_SCHEMA_DDL);

  return {
    schemaName,
    db: primary.db,
    pool: primary.pool,
    openFreshConnection,
    cleanup: async () => {
      for (const pool of createdPools) {
        await pool.end().catch(() => {});
      }
      const dropAdminPool = getAdminPool();
      try {
        await dropAdminPool.query(
          `DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`
        );
      } finally {
        await dropAdminPool.end();
      }
    },
  };
}

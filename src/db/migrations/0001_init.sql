CREATE TABLE IF NOT EXISTS _schema_migrations (
  id TEXT PRIMARY KEY,
  applied_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  admin_user_id TEXT NOT NULL,
  csrf_token TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  user_agent TEXT,
  ip_address TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (admin_user_id) REFERENCES admin_users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_admin_user ON sessions(admin_user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS about_content (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  professional_title TEXT NOT NULL,
  secondary_positioning TEXT NOT NULL,
  education TEXT NOT NULL,
  college TEXT NOT NULL,
  location TEXT NOT NULL,
  email TEXT NOT NULL,
  github_url TEXT NOT NULL,
  github_username TEXT NOT NULL,
  linkedin_url TEXT NOT NULL,
  hero_tagline TEXT NOT NULL,
  about_heading TEXT NOT NULL,
  short_bio TEXT NOT NULL,
  personal_philosophy TEXT NOT NULL,
  secondary_description TEXT NOT NULL,
  portrait_url TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  full_name TEXT,
  short_description TEXT NOT NULL,
  full_description TEXT NOT NULL,
  category TEXT NOT NULL,
  category_label TEXT NOT NULL,
  technologies_json TEXT NOT NULL,
  cover_image_url TEXT NOT NULL,
  github_url TEXT,
  live_url TEXT,
  status_label TEXT NOT NULL,
  featured INTEGER NOT NULL DEFAULT 0,
  is_published INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  project_date TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_projects_published_order ON projects(is_published, display_order);
CREATE INDEX IF NOT EXISTS idx_projects_category ON projects(category);

CREATE TABLE IF NOT EXISTS project_images (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  image_url TEXT NOT NULL,
  caption TEXT NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_project_images_project ON project_images(project_id);

CREATE TABLE IF NOT EXISTS roadmap_chapters (
  id TEXT PRIMARY KEY,
  chapter_number TEXT NOT NULL,
  title TEXT NOT NULL,
  short_description TEXT NOT NULL,
  detailed_description TEXT NOT NULL,
  status TEXT NOT NULL,
  timeframe TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_published INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_roadmap_chapters_order ON roadmap_chapters(display_order);

CREATE TABLE IF NOT EXISTS roadmap_milestones (
  id TEXT PRIMARY KEY,
  chapter_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  technologies_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'Upcoming',
  timeframe TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (chapter_id) REFERENCES roadmap_chapters(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_roadmap_milestones_chapter ON roadmap_milestones(chapter_id);

CREATE TABLE IF NOT EXISTS resume_roles (
  id TEXT PRIMARY KEY,
  role_name TEXT NOT NULL,
  short_description TEXT,
  is_published INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_resume_roles_published_order ON resume_roles(is_published, display_order);

CREATE TABLE IF NOT EXISTS resume_files (
  id TEXT PRIMARY KEY,
  role_id TEXT NOT NULL,
  original_filename TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  storage_provider TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  uploaded_at INTEGER NOT NULL,
  FOREIGN KEY (role_id) REFERENCES resume_roles(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_resume_files_role_active ON resume_files(role_id, is_active);

CREATE TABLE IF NOT EXISTS contact_messages (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  organization TEXT,
  subject TEXT,
  message TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  ip_hash TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_contact_messages_read_created ON contact_messages(is_read, created_at);

CREATE TABLE IF NOT EXISTS stored_objects (
  storage_key TEXT PRIMARY KEY,
  bucket_type TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  original_filename TEXT NOT NULL,
  data BLOB NOT NULL,
  created_at INTEGER NOT NULL
);

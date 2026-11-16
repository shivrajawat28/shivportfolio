CREATE TABLE IF NOT EXISTS github_repository_selections (
  id TEXT PRIMARY KEY,
  github_repo_id INTEGER NOT NULL UNIQUE,
  repository_name TEXT NOT NULL,
  full_name TEXT NOT NULL,
  repository_url TEXT NOT NULL,
  default_description TEXT,
  description_override TEXT,
  language TEXT,
  stars_count INTEGER NOT NULL DEFAULT 0,
  forks_count INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  visibility TEXT NOT NULL DEFAULT 'public',
  github_updated_at TEXT NOT NULL,
  is_selected INTEGER NOT NULL DEFAULT 0,
  is_visible INTEGER NOT NULL DEFAULT 1,
  is_featured INTEGER NOT NULL DEFAULT 0,
  is_available INTEGER NOT NULL DEFAULT 1,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_github_repos_selected_order
  ON github_repository_selections(is_selected, is_visible, is_available, display_order);

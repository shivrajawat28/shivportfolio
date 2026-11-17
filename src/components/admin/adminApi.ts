export interface AdminUser {
  id: string;
  username: string;
  email: string;
}

export interface AdminOverviewStats {
  publishedProjects: number;
  draftProjects: number;
  totalMessages: number;
  unreadMessages: number;
  resumeRolesCount: number;
  roadmapChaptersCount: number;
  selectedGithubReposCount?: number;
  lastContentUpdate: number | null;
  storageDriver: 's3' | 'supabase' | 'db';
}

export interface AdminGitHubRepoRecord {
  githubRepoId: number;
  repositoryName: string;
  fullName: string;
  repositoryUrl: string;
  description: string | null;
  descriptionOverride: string | null;
  language: string | null;
  starsCount: number;
  forksCount: number;
  isArchived: boolean;
  visibility: string;
  githubUpdatedAt: string;
  isSelected: boolean;
  isVisible: boolean;
  isFeatured: boolean;
  isAvailable: boolean;
  displayOrder: number;
}

export interface AdminGitHubFetchStatus {
  ok: boolean;
  username: string;
  profileUrl: string;
  fetchedAt: number;
  totalFetched: number;
  pagesFetched: number;
  rateLimited: boolean;
  resetAt: number | null;
  error: string | null;
}

export interface AdminGitHubReposResponse {
  status: AdminGitHubFetchStatus;
  repos: AdminGitHubRepoRecord[];
}

export interface AdminProjectRecord {
  id: string;
  slug: string;
  title: string;
  fullName: string | null;
  shortDescription: string;
  fullDescription: string;
  category: string;
  categoryLabel: string;
  technologies: string[];
  coverImageUrl: string;
  githubUrl: string | null;
  liveUrl: string | null;
  statusLabel: string;
  featured: boolean;
  isPublished: boolean;
  displayOrder: number;
  projectDate: string | null;
  createdAt: number;
  updatedAt: number;
  screenshots: Array<{
    id: string;
    imageUrl: string;
    caption: string;
    displayOrder: number;
  }>;
}

export interface AdminRoadmapChapterRecord {
  id: string;
  chapterNumber: string;
  title: string;
  shortDescription: string;
  detailedDescription: string;
  status: string;
  timeframe: string | null;
  displayOrder: number;
  isPublished: boolean;
  updatedAt: number;
  milestones: Array<{
    id: string;
    title: string;
    status: string;
  }>;
}

export interface AdminResumeRoleRecord {
  id: string;
  roleName: string;
  shortDescription: string | null;
  isPublished: boolean;
  displayOrder: number;
  updatedAt: number;
  activeFile: {
    id: string;
    originalFilename: string;
    sizeBytes: number;
    storageProvider: string;
    uploadedAt: number;
    previewUrl: string;
  } | null;
}

export interface AdminContactMessageRecord {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  organization: string | null;
  subject: string | null;
  message: string;
  isRead: boolean;
  createdAt: number;
}

export class AdminApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.code = code;
  }
}

function getFallbackErrorMessage(status: number): string {
  if (status === 401) {
    return 'Session expired — please log in again.';
  }
  if (status === 403) {
    return 'CSRF or origin validation failed — please refresh the admin session and try again.';
  }
  if (status === 400) {
    return 'Invalid request payload. Please verify your selection and try again.';
  }
  if (status >= 500) {
    return 'Server temporarily unavailable. Please try again shortly.';
  }
  return `Request failed (${status})`;
}

export async function adminRequest<T>(
  url: string,
  options: {
    method?: string;
    body?: unknown;
    csrfToken?: string | null;
  } = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {};

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.csrfToken && method !== 'GET' && method !== 'HEAD') {
    headers['X-CSRF-Token'] = options.csrfToken;
  }

  const res = await fetch(url, {
    method,
    headers,
    credentials: 'same-origin',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = (await res.json().catch(() => ({}))) as T & {
    error?: string;
    code?: string;
  };
  if (!res.ok) {
    throw new AdminApiError(
      data.error || getFallbackErrorMessage(res.status),
      res.status,
      data.code
    );
  }
  return data;
}

export async function uploadAdminImage(
  file: File,
  csrfToken: string
): Promise<{ url: string; storageKey: string }> {
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch('/api/admin/upload/image', {
    method: 'POST',
    headers: {
      'X-CSRF-Token': csrfToken,
    },
    credentials: 'same-origin',
    body: formData,
  });

  const data = (await res.json().catch(() => ({}))) as {
    url?: string;
    storageKey?: string;
    error?: string;
  };
  if (!res.ok || !data.url) {
    throw new AdminApiError(data.error || 'Image upload failed.', res.status);
  }
  return { url: data.url, storageKey: data.storageKey || '' };
}

export async function uploadAdminResumePdf(
  roleId: string,
  file: File,
  csrfToken: string
): Promise<{
  fileId: string;
  originalFilename: string;
  sizeBytes: number;
  uploadedAt: number;
}> {
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(
    `/api/admin/resumes/roles/${encodeURIComponent(roleId)}/upload`,
    {
      method: 'POST',
      headers: {
        'X-CSRF-Token': csrfToken,
      },
      credentials: 'same-origin',
      body: formData,
    }
  );

  const data = (await res.json().catch(() => ({}))) as {
    fileId?: string;
    originalFilename?: string;
    sizeBytes?: number;
    uploadedAt?: number;
    error?: string;
  };
  if (!res.ok || !data.fileId) {
    throw new AdminApiError(data.error || 'PDF upload failed.', res.status);
  }
  return {
    fileId: data.fileId,
    originalFilename: data.originalFilename || file.name,
    sizeBytes: data.sizeBytes || file.size,
    uploadedAt: data.uploadedAt || Date.now(),
  };
}

export async function downloadAdminBackupArchive(csrfToken: string): Promise<{
  filename: string;
  blob: Blob;
  recordsTotal: number | null;
  assetsTotal: number | null;
}> {
  const res = await fetch('/api/admin/export', {
    method: 'POST',
    headers: {
      'X-CSRF-Token': csrfToken,
    },
    credentials: 'same-origin',
  });

  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as {
      error?: string;
      code?: string;
    };
    throw new AdminApiError(
      errData.error || getFallbackErrorMessage(res.status),
      res.status,
      errData.code
    );
  }

  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/i);
  const filename =
    match?.[1] || `portfolio-cms-export-${new Date().toISOString().replace(/[:.]/g, '-')}.zip`;

  const recordsHeader = res.headers.get('x-export-records-total');
  const assetsHeader = res.headers.get('x-export-assets-total');

  const blob = await res.blob();
  return {
    filename,
    blob,
    recordsTotal: recordsHeader ? Number(recordsHeader) : null,
    assetsTotal: assetsHeader ? Number(assetsHeader) : null,
  };
}

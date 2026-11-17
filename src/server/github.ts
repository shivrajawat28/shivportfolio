import crypto from 'crypto';
import { asc, desc, eq } from 'drizzle-orm';
import { sanitizeDbError, type AppDatabase } from '../db/index.ts';
import * as schema from '../db/schema.ts';

export const GITHUB_ACCOUNT_USERNAME = 'shivrajawat28';
export const GITHUB_PROFILE_URL = 'https://github.com/shivrajawat28';
const GITHUB_API_BASE = 'https://api.github.com';
const PER_PAGE = 100;
const MAX_PAGES = 50;

export interface VerifiedGitHubRepo {
  githubRepoId: number;
  name: string;
  fullName: string;
  htmlUrl: string;
  description: string | null;
  language: string | null;
  starsCount: number;
  forksCount: number;
  isArchived: boolean;
  visibility: string;
  updatedAt: string;
}

export interface GitHubFetchStatus {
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

export interface MergedAdminGitHubRepo {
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

export interface GitHubSelectionInput {
  githubRepoId: number;
  isSelected: boolean;
  isVisible?: boolean;
  isFeatured?: boolean;
  displayOrder?: number;
  descriptionOverride?: string | null;
}

export interface GitHubOrderItemInput {
  githubRepoId: number;
  displayOrder: number;
  isFeatured?: boolean;
  isVisible?: boolean;
}

export class GitHubValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'GitHubValidationError';
    this.status = status;
  }
}

interface RawGitHubRepoPayload {
  id?: unknown;
  name?: unknown;
  full_name?: unknown;
  html_url?: unknown;
  description?: unknown;
  language?: unknown;
  stargazers_count?: unknown;
  forks_count?: unknown;
  archived?: unknown;
  visibility?: unknown;
  private?: unknown;
  updated_at?: unknown;
  pushed_at?: unknown;
  owner?: {
    login?: unknown;
  } | null;
}

function isValidShivGitHubUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname.toLowerCase() !== 'github.com'
    ) {
      return false;
    }
    return parsed.pathname
      .toLowerCase()
      .startsWith(`/${GITHUB_ACCOUNT_USERNAME.toLowerCase()}/`);
  } catch {
    return false;
  }
}

function normalizeGitHubRepoPayload(
  raw: RawGitHubRepoPayload
): VerifiedGitHubRepo | null {
  if (!raw || typeof raw !== 'object') return null;
  if (typeof raw.id !== 'number' || !Number.isInteger(raw.id) || raw.id <= 0)
    return null;
  if (typeof raw.name !== 'string' || !raw.name.trim()) return null;
  if (typeof raw.html_url !== 'string' || !isValidShivGitHubUrl(raw.html_url))
    return null;
  if (raw.private === true) return null;

  if (raw.owner && typeof raw.owner.login === 'string') {
    if (
      raw.owner.login.toLowerCase() !== GITHUB_ACCOUNT_USERNAME.toLowerCase()
    ) {
      return null;
    }
  }

  const name = raw.name.trim();
  const fullName =
    typeof raw.full_name === 'string' && raw.full_name.trim()
      ? raw.full_name.trim()
      : `${GITHUB_ACCOUNT_USERNAME}/${name}`;

  const updatedAt =
    typeof raw.updated_at === 'string' && raw.updated_at.trim()
      ? raw.updated_at.trim()
      : typeof raw.pushed_at === 'string' && raw.pushed_at.trim()
        ? raw.pushed_at.trim()
        : new Date().toISOString();

  return {
    githubRepoId: raw.id,
    name,
    fullName,
    htmlUrl: raw.html_url.trim(),
    description:
      typeof raw.description === 'string'
        ? raw.description.trim() || null
        : null,
    language:
      typeof raw.language === 'string' ? raw.language.trim() || null : null,
    starsCount:
      typeof raw.stargazers_count === 'number'
        ? Math.max(0, Math.floor(raw.stargazers_count))
        : 0,
    forksCount:
      typeof raw.forks_count === 'number'
        ? Math.max(0, Math.floor(raw.forks_count))
        : 0,
    isArchived: Boolean(raw.archived),
    visibility:
      typeof raw.visibility === 'string' && raw.visibility.trim()
        ? raw.visibility.trim()
        : 'public',
    updatedAt,
  };
}

function hasNextPageLink(linkHeader: string | null): boolean | null {
  if (!linkHeader) return null;
  return /<[^>]+>;\s*rel="next"/i.test(linkHeader);
}

export async function fetchAllPublicGitHubRepos(
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<{ status: GitHubFetchStatus; repos: VerifiedGitHubRepo[] }> {
  const fetchedAt = Date.now();
  const token = process.env.GITHUB_TOKEN?.trim();
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'shiv-rajawat-portfolio',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const collected: VerifiedGitHubRepo[] = [];
  const seenIds = new Set<number>();
  let pagesFetched = 0;

  try {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = `${GITHUB_API_BASE}/users/${encodeURIComponent(
        GITHUB_ACCOUNT_USERNAME
      )}/repos?per_page=${PER_PAGE}&page=${page}&sort=updated&type=public`;
      const res = await fetchImpl(url, {
        headers,
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok) {
        const remaining = res.headers.get('x-ratelimit-remaining');
        const resetHeader = res.headers.get('x-ratelimit-reset');
        const retryAfter = res.headers.get('retry-after');
        const requestId = res.headers.get('x-github-request-id');
        const resetAt =
          resetHeader && !Number.isNaN(Number(resetHeader))
            ? Number(resetHeader) * 1000
            : null;

        let upstreamMessage = '';
        try {
          const errJson = (await res.json()) as { message?: unknown };
          if (typeof errJson?.message === 'string') {
            upstreamMessage = errJson.message.trim();
          }
        } catch {
          // Ignore non-JSON upstream error body
        }

        const lowerMsg = upstreamMessage.toLowerCase();
        const isPrimaryRateLimit =
          res.status === 429 ||
          (res.status === 403 &&
            (remaining === '0' ||
              lowerMsg.includes('api rate limit exceeded')));
        const isSecondaryRateLimit =
          res.status === 403 &&
          (Boolean(retryAfter) ||
            lowerMsg.includes('secondary rate limit') ||
            lowerMsg.includes('abuse'));
        const rateLimited = isPrimaryRateLimit || isSecondaryRateLimit;

        console.warn('[github] Upstream GitHub API request failed:', {
          status: res.status,
          page,
          remaining,
          retryAfter,
          requestId,
          hasToken: Boolean(token),
          message: upstreamMessage || null,
        });

        let errorMessage = `GitHub API returned status ${res.status}.`;
        if (res.status === 401) {
          errorMessage =
            'GitHub API rejected the configured server GITHUB_TOKEN (expired or invalid).';
        } else if (isPrimaryRateLimit) {
          errorMessage = resetAt
            ? `GitHub API rate limit reached — try refreshing later (resets at ${new Date(
                resetAt
              ).toLocaleTimeString()}).`
            : 'GitHub API rate limit reached — try refreshing later.';
        } else if (isSecondaryRateLimit) {
          errorMessage =
            'GitHub API temporarily throttled requests — try refreshing later.';
        } else if (res.status === 403) {
          errorMessage = upstreamMessage
            ? `GitHub API access restricted (HTTP 403): ${upstreamMessage}`
            : 'GitHub API returned HTTP 403.';
        }

        return {
          status: {
            ok: false,
            username: GITHUB_ACCOUNT_USERNAME,
            profileUrl: GITHUB_PROFILE_URL,
            fetchedAt,
            totalFetched: 0,
            pagesFetched,
            rateLimited,
            resetAt,
            error: errorMessage,
          },
          repos: [],
        };
      }

      const rawPage = (await res.json()) as unknown;
      if (!Array.isArray(rawPage)) {
        return {
          status: {
            ok: false,
            username: GITHUB_ACCOUNT_USERNAME,
            profileUrl: GITHUB_PROFILE_URL,
            fetchedAt,
            totalFetched: 0,
            pagesFetched,
            rateLimited: false,
            resetAt: null,
            error: 'Unexpected response format from GitHub API.',
          },
          repos: [],
        };
      }

      pagesFetched += 1;

      for (const rawItem of rawPage) {
        const normalized = normalizeGitHubRepoPayload(
          rawItem as RawGitHubRepoPayload
        );
        if (normalized && !seenIds.has(normalized.githubRepoId)) {
          seenIds.add(normalized.githubRepoId);
          collected.push(normalized);
        }
      }

      const nextFromLink = hasNextPageLink(res.headers.get('link'));
      if (nextFromLink === true) {
        continue;
      }
      if (nextFromLink === false || rawPage.length < PER_PAGE) {
        break;
      }
    }

    return {
      status: {
        ok: true,
        username: GITHUB_ACCOUNT_USERNAME,
        profileUrl: GITHUB_PROFILE_URL,
        fetchedAt,
        totalFetched: collected.length,
        pagesFetched,
        rateLimited: false,
        resetAt: null,
        error: null,
      },
      repos: collected,
    };
  } catch (err) {
    console.warn('[github] Network error reaching GitHub API:', {
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    return {
      status: {
        ok: false,
        username: GITHUB_ACCOUNT_USERNAME,
        profileUrl: GITHUB_PROFILE_URL,
        fetchedAt,
        totalFetched: 0,
        pagesFetched,
        rateLimited: false,
        resetAt: null,
        error:
          err instanceof Error
            ? `Failed to reach GitHub API: ${err.message}`
            : 'Failed to reach GitHub API.',
      },
      repos: [],
    };
  }
}

export async function syncFetchedReposIntoDatabase(
  db: AppDatabase,
  fetchedRepos: VerifiedGitHubRepo[]
): Promise<void> {
  const now = Date.now();
  const byId = new Map(fetchedRepos.map((r) => [r.githubRepoId, r]));

  try {
    await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(schema.githubRepositorySelections);
      const existingIds = new Set<number>();

      for (const row of existingRows) {
        existingIds.add(row.githubRepoId);
        const fresh = byId.get(row.githubRepoId);
        if (fresh) {
          await tx
            .update(schema.githubRepositorySelections)
            .set({
              repositoryName: fresh.name,
              fullName: fresh.fullName,
              repositoryUrl: fresh.htmlUrl,
              defaultDescription: fresh.description,
              language: fresh.language,
              starsCount: fresh.starsCount,
              forksCount: fresh.forksCount,
              isArchived: fresh.isArchived ? 1 : 0,
              visibility: fresh.visibility,
              githubUpdatedAt: fresh.updatedAt,
              isAvailable: 1,
              updatedAt: now,
            })
            .where(eq(schema.githubRepositorySelections.id, row.id));
        } else if (row.isAvailable !== 0) {
          await tx
            .update(schema.githubRepositorySelections)
            .set({ isAvailable: 0, updatedAt: now })
            .where(eq(schema.githubRepositorySelections.id, row.id));
        }
      }

      for (const fresh of fetchedRepos) {
        if (existingIds.has(fresh.githubRepoId)) continue;
        await tx
          .insert(schema.githubRepositorySelections)
          .values({
            id: crypto.randomUUID(),
            githubRepoId: fresh.githubRepoId,
            repositoryName: fresh.name,
            fullName: fresh.fullName,
            repositoryUrl: fresh.htmlUrl,
            defaultDescription: fresh.description,
            descriptionOverride: null,
            language: fresh.language,
            starsCount: fresh.starsCount,
            forksCount: fresh.forksCount,
            isArchived: fresh.isArchived ? 1 : 0,
            visibility: fresh.visibility,
            githubUpdatedAt: fresh.updatedAt,
            isSelected: 0,
            isVisible: 1,
            isFeatured: 0,
            isAvailable: 1,
            displayOrder: 0,
            createdAt: now,
            updatedAt: now,
          })
          .onConflictDoNothing();
      }
    });
  } catch (error) {
    throw sanitizeDbError(error, 'syncFetchedReposIntoDatabase');
  }
}

async function buildMergedAdminGitHubRepos(
  db: AppDatabase,
  status: GitHubFetchStatus,
  fetchedRepos: VerifiedGitHubRepo[]
): Promise<MergedAdminGitHubRepo[]> {
  try {
    const savedRows = await db
      .select()
      .from(schema.githubRepositorySelections)
      .orderBy(asc(schema.githubRepositorySelections.displayOrder));

    const savedByRepoId = new Map(
      savedRows.map((row) => [row.githubRepoId, row])
    );
    const merged: MergedAdminGitHubRepo[] = [];
    const includedIds = new Set<number>();

    if (status.ok) {
      for (const gh of fetchedRepos) {
        includedIds.add(gh.githubRepoId);
        const saved = savedByRepoId.get(gh.githubRepoId);
        merged.push({
          githubRepoId: gh.githubRepoId,
          repositoryName: gh.name,
          fullName: gh.fullName,
          repositoryUrl: gh.htmlUrl,
          description: gh.description,
          descriptionOverride: saved?.descriptionOverride ?? null,
          language: gh.language,
          starsCount: gh.starsCount,
          forksCount: gh.forksCount,
          isArchived: gh.isArchived,
          visibility: gh.visibility,
          githubUpdatedAt: gh.updatedAt,
          isSelected: saved ? saved.isSelected === 1 : false,
          isVisible: saved ? saved.isVisible === 1 : true,
          isFeatured: saved ? saved.isFeatured === 1 : false,
          isAvailable: true,
          displayOrder:
            saved && saved.isSelected === 1
              ? saved.displayOrder
              : Number.MAX_SAFE_INTEGER,
        });
      }
    }

    for (const saved of savedRows) {
      if (includedIds.has(saved.githubRepoId)) continue;
      merged.push({
        githubRepoId: saved.githubRepoId,
        repositoryName: saved.repositoryName,
        fullName: saved.fullName,
        repositoryUrl: saved.repositoryUrl,
        description: saved.defaultDescription,
        descriptionOverride: saved.descriptionOverride,
        language: saved.language,
        starsCount: saved.starsCount,
        forksCount: saved.forksCount,
        isArchived: saved.isArchived === 1,
        visibility: saved.visibility,
        githubUpdatedAt: saved.githubUpdatedAt,
        isSelected: saved.isSelected === 1,
        isVisible: saved.isVisible === 1,
        isFeatured: saved.isFeatured === 1,
        isAvailable: saved.isAvailable === 1,
        displayOrder:
          saved.isSelected === 1
            ? saved.displayOrder
            : Number.MAX_SAFE_INTEGER,
      });
    }

    merged.sort((a, b) => {
      if (a.isSelected !== b.isSelected) {
        return a.isSelected ? -1 : 1;
      }
      if (a.isSelected && b.isSelected && a.displayOrder !== b.displayOrder) {
        return a.displayOrder - b.displayOrder;
      }
      return b.githubUpdatedAt.localeCompare(a.githubUpdatedAt);
    });

    return merged;
  } catch (error) {
    throw sanitizeDbError(error, 'buildMergedAdminGitHubRepos');
  }
}

export async function getAdminGitHubRepositories(
  db: AppDatabase,
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<{
  status: GitHubFetchStatus;
  repos: MergedAdminGitHubRepo[];
}> {
  const { status, repos: fetchedRepos } =
    await fetchAllPublicGitHubRepos(fetchImpl);

  if (status.ok) {
    await syncFetchedReposIntoDatabase(db, fetchedRepos);
  }

  return {
    status,
    repos: await buildMergedAdminGitHubRepos(db, status, fetchedRepos),
  };
}

export async function saveGitHubSelections(
  db: AppDatabase,
  selections: GitHubSelectionInput[],
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<{ status: GitHubFetchStatus; repos: MergedAdminGitHubRepo[] }> {
  if (!Array.isArray(selections)) {
    throw new GitHubValidationError(
      'Invalid repository selection: selections must be an array.'
    );
  }

  const seenIds = new Set<number>();
  for (const item of selections) {
    if (
      !item ||
      typeof item.githubRepoId !== 'number' ||
      !Number.isInteger(item.githubRepoId) ||
      item.githubRepoId <= 0
    ) {
      throw new GitHubValidationError(
        'Invalid repository selection: each item must contain a valid positive numeric githubRepoId.'
      );
    }
    if (typeof item.isSelected !== 'boolean') {
      throw new GitHubValidationError(
        'Invalid repository selection: isSelected must be a boolean.'
      );
    }
    if (item.isVisible !== undefined && typeof item.isVisible !== 'boolean') {
      throw new GitHubValidationError(
        'Invalid repository selection: isVisible must be a boolean.'
      );
    }
    if (item.isFeatured !== undefined && typeof item.isFeatured !== 'boolean') {
      throw new GitHubValidationError(
        'Invalid repository selection: isFeatured must be a boolean.'
      );
    }
    if (
      item.displayOrder !== undefined &&
      (typeof item.displayOrder !== 'number' ||
        !Number.isFinite(item.displayOrder) ||
        item.displayOrder < 0)
    ) {
      throw new GitHubValidationError(
        'Invalid repository selection: displayOrder must be a non-negative number.'
      );
    }
    if (
      item.descriptionOverride !== undefined &&
      item.descriptionOverride !== null &&
      typeof item.descriptionOverride !== 'string'
    ) {
      throw new GitHubValidationError(
        'Invalid repository selection: descriptionOverride must be a string.'
      );
    }
    if (seenIds.has(item.githubRepoId)) {
      throw new GitHubValidationError(
        `Duplicate githubRepoId ${item.githubRepoId} in request.`
      );
    }
    seenIds.add(item.githubRepoId);
  }

  const existingRows = await db
    .select()
    .from(schema.githubRepositorySelections);
  const existingByRepoId = new Map(
    existingRows.map((r) => [r.githubRepoId, r])
  );

  const hasUnverifiedRepoIds = selections.some((item) => {
    const existing = existingByRepoId.get(item.githubRepoId);
    return !existing || !isValidShivGitHubUrl(existing.repositoryUrl);
  });

  let fetchedRepos: VerifiedGitHubRepo[] = [];
  let status: GitHubFetchStatus = {
    ok: true,
    username: GITHUB_ACCOUNT_USERNAME,
    profileUrl: GITHUB_PROFILE_URL,
    fetchedAt: Date.now(),
    totalFetched: existingRows.filter((r) => r.isAvailable === 1).length,
    pagesFetched: 0,
    rateLimited: false,
    resetAt: null,
    error: null,
  };

  if (hasUnverifiedRepoIds) {
    const fetchResult = await fetchAllPublicGitHubRepos(fetchImpl);
    status = fetchResult.status;
    fetchedRepos = fetchResult.repos;
  }

  const verifiedByRepoId = new Map(
    fetchedRepos.map((r) => [r.githubRepoId, r])
  );

  const resolvedPayloads: Array<{
    githubRepoId: number;
    verified: VerifiedGitHubRepo;
    isSelected: boolean;
    isVisible: boolean;
    isFeatured: boolean;
    displayOrder: number;
    descriptionOverride: string | null;
  }> = [];

  for (let idx = 0; idx < selections.length; idx++) {
    const item = selections[idx];
    let verified = verifiedByRepoId.get(item.githubRepoId);

    if (!verified) {
      const existing = existingByRepoId.get(item.githubRepoId);
      if (existing && isValidShivGitHubUrl(existing.repositoryUrl)) {
        verified = {
          githubRepoId: existing.githubRepoId,
          name: existing.repositoryName,
          fullName: existing.fullName,
          htmlUrl: existing.repositoryUrl,
          description: existing.defaultDescription,
          language: existing.language,
          starsCount: existing.starsCount,
          forksCount: existing.forksCount,
          isArchived: existing.isArchived === 1,
          visibility: existing.visibility,
          updatedAt: existing.githubUpdatedAt,
        };
      }
    }

    if (!verified) {
      throw new GitHubValidationError(
        `Invalid repository selection: repository ID ${item.githubRepoId} could not be verified under github.com/${GITHUB_ACCOUNT_USERNAME}.`
      );
    }

    const sanitizedOverride =
      typeof item.descriptionOverride === 'string'
        ? item.descriptionOverride.trim().slice(0, 500) || null
        : null;

    resolvedPayloads.push({
      githubRepoId: item.githubRepoId,
      verified,
      isSelected: item.isSelected,
      isVisible: item.isVisible !== false,
      isFeatured: Boolean(item.isFeatured),
      displayOrder:
        typeof item.displayOrder === 'number' &&
        Number.isFinite(item.displayOrder)
          ? Math.max(0, Math.floor(item.displayOrder))
          : idx,
      descriptionOverride: sanitizedOverride,
    });
  }

  const selectedSorted = resolvedPayloads
    .filter((p) => p.isSelected)
    .sort((a, b) => a.displayOrder - b.displayOrder);
  selectedSorted.forEach((item, idx) => {
    item.displayOrder = idx;
  });

  const now = Date.now();
  const submittedIds = new Set(resolvedPayloads.map((p) => p.githubRepoId));

  try {
    await db.transaction(async (tx) => {
      for (const payload of resolvedPayloads) {
        const existing = existingByRepoId.get(payload.githubRepoId);
        if (existing) {
          await tx
            .update(schema.githubRepositorySelections)
            .set({
              repositoryName: payload.verified.name,
              fullName: payload.verified.fullName,
              repositoryUrl: payload.verified.htmlUrl,
              defaultDescription: payload.verified.description,
              descriptionOverride: payload.descriptionOverride,
              language: payload.verified.language,
              starsCount: payload.verified.starsCount,
              forksCount: payload.verified.forksCount,
              isArchived: payload.verified.isArchived ? 1 : 0,
              visibility: payload.verified.visibility,
              githubUpdatedAt: payload.verified.updatedAt,
              isSelected: payload.isSelected ? 1 : 0,
              isVisible: payload.isVisible ? 1 : 0,
              isFeatured: payload.isSelected && payload.isFeatured ? 1 : 0,
              isAvailable: existing.isAvailable,
              displayOrder: payload.isSelected ? payload.displayOrder : 0,
              updatedAt: now,
            })
            .where(eq(schema.githubRepositorySelections.id, existing.id));
        } else {
          await tx.insert(schema.githubRepositorySelections).values({
            id: crypto.randomUUID(),
            githubRepoId: payload.githubRepoId,
            repositoryName: payload.verified.name,
            fullName: payload.verified.fullName,
            repositoryUrl: payload.verified.htmlUrl,
            defaultDescription: payload.verified.description,
            descriptionOverride: payload.descriptionOverride,
            language: payload.verified.language,
            starsCount: payload.verified.starsCount,
            forksCount: payload.verified.forksCount,
            isArchived: payload.verified.isArchived ? 1 : 0,
            visibility: payload.verified.visibility,
            githubUpdatedAt: payload.verified.updatedAt,
            isSelected: payload.isSelected ? 1 : 0,
            isVisible: payload.isVisible ? 1 : 0,
            isFeatured: payload.isSelected && payload.isFeatured ? 1 : 0,
            isAvailable: 1,
            displayOrder: payload.isSelected ? payload.displayOrder : 0,
            createdAt: now,
            updatedAt: now,
          });
        }
      }

      for (const existing of existingRows) {
        if (
          !submittedIds.has(existing.githubRepoId) &&
          existing.isSelected === 1
        ) {
          await tx
            .update(schema.githubRepositorySelections)
            .set({ isSelected: 0, isFeatured: 0, updatedAt: now })
            .where(eq(schema.githubRepositorySelections.id, existing.id));
        }
      }
    });
  } catch (error) {
    throw sanitizeDbError(error, 'saveGitHubSelections');
  }

  if (hasUnverifiedRepoIds && status.ok) {
    await syncFetchedReposIntoDatabase(db, fetchedRepos);
  }

  return {
    status,
    repos: await buildMergedAdminGitHubRepos(db, status, fetchedRepos),
  };
}

export async function updateGitHubRepositoryOrder(
  db: AppDatabase,
  items: GitHubOrderItemInput[]
): Promise<void> {
  if (!Array.isArray(items) || items.length === 0) {
    throw new GitHubValidationError('items array is required.');
  }

  const existingRows = await db
    .select()
    .from(schema.githubRepositorySelections);
  const existingByRepoId = new Map(
    existingRows.map((r) => [r.githubRepoId, r])
  );

  for (const item of items) {
    if (
      !item ||
      typeof item.githubRepoId !== 'number' ||
      !Number.isInteger(item.githubRepoId) ||
      item.githubRepoId <= 0
    ) {
      throw new GitHubValidationError('Invalid githubRepoId in order list.');
    }
    if (!existingByRepoId.has(item.githubRepoId)) {
      throw new GitHubValidationError(
        `Repository ID ${item.githubRepoId} is not saved in curated selections.`
      );
    }
  }

  const now = Date.now();
  const normalized = [...items].sort((a, b) => a.displayOrder - b.displayOrder);

  try {
    await db.transaction(async (tx) => {
      for (let idx = 0; idx < normalized.length; idx++) {
        const item = normalized[idx];
        const existing = existingByRepoId.get(item.githubRepoId)!;
        await tx
          .update(schema.githubRepositorySelections)
          .set({
            displayOrder: idx,
            isFeatured:
              typeof item.isFeatured === 'boolean'
                ? item.isFeatured
                  ? 1
                  : 0
                : existing.isFeatured,
            isVisible:
              typeof item.isVisible === 'boolean'
                ? item.isVisible
                  ? 1
                  : 0
                : existing.isVisible,
            updatedAt: now,
          })
          .where(eq(schema.githubRepositorySelections.id, existing.id));
      }
    });
  } catch (error) {
    throw sanitizeDbError(error, 'updateGitHubRepositoryOrder');
  }
}

export async function getPublicCuratedGitHubRepos(db: AppDatabase) {
  try {
    const allRows = await db
      .select()
      .from(schema.githubRepositorySelections)
      .orderBy(
        asc(schema.githubRepositorySelections.displayOrder),
        desc(schema.githubRepositorySelections.isFeatured),
        desc(schema.githubRepositorySelections.githubUpdatedAt)
      );

    const rows = allRows.filter(
      (r) => r.isSelected === 1 && r.isVisible === 1 && r.isAvailable === 1
    );

    return rows.map((row) => ({
      id: row.githubRepoId,
      name: row.repositoryName,
      description: row.descriptionOverride || row.defaultDescription || null,
      html_url: row.repositoryUrl,
      language: row.language,
      updated_at: row.githubUpdatedAt,
      starsCount: row.starsCount,
      forksCount: row.forksCount,
      isFeatured: row.isFeatured === 1,
    }));
  } catch (error) {
    throw sanitizeDbError(error, 'getPublicCuratedGitHubRepos');
  }
}

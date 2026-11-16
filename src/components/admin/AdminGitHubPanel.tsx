import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Check,
  Eye,
  EyeOff,
  GitBranch,
  GitFork,
  Github,
  GripVertical,
  RefreshCw,
  Save,
  Search,
  Star,
  X,
} from 'lucide-react';
import {
  AdminApiError,
  adminRequest,
  type AdminGitHubFetchStatus,
  type AdminGitHubRepoRecord,
  type AdminGitHubReposResponse,
} from './adminApi';

interface AdminGitHubPanelProps {
  csrfToken: string;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onSessionExpired: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onPortfolioChanged: () => void;
}

type SelectionFilter = 'all' | 'selected' | 'unselected';

function serializeCurationSnapshot(repos: AdminGitHubRepoRecord[]): string {
  const curated = repos
    .filter((r) => r.isSelected || (r.descriptionOverride ?? '').trim() !== '')
    .map((r) => ({
      id: r.githubRepoId,
      isSelected: r.isSelected,
      isVisible: r.isVisible,
      isFeatured: r.isFeatured,
      displayOrder: r.isSelected ? r.displayOrder : 0,
      descriptionOverride: (r.descriptionOverride ?? '').trim(),
    }))
    .sort((a, b) => a.id - b.id);
  return JSON.stringify(curated);
}

function normalizeSelectedOrder(repos: AdminGitHubRepoRecord[]): AdminGitHubRepoRecord[] {
  const selected = repos
    .filter((r) => r.isSelected)
    .sort((a, b) => a.displayOrder - b.displayOrder);
  const orderMap = new Map<number, number>();
  selected.forEach((r, idx) => orderMap.set(r.githubRepoId, idx));

  return repos.map((r) =>
    r.isSelected
      ? { ...r, displayOrder: orderMap.get(r.githubRepoId) ?? 0 }
      : { ...r, displayOrder: Number.MAX_SAFE_INTEGER }
  );
}

export function AdminGitHubPanel({
  csrfToken,
  onNotify,
  onSessionExpired,
  onDirtyChange,
  onPortfolioChanged,
}: AdminGitHubPanelProps) {
  const [repos, setRepos] = useState<AdminGitHubRepoRecord[]>([]);
  const [savedSnapshot, setSavedSnapshot] = useState<string>('[]');
  const [status, setStatus] = useState<AdminGitHubFetchStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [languageFilter, setLanguageFilter] = useState<string>('ALL');
  const [selectionFilter, setSelectionFilter] = useState<SelectionFilter>('all');
  const [draggedRepoId, setDraggedRepoId] = useState<number | null>(null);
  const [dragOverRepoId, setDragOverRepoId] = useState<number | null>(null);

  const isDirty = useMemo(() => {
    return serializeCurationSnapshot(repos) !== savedSnapshot;
  }, [repos, savedSnapshot]);

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const loadRepositories = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await adminRequest<AdminGitHubReposResponse>(
        '/api/admin/github/repos'
      );
      const normalized = normalizeSelectedOrder(data.repos);
      setRepos(normalized);
      setSavedSnapshot(serializeCurationSnapshot(normalized));
      setStatus(data.status);
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to load GitHub repositories.';
      setLoadError(message);
      onNotify('error', message);
    } finally {
      setLoading(false);
    }
  }, [onNotify, onSessionExpired]);

  useEffect(() => {
    loadRepositories();
  }, [loadRepositories]);

  const handleRefresh = async () => {
    setRefreshing(true);
    setActionError(null);
    try {
      const data = await adminRequest<AdminGitHubReposResponse>(
        '/api/admin/github/refresh',
        {
          method: 'POST',
          csrfToken,
        }
      );
      setStatus(data.status);

      // Merge fresh GitHub metadata without discarding unsaved local selections/order
      setRepos((prev) => {
        const localById = new Map(prev.map((r) => [r.githubRepoId, r]));
        const merged = data.repos.map((fresh) => {
          const local = localById.get(fresh.githubRepoId);
          if (!local) return fresh;
          return {
            ...fresh,
            isSelected: local.isSelected,
            isVisible: local.isVisible,
            isFeatured: local.isFeatured,
            displayOrder: local.displayOrder,
            descriptionOverride: local.descriptionOverride,
          };
        });
        return normalizeSelectedOrder(merged);
      });

      if (data.status.ok) {
        onNotify(
          'success',
          `Synced ${data.status.totalFetched} public repositories from @${data.status.username}.`
        );
      } else {
        const msg =
          data.status.error ||
          'GitHub API unavailable. Saved selections were preserved.';
        setActionError(msg);
        onNotify('error', msg);
      }
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to refresh GitHub repositories.';
      setActionError(message);
      onNotify('error', message);
    } finally {
      setRefreshing(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setActionError(null);
    try {
      const normalized = normalizeSelectedOrder(repos);
      const selectionsPayload = normalized.map((repo) => ({
        githubRepoId: repo.githubRepoId,
        isSelected: repo.isSelected,
        isVisible: repo.isVisible,
        isFeatured: repo.isFeatured,
        displayOrder: repo.isSelected ? repo.displayOrder : 0,
        descriptionOverride: repo.descriptionOverride?.trim() || null,
      }));

      const data = await adminRequest<AdminGitHubReposResponse>(
        '/api/admin/github/selections',
        {
          method: 'PUT',
          csrfToken,
          body: { selections: selectionsPayload },
        }
      );

      const savedNormalized = normalizeSelectedOrder(data.repos);
      setRepos(savedNormalized);
      setSavedSnapshot(serializeCurationSnapshot(savedNormalized));
      setStatus(data.status);
      onDirtyChange(false);
      onPortfolioChanged();
      onNotify('success', 'GitHub showcase selections saved.');
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to save GitHub selections.';
      setActionError(message);
      onNotify('error', message);
    } finally {
      setSaving(false);
    }
  };

  const toggleSelectRepo = (githubRepoId: number) => {
    setRepos((prev) => {
      const maxOrder = prev
        .filter((r) => r.isSelected)
        .reduce((acc, r) => Math.max(acc, r.displayOrder), -1);

      const updated = prev.map((r) => {
        if (r.githubRepoId !== githubRepoId) return r;
        const nextSelected = !r.isSelected;
        return {
          ...r,
          isSelected: nextSelected,
          isVisible: nextSelected ? true : r.isVisible,
          isFeatured: nextSelected ? r.isFeatured : false,
          displayOrder: nextSelected ? maxOrder + 1 : Number.MAX_SAFE_INTEGER,
        };
      });
      return normalizeSelectedOrder(updated);
    });
  };

  const updateRepoField = (
    githubRepoId: number,
    patch: Partial<
      Pick<AdminGitHubRepoRecord, 'isVisible' | 'isFeatured' | 'descriptionOverride'>
    >
  ) => {
    setRepos((prev) =>
      prev.map((r) => (r.githubRepoId === githubRepoId ? { ...r, ...patch } : r))
    );
  };

  const selectedRepos = useMemo(() => {
    return repos
      .filter((r) => r.isSelected)
      .sort((a, b) => a.displayOrder - b.displayOrder);
  }, [repos]);

  const moveSelectedRepo = (githubRepoId: number, direction: -1 | 1) => {
    const idx = selectedRepos.findIndex((r) => r.githubRepoId === githubRepoId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= selectedRepos.length) return;

    const reordered = [...selectedRepos];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);

    const newOrderMap = new Map(reordered.map((r, i) => [r.githubRepoId, i]));
    setRepos((prev) =>
      prev.map((r) =>
        r.isSelected
          ? { ...r, displayOrder: newOrderMap.get(r.githubRepoId) ?? r.displayOrder }
          : r
      )
    );
  };

  const handleDropReorder = (targetRepoId: number) => {
    if (draggedRepoId === null || draggedRepoId === targetRepoId) {
      setDraggedRepoId(null);
      setDragOverRepoId(null);
      return;
    }

    const fromIdx = selectedRepos.findIndex((r) => r.githubRepoId === draggedRepoId);
    const toIdx = selectedRepos.findIndex((r) => r.githubRepoId === targetRepoId);
    if (fromIdx < 0 || toIdx < 0) {
      setDraggedRepoId(null);
      setDragOverRepoId(null);
      return;
    }

    const reordered = [...selectedRepos];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);
    const newOrderMap = new Map(reordered.map((r, i) => [r.githubRepoId, i]));

    setRepos((prev) =>
      prev.map((r) =>
        r.isSelected
          ? { ...r, displayOrder: newOrderMap.get(r.githubRepoId) ?? r.displayOrder }
          : r
      )
    );
    setDraggedRepoId(null);
    setDragOverRepoId(null);
  };

  const availableLanguages = useMemo(() => {
    const langs = new Set<string>();
    let hasUnspecified = false;
    for (const r of repos) {
      if (r.language) {
        langs.add(r.language);
      } else {
        hasUnspecified = true;
      }
    }
    const sorted = Array.from(langs).sort((a, b) => a.localeCompare(b));
    return { sorted, hasUnspecified };
  }, [repos]);

  const filteredRepos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return repos.filter((repo) => {
      if (selectionFilter === 'selected' && !repo.isSelected) return false;
      if (selectionFilter === 'unselected' && repo.isSelected) return false;

      if (languageFilter === '__UNSPECIFIED__' && repo.language !== null) {
        return false;
      }
      if (
        languageFilter !== 'ALL' &&
        languageFilter !== '__UNSPECIFIED__' &&
        repo.language !== languageFilter
      ) {
        return false;
      }

      if (q) {
        const text = [
          repo.repositoryName,
          repo.description || '',
          repo.descriptionOverride || '',
          repo.language || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!text.includes(q)) return false;
      }

      return true;
    });
  }, [repos, searchQuery, languageFilter, selectionFilter]);

  const handleSelectAllFiltered = () => {
    const filteredIds = new Set(filteredRepos.map((r) => r.githubRepoId));
    setRepos((prev) => {
      let nextOrder =
        prev
          .filter((r) => r.isSelected)
          .reduce((acc, r) => Math.max(acc, r.displayOrder), -1) + 1;

      const updated = prev.map((r) => {
        if (!filteredIds.has(r.githubRepoId) || r.isSelected) return r;
        const assigned = nextOrder;
        nextOrder += 1;
        return {
          ...r,
          isSelected: true,
          isVisible: true,
          displayOrder: assigned,
        };
      });
      return normalizeSelectedOrder(updated);
    });
  };

  const handleDeselectAllFiltered = () => {
    const filteredIds = new Set(filteredRepos.map((r) => r.githubRepoId));
    setRepos((prev) =>
      normalizeSelectedOrder(
        prev.map((r) =>
          filteredIds.has(r.githubRepoId)
            ? {
                ...r,
                isSelected: false,
                isFeatured: false,
                displayOrder: Number.MAX_SAFE_INTEGER,
              }
            : r
        )
      )
    );
  };

  const visiblePublishedCount = selectedRepos.filter(
    (r) => r.isVisible && r.isAvailable
  ).length;

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-[#D7E2EA]/50 mb-1">
            <Github className="w-3.5 h-3.5" />
            <span>@{status?.username || 'shivrajawat28'}</span>
          </div>
          <h2 className="text-2xl font-bold uppercase tracking-wide text-[#D7E2EA]">
            GitHub Manager
          </h2>
          <p className="text-sm font-light text-[#D7E2EA]/60">
            Select, curate, and order public repositories displayed on your
            portfolio.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleRefresh}
            disabled={loading || refreshing}
            className="rounded-full border border-[#D7E2EA]/30 px-5 py-2.5 text-xs uppercase tracking-widest text-[#D7E2EA] inline-flex items-center gap-2 hover:bg-[#D7E2EA]/10 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
            />
            <span>
              {refreshing ? 'Refreshing...' : 'Refresh GitHub Repositories'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={loading || saving}
            className={`rounded-full px-6 py-2.5 text-xs font-semibold uppercase tracking-widest inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 transition-colors ${
              isDirty
                ? 'bg-[#D7E2EA] text-[#0C0C0C] hover:opacity-90'
                : 'border border-[#D7E2EA]/30 bg-[#121212] text-[#D7E2EA] hover:bg-[#D7E2EA]/10'
            }`}
          >
            <Save className="w-4 h-4" />
            <span>
              {saving
                ? 'Saving...'
                : isDirty
                  ? 'Save Changes*'
                  : 'Save Changes'}
            </span>
          </button>
        </div>
      </div>

      {/* Persistent Action Error Banner (unsaved selections kept intact) */}
      {actionError && (
        <div
          role="alert"
          className="rounded-[24px] border border-red-400/35 bg-red-500/10 px-5 py-4 text-sm text-red-200 flex flex-wrap items-start justify-between gap-3"
        >
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="font-medium uppercase tracking-wider text-xs mb-1">
                Action Failed — Local Selections Preserved
              </p>
              <p className="text-xs font-light text-red-100/90">
                {actionError}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Dismiss error"
            className="rounded-full border border-red-300/35 p-1.5 text-red-200 hover:bg-red-500/15 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Sync Status / Rate-Limit Warning */}
      {status && !status.ok && (
        <div
          role="alert"
          className="rounded-[24px] border border-amber-400/35 bg-amber-500/10 px-5 py-4 text-sm text-amber-200 flex flex-wrap items-start gap-3"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="font-medium uppercase tracking-wider text-xs mb-1">
              {status.rateLimited
                ? 'GitHub API Rate Limit Reached'
                : 'GitHub API Temporarily Unavailable'}
            </p>
            <p className="text-xs font-light text-amber-100/85">
              {status.error} Your previously saved selections remain preserved.
            </p>
          </div>
        </div>
      )}

      {/* Summary Strip */}
      {!loading && !loadError && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-[20px] border border-[#D7E2EA]/15 bg-[#121212] px-5 py-4">
            <p className="text-[11px] uppercase tracking-widest text-[#D7E2EA]/50">
              Available Public Repos
            </p>
            <p className="text-2xl font-black tabular-nums text-[#D7E2EA] mt-1">
              {repos.filter((r) => r.isAvailable).length}
            </p>
          </div>
          <div className="rounded-[20px] border border-[#D7E2EA]/15 bg-[#121212] px-5 py-4">
            <p className="text-[11px] uppercase tracking-widest text-[#D7E2EA]/50">
              Selected for Showcase
            </p>
            <p className="text-2xl font-black tabular-nums text-[#D7E2EA] mt-1">
              {selectedRepos.length}
            </p>
          </div>
          <div className="rounded-[20px] border border-[#D7E2EA]/15 bg-[#121212] px-5 py-4">
            <p className="text-[11px] uppercase tracking-widest text-[#D7E2EA]/50">
              Publicly Visible
            </p>
            <p className="text-2xl font-black tabular-nums text-[#D7E2EA] mt-1">
              {visiblePublishedCount}
            </p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-28 rounded-[24px] border border-[#D7E2EA]/15 bg-[#121212] animate-pulse"
            />
          ))}
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="rounded-[28px] border border-red-400/35 bg-red-500/10 p-10 text-center"
        >
          <p className="text-base font-medium uppercase tracking-wide text-red-200 mb-2">
            Could Not Load GitHub Manager
          </p>
          <p className="text-sm font-light text-red-200/80 mb-5">{loadError}</p>
          <button
            type="button"
            onClick={loadRepositories}
            className="rounded-full border border-red-300/40 px-6 py-2 text-xs uppercase tracking-widest text-red-100 hover:bg-red-500/15 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {/* Selected Showcase Order & Overrides */}
          <section className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#121212] p-5 sm:p-6 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold uppercase tracking-wide text-[#D7E2EA]">
                  Selected Showcase Order ({selectedRepos.length})
                </h3>
                <p className="text-xs font-light text-[#D7E2EA]/55">
                  Drag cards or use arrows to reorder. Featured status, visibility,
                  and custom display descriptions apply after clicking Save Changes.
                </p>
              </div>
              {isDirty && (
                <span className="text-xs uppercase tracking-widest text-amber-300">
                  Unsaved Changes
                </span>
              )}
            </div>

            {selectedRepos.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#D7E2EA]/20 bg-[#0C0C0C] p-6 text-center text-xs text-[#D7E2EA]/55">
                No repositories selected yet. Choose repositories below to
                showcase them on your public portfolio.
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {selectedRepos.map((repo, idx) => (
                  <div
                    key={repo.githubRepoId}
                    draggable
                    onDragStart={() => setDraggedRepoId(repo.githubRepoId)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragOverRepoId(repo.githubRepoId);
                    }}
                    onDragLeave={() => {
                      if (dragOverRepoId === repo.githubRepoId) {
                        setDragOverRepoId(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropReorder(repo.githubRepoId);
                    }}
                    onDragEnd={() => {
                      setDraggedRepoId(null);
                      setDragOverRepoId(null);
                    }}
                    className={`rounded-2xl border bg-[#0C0C0C] p-4 flex flex-col gap-3 transition-colors ${
                      dragOverRepoId === repo.githubRepoId
                        ? 'border-[#D7E2EA]'
                        : 'border-[#D7E2EA]/20'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          title="Drag to reorder"
                          className="text-[#D7E2EA]/40 cursor-grab active:cursor-grabbing shrink-0"
                        >
                          <GripVertical className="w-4 h-4" />
                        </span>
                        <span className="text-xs font-bold tabular-nums text-[#D7E2EA]/45 w-5 shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm sm:text-base font-medium uppercase tracking-wide text-[#D7E2EA] truncate">
                              {repo.repositoryName}
                            </span>
                            {!repo.isVisible && (
                              <span className="text-[11px] uppercase tracking-wider px-2 py-0.5 rounded-full border border-[#D7E2EA]/25 text-[#D7E2EA]/60">
                                Hidden
                              </span>
                            )}
                            {!repo.isAvailable && (
                              <span className="text-[11px] uppercase tracking-wider px-2 py-0.5 rounded-full border border-red-400/35 text-red-300">
                                Unavailable on GitHub
                              </span>
                            )}
                          </div>
                          <span className="text-xs font-light text-[#D7E2EA]/50">
                            {repo.language || 'Repository'} · Updated{' '}
                            {new Date(repo.githubUpdatedAt).toLocaleDateString()}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            updateRepoField(repo.githubRepoId, {
                              isFeatured: !repo.isFeatured,
                            })
                          }
                          aria-label={`Toggle featured for ${repo.repositoryName}`}
                          className={`rounded-full border px-3 py-1.5 text-xs uppercase tracking-wider inline-flex items-center gap-1 cursor-pointer ${
                            repo.isFeatured
                              ? 'border-amber-300/60 bg-amber-400/15 text-amber-200'
                              : 'border-[#D7E2EA]/20 text-[#D7E2EA]/65 hover:bg-[#D7E2EA]/10'
                          }`}
                        >
                          <Star className="w-3.5 h-3.5" />
                          <span>{repo.isFeatured ? 'Featured' : 'Feature'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            updateRepoField(repo.githubRepoId, {
                              isVisible: !repo.isVisible,
                            })
                          }
                          aria-label={
                            repo.isVisible
                              ? `Hide ${repo.repositoryName}`
                              : `Show ${repo.repositoryName}`
                          }
                          className="rounded-full border border-[#D7E2EA]/20 px-3 py-1.5 text-xs uppercase tracking-wider text-[#D7E2EA]/80 inline-flex items-center gap-1 hover:bg-[#D7E2EA]/10 cursor-pointer"
                        >
                          {repo.isVisible ? (
                            <>
                              <Eye className="w-3.5 h-3.5" />
                              <span>Visible</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3.5 h-3.5" />
                              <span>Hidden</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => moveSelectedRepo(repo.githubRepoId, -1)}
                          disabled={idx === 0}
                          aria-label={`Move ${repo.repositoryName} up`}
                          className="w-8 h-8 rounded-full border border-[#D7E2EA]/20 inline-flex items-center justify-center text-[#D7E2EA]/75 hover:bg-[#D7E2EA]/10 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => moveSelectedRepo(repo.githubRepoId, 1)}
                          disabled={idx === selectedRepos.length - 1}
                          aria-label={`Move ${repo.repositoryName} down`}
                          className="w-8 h-8 rounded-full border border-[#D7E2EA]/20 inline-flex items-center justify-center text-[#D7E2EA]/75 hover:bg-[#D7E2EA]/10 disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleSelectRepo(repo.githubRepoId)}
                          aria-label={`Deselect ${repo.repositoryName}`}
                          className="w-8 h-8 rounded-full border border-red-400/25 inline-flex items-center justify-center text-red-300 hover:bg-red-500/10 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <label className="flex flex-col gap-1">
                      <span className="text-[11px] uppercase tracking-wider text-[#D7E2EA]/50">
                        Custom Display Description (Optional — defaults to GitHub
                        description)
                      </span>
                      <input
                        type="text"
                        maxLength={500}
                        value={repo.descriptionOverride ?? ''}
                        onChange={(e) =>
                          updateRepoField(repo.githubRepoId, {
                            descriptionOverride: e.target.value,
                          })
                        }
                        placeholder={
                          repo.description ||
                          'Optional custom showcase description for public card...'
                        }
                        className="rounded-xl bg-[#121212] border border-[#D7E2EA]/15 px-3.5 py-2 text-xs text-[#D7E2EA] placeholder:text-[#D7E2EA]/35"
                      />
                    </label>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Filter & Selection Toolbar */}
          <section className="flex flex-col gap-4">
            <div className="rounded-[24px] border border-[#D7E2EA]/20 bg-[#121212] p-4 sm:p-5 flex flex-col gap-4">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <label className="md:col-span-5 relative flex items-center">
                  <Search className="w-4 h-4 text-[#D7E2EA]/40 absolute left-3.5 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search repositories by name or description..."
                    aria-label="Search repositories"
                    className="w-full rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 pl-10 pr-4 py-2.5 text-sm text-[#D7E2EA] placeholder:text-[#D7E2EA]/35"
                  />
                </label>

                <label className="md:col-span-3 flex items-center">
                  <select
                    value={languageFilter}
                    onChange={(e) => setLanguageFilter(e.target.value)}
                    aria-label="Filter by programming language"
                    className="w-full rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-3.5 py-2.5 text-sm text-[#D7E2EA]"
                  >
                    <option value="ALL">All Languages</option>
                    {availableLanguages.sorted.map((lang) => (
                      <option key={lang} value={lang}>
                        {lang}
                      </option>
                    ))}
                    {availableLanguages.hasUnspecified && (
                      <option value="__UNSPECIFIED__">Unspecified</option>
                    )}
                  </select>
                </label>

                <div className="md:col-span-4 flex items-center gap-1.5">
                  {(['all', 'selected', 'unselected'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setSelectionFilter(tab)}
                      className={`flex-1 rounded-xl px-3 py-2.5 text-xs uppercase tracking-wider cursor-pointer transition-colors ${
                        selectionFilter === tab
                          ? 'bg-[#D7E2EA] text-[#0C0C0C] font-semibold'
                          : 'bg-[#0C0C0C] border border-[#D7E2EA]/20 text-[#D7E2EA]/75 hover:bg-[#D7E2EA]/10'
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#D7E2EA]/10">
                <span className="text-xs uppercase tracking-widest text-[#D7E2EA]/50">
                  Showing {filteredRepos.length} of {repos.length} repositories
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSelectAllFiltered}
                    disabled={filteredRepos.length === 0}
                    className="rounded-full border border-[#D7E2EA]/25 px-4 py-1.5 text-xs uppercase tracking-wider text-[#D7E2EA] hover:bg-[#D7E2EA]/10 cursor-pointer disabled:opacity-40"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={handleDeselectAllFiltered}
                    disabled={filteredRepos.length === 0}
                    className="rounded-full border border-[#D7E2EA]/25 px-4 py-1.5 text-xs uppercase tracking-wider text-[#D7E2EA]/75 hover:bg-[#D7E2EA]/10 cursor-pointer disabled:opacity-40"
                  >
                    Deselect All
                  </button>
                </div>
              </div>
            </div>

            {/* Repository List */}
            {repos.length === 0 ? (
              <div className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#121212] p-12 text-center">
                <p className="text-base font-medium uppercase tracking-wide mb-2">
                  No Public Repositories Found
                </p>
                <p className="text-sm font-light text-[#D7E2EA]/60">
                  No public repositories were returned for @
                  {status?.username || 'shivrajawat28'}.
                </p>
              </div>
            ) : filteredRepos.length === 0 ? (
              <div className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#121212] p-10 text-center">
                <p className="text-sm font-medium uppercase tracking-wide mb-1">
                  No Matching Repositories
                </p>
                <p className="text-xs font-light text-[#D7E2EA]/60">
                  Adjust your search query or language/selection filters.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredRepos.map((repo) => (
                  <div
                    key={repo.githubRepoId}
                    className={`rounded-[24px] border p-5 flex flex-col justify-between gap-4 transition-colors ${
                      repo.isSelected
                        ? 'border-[#D7E2EA]/60 bg-[#16191D]'
                        : 'border-[#D7E2EA]/20 bg-[#121212]'
                    }`}
                  >
                    <div className="flex flex-col gap-3">
                      <div className="flex items-start justify-between gap-3">
                        <label className="inline-flex items-start gap-3 cursor-pointer min-w-0">
                          <input
                            type="checkbox"
                            checked={repo.isSelected}
                            onChange={() => toggleSelectRepo(repo.githubRepoId)}
                            aria-label={`Select ${repo.repositoryName}`}
                            className="mt-1 w-4 h-4 accent-[#D7E2EA] cursor-pointer shrink-0"
                          />
                          <div className="min-w-0">
                            <h4 className="text-base font-medium uppercase tracking-wide text-[#D7E2EA] break-words">
                              {repo.repositoryName}
                            </h4>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-wider text-[#D7E2EA]/55 mt-0.5">
                              <span className="inline-flex items-center gap-1">
                                <GitBranch className="w-3 h-3" />
                                {repo.language || 'Unspecified'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{repo.visibility}</span>
                              {repo.isArchived && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1 text-amber-300">
                                    <Archive className="w-3 h-3" />
                                    Archived
                                  </span>
                                </>
                              )}
                              {!repo.isAvailable && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-red-300">Unavailable</span>
                                </>
                              )}
                            </div>
                          </div>
                        </label>

                        <button
                          type="button"
                          onClick={() => toggleSelectRepo(repo.githubRepoId)}
                          className={`rounded-full px-3 py-1 text-[11px] uppercase tracking-wider shrink-0 inline-flex items-center gap-1 cursor-pointer ${
                            repo.isSelected
                              ? 'bg-[#D7E2EA] text-[#0C0C0C] font-semibold'
                              : 'border border-[#D7E2EA]/25 text-[#D7E2EA]/75 hover:bg-[#D7E2EA]/10'
                          }`}
                        >
                          {repo.isSelected ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>Selected</span>
                            </>
                          ) : (
                            <span>Select</span>
                          )}
                        </button>
                      </div>

                      <p className="text-xs sm:text-sm font-light text-[#D7E2EA]/70 leading-relaxed">
                        {repo.description ||
                          'No GitHub description provided for this repository.'}
                      </p>
                      {repo.descriptionOverride?.trim() && (
                        <p className="text-xs font-light text-emerald-200/80 border-l-2 border-emerald-400/50 pl-2.5">
                          Custom display: {repo.descriptionOverride}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#D7E2EA]/10 text-xs text-[#D7E2EA]/55 font-light">
                      <div className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Star className="w-3.5 h-3.5" />
                          {repo.starsCount}
                        </span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <GitFork className="w-3.5 h-3.5" />
                          {repo.forksCount}
                        </span>
                        <span>
                          Updated{' '}
                          {new Date(repo.githubUpdatedAt).toLocaleDateString()}
                        </span>
                      </div>

                      <a
                        href={repo.repositoryUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 uppercase tracking-wider text-[#D7E2EA]/80 hover:text-[#D7E2EA]"
                      >
                        <span>GitHub</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

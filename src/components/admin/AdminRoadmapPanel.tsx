import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  AdminApiError,
  adminRequest,
  type AdminRoadmapChapterRecord,
} from './adminApi';

const ROADMAP_STATUSES = [
  'Completed / Explored',
  'Currently Learning',
  'Upcoming',
] as const;

interface AdminRoadmapPanelProps {
  csrfToken: string;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onSessionExpired: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onPortfolioChanged: () => void;
}

interface ChapterFormState {
  id?: string;
  chapterNumber: string;
  title: string;
  shortDescription: string;
  detailedDescription: string;
  status: string;
  timeframe: string;
  isPublished: boolean;
  milestones: Array<{ title: string; status: string }>;
}

export function AdminRoadmapPanel({
  csrfToken,
  onNotify,
  onSessionExpired,
  onDirtyChange,
  onPortfolioChanged,
}: AdminRoadmapPanelProps) {
  const [chapters, setChapters] = useState<AdminRoadmapChapterRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<ChapterFormState | null>(null);
  const [newMilestoneTitle, setNewMilestoneTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadRoadmap = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await adminRequest<{
        chapters: AdminRoadmapChapterRecord[];
      }>('/api/admin/roadmap');
      setChapters(data.chapters);
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Failed to load roadmap.';
      setLoadError(message);
      onNotify('error', message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRoadmap();
  }, []);

  useEffect(() => {
    onDirtyChange(editing !== null);
  }, [editing, onDirtyChange]);

  const startCreate = () => {
    setEditing({
      chapterNumber: String(chapters.length + 1).padStart(2, '0'),
      title: '',
      shortDescription: '',
      detailedDescription: '',
      status: 'Upcoming',
      timeframe: '',
      isPublished: true,
      milestones: [],
    });
    setNewMilestoneTitle('');
  };

  const startEdit = (ch: AdminRoadmapChapterRecord) => {
    setEditing({
      id: ch.id,
      chapterNumber: ch.chapterNumber,
      title: ch.title,
      shortDescription: ch.shortDescription,
      detailedDescription: ch.detailedDescription,
      status: ch.status,
      timeframe: ch.timeframe || '',
      isPublished: ch.isPublished,
      milestones: ch.milestones.map((m) => ({
        title: m.title,
        status: m.status,
      })),
    });
    setNewMilestoneTitle('');
  };

  const handleReorder = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= chapters.length) return;
    const reordered = [...chapters];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);

    try {
      await adminRequest('/api/admin/roadmap/chapters/reorder', {
        method: 'PUT',
        csrfToken,
        body: { orderedIds: reordered.map((c) => c.id) },
      });
      await loadRoadmap();
      onPortfolioChanged();
      onNotify('success', 'Roadmap order updated.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to reorder chapters.'
      );
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);

    try {
      if (editing.id) {
        await adminRequest(`/api/admin/roadmap/chapters/${editing.id}`, {
          method: 'PUT',
          csrfToken,
          body: editing,
        });
        onNotify('success', 'Roadmap chapter updated.');
      } else {
        await adminRequest('/api/admin/roadmap/chapters', {
          method: 'POST',
          csrfToken,
          body: editing,
        });
        onNotify('success', 'Roadmap chapter created.');
      }
      setEditing(null);
      onDirtyChange(false);
      await loadRoadmap();
      onPortfolioChanged();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to save chapter.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await adminRequest(`/api/admin/roadmap/chapters/${id}`, {
        method: 'DELETE',
        csrfToken,
      });
      setConfirmDeleteId(null);
      await loadRoadmap();
      onPortfolioChanged();
      onNotify('success', 'Roadmap chapter deleted.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to delete chapter.'
      );
    }
  };

  if (editing) {
    return (
      <form onSubmit={handleSave} className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold uppercase tracking-wide text-[#D7E2EA]">
              {editing.id ? 'Edit Roadmap Chapter' : 'New Roadmap Chapter'}
            </h2>
            <p className="text-sm font-light text-[#D7E2EA]/60">
              Updates sync automatically to THE ROAD AHEAD section.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-full border border-[#D7E2EA]/30 px-5 py-2.5 text-xs uppercase tracking-widest text-[#D7E2EA]/80 hover:bg-[#D7E2EA]/10 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-[#D7E2EA] text-[#0C0C0C] px-6 py-2.5 text-xs font-semibold uppercase tracking-widest inline-flex items-center gap-2 hover:opacity-90 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Chapter'}</span>
            </button>
          </div>
        </div>

        <div className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#121212] p-6 flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                Chapter #
              </span>
              <input
                type="text"
                required
                value={editing.chapterNumber}
                onChange={(e) =>
                  setEditing({ ...editing, chapterNumber: e.target.value })
                }
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
            <label className="sm:col-span-2 flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                Chapter Title *
              </span>
              <input
                type="text"
                required
                value={editing.title}
                onChange={(e) =>
                  setEditing({ ...editing, title: e.target.value })
                }
                placeholder="e.g. INTELLIGENT SYSTEMS"
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                Status
              </span>
              <select
                value={editing.status}
                onChange={(e) =>
                  setEditing({ ...editing, status: e.target.value })
                }
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              >
                {ROADMAP_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                Timeframe (Optional)
              </span>
              <input
                type="text"
                value={editing.timeframe}
                onChange={(e) =>
                  setEditing({ ...editing, timeframe: e.target.value })
                }
                placeholder="e.g. Active Focus"
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2.5 cursor-pointer text-sm">
                <input
                  type="checkbox"
                  checked={editing.isPublished}
                  onChange={(e) =>
                    setEditing({ ...editing, isPublished: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#D7E2EA]"
                />
                <span>Visible on Public Website</span>
              </label>
            </div>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
              Short Description *
            </span>
            <textarea
              required
              rows={2}
              value={editing.shortDescription}
              onChange={(e) =>
                setEditing({ ...editing, shortDescription: e.target.value })
              }
              className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA] resize-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
              Detailed Description
            </span>
            <textarea
              rows={3}
              value={editing.detailedDescription}
              onChange={(e) =>
                setEditing({ ...editing, detailedDescription: e.target.value })
              }
              className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA] resize-none"
            />
          </label>

          <div className="pt-4 border-t border-[#D7E2EA]/10 flex flex-col gap-3">
            <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
              Technologies &amp; Topics ({editing.milestones.length})
            </span>

            <div className="flex gap-2">
              <input
                type="text"
                value={newMilestoneTitle}
                onChange={(e) => setNewMilestoneTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (!newMilestoneTitle.trim()) return;
                    setEditing({
                      ...editing,
                      milestones: [
                        ...editing.milestones,
                        {
                          title: newMilestoneTitle.trim(),
                          status: editing.status,
                        },
                      ],
                    });
                    setNewMilestoneTitle('');
                  }
                }}
                placeholder="Add topic or milestone (e.g. LangGraph)..."
                className="flex-1 rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newMilestoneTitle.trim()) return;
                  setEditing({
                    ...editing,
                    milestones: [
                      ...editing.milestones,
                      {
                        title: newMilestoneTitle.trim(),
                        status: editing.status,
                      },
                    ],
                  });
                  setNewMilestoneTitle('');
                }}
                className="rounded-full border border-[#D7E2EA]/35 px-5 py-2 text-xs uppercase tracking-wider hover:bg-[#D7E2EA]/10 cursor-pointer"
              >
                Add Topic
              </button>
            </div>

            <div className="flex flex-col gap-2.5">
              {editing.milestones.map((m, mIdx) => (
                <div
                  key={`milestone-${mIdx}`}
                  className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-2xl border border-[#D7E2EA]/20 bg-[#0C0C0C] p-2.5"
                >
                  <input
                    type="text"
                    value={m.title}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        milestones: editing.milestones.map((item, idx) =>
                          idx === mIdx ? { ...item, title: e.target.value } : item
                        ),
                      })
                    }
                    className="flex-1 bg-transparent px-2 py-1 text-xs sm:text-sm text-[#D7E2EA] focus:outline-none"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label={`Status for ${m.title}`}
                      value={m.status}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          milestones: editing.milestones.map((item, idx) =>
                            idx === mIdx
                              ? { ...item, status: e.target.value }
                              : item
                          ),
                        })
                      }
                      className="rounded-full bg-[#121212] border border-[#D7E2EA]/20 px-3 py-1 text-[11px] uppercase tracking-wider text-[#D7E2EA]"
                    >
                      {ROADMAP_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      aria-label={`Remove ${m.title}`}
                      onClick={() =>
                        setEditing({
                          ...editing,
                          milestones: editing.milestones.filter(
                            (_, idx) => idx !== mIdx
                          ),
                        })
                      }
                      className="text-[#D7E2EA]/60 hover:text-red-300 p-1 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold uppercase tracking-wide text-[#D7E2EA]">
            Roadmap Management
          </h2>
          <p className="text-sm font-light text-[#D7E2EA]/60">
            Add, edit, delete, or reorder chapters in THE ROAD AHEAD.
          </p>
        </div>

        <button
          type="button"
          onClick={startCreate}
          className="rounded-full bg-[#D7E2EA] text-[#0C0C0C] px-6 py-2.5 text-xs font-semibold uppercase tracking-widest inline-flex items-center gap-2 hover:opacity-90 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Chapter</span>
        </button>
      </div>

      {loading ? (
        <div className="flex flex-col gap-4">
          {[0, 1, 2].map((i) => (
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
            Could Not Load Roadmap Chapters
          </p>
          <p className="text-sm font-light text-red-200/80 mb-5">{loadError}</p>
          <button
            type="button"
            onClick={loadRoadmap}
            className="rounded-full border border-red-300/40 px-6 py-2 text-xs uppercase tracking-widest text-red-100 hover:bg-red-500/15 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : chapters.length === 0 ? (
        <div className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#121212] p-12 text-center">
          <p className="text-base font-medium uppercase tracking-wide mb-2">
            No Roadmap Chapters
          </p>
          <button
            type="button"
            onClick={startCreate}
            className="rounded-full border border-[#D7E2EA] px-6 py-2 text-xs uppercase tracking-widest cursor-pointer"
          >
            Add First Chapter
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {chapters.map((ch, idx) => (
            <div
              key={ch.id}
              className="rounded-[24px] border border-[#D7E2EA]/20 bg-[#121212] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-4 min-w-0">
                <span className="text-3xl font-black tabular-nums text-[#D7E2EA]/80">
                  {ch.chapterNumber}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-wider text-[#D7E2EA]/55">
                    <span>{ch.status}</span>
                    {ch.timeframe && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{ch.timeframe}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>{ch.milestones.length} Topics</span>
                  </div>
                  <h3 className="text-lg font-medium uppercase tracking-wide text-[#D7E2EA]">
                    {ch.title}
                  </h3>
                  <p className="text-xs font-light text-[#D7E2EA]/60 line-clamp-1 mb-2">
                    {ch.shortDescription}
                  </p>
                  {ch.milestones.length > 0 && (
                    <p className="text-[11px] font-light text-[#D7E2EA]/45">
                      {ch.milestones.map((m) => m.title).join(' · ')}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => handleReorder(idx, -1)}
                  aria-label="Move chapter up"
                  className="rounded-full border border-[#D7E2EA]/25 p-2 hover:bg-[#D7E2EA]/10 cursor-pointer disabled:opacity-30"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={idx === chapters.length - 1}
                  onClick={() => handleReorder(idx, 1)}
                  aria-label="Move chapter down"
                  className="rounded-full border border-[#D7E2EA]/25 p-2 hover:bg-[#D7E2EA]/10 cursor-pointer disabled:opacity-30"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => startEdit(ch)}
                  className="rounded-full border border-[#D7E2EA]/25 px-3.5 py-2 text-xs uppercase tracking-wider inline-flex items-center gap-1.5 hover:bg-[#D7E2EA]/10 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                {confirmDeleteId === ch.id ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleDelete(ch.id)}
                      className="rounded-full bg-red-600 text-white px-3.5 py-2 text-xs uppercase tracking-wider cursor-pointer"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="rounded-full border border-[#D7E2EA]/25 px-3 py-2 text-xs uppercase tracking-wider cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(ch.id)}
                    aria-label={`Delete ${ch.title}`}
                    className="rounded-full border border-red-400/30 text-red-300 px-3 py-2 text-xs uppercase tracking-wider inline-flex items-center gap-1 hover:bg-red-500/10 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

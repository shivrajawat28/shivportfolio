import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Eye,
  EyeOff,
  Pencil,
  Plus,
  Save,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  AdminApiError,
  adminRequest,
  uploadAdminImage,
  type AdminProjectRecord,
} from './adminApi';
import { ResilientImage } from '../ResilientImage';

const PROJECT_CATEGORY_OPTIONS = [
  'Generative AI',
  'Agentic AI',
  'Machine Learning',
  'Full-Stack Development',
  'Experimental / Other',
] as const;

interface AdminProjectsPanelProps {
  csrfToken: string;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onSessionExpired: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onPortfolioChanged: () => void;
}

interface ProjectFormState {
  id?: string;
  title: string;
  fullName: string;
  shortDescription: string;
  fullDescription: string;
  category: string;
  technologiesText: string;
  coverImageUrl: string;
  githubUrl: string;
  liveUrl: string;
  statusLabel: string;
  featured: boolean;
  isPublished: boolean;
  projectDate: string;
  screenshots: Array<{ imageUrl: string; caption: string }>;
}

const EMPTY_FORM: ProjectFormState = {
  title: '',
  fullName: '',
  shortDescription: '',
  fullDescription: '',
  category: 'Generative AI',
  technologiesText: 'Python, FastAPI',
  coverImageUrl: '',
  githubUrl: '',
  liveUrl: '',
  statusLabel: 'AI Project',
  featured: false,
  isPublished: true,
  projectDate: new Date().getFullYear().toString(),
  screenshots: [],
};

export function AdminProjectsPanel({
  csrfToken,
  onNotify,
  onSessionExpired,
  onDirtyChange,
  onPortfolioChanged,
}: AdminProjectsPanelProps) {
  const [projects, setProjects] = useState<AdminProjectRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editingForm, setEditingForm] = useState<ProjectFormState | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingShots, setUploadingShots] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadProjects = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await adminRequest<{ projects: AdminProjectRecord[] }>(
        '/api/admin/projects'
      );
      setProjects(data.projects);
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Failed to load projects.';
      setLoadError(message);
      onNotify('error', message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProjects();
  }, []);

  useEffect(() => {
    onDirtyChange(editingForm !== null);
  }, [editingForm, onDirtyChange]);

  const startCreate = () => {
    setEditingForm({ ...EMPTY_FORM });
  };

  const startEdit = (proj: AdminProjectRecord) => {
    setEditingForm({
      id: proj.id,
      title: proj.title,
      fullName: proj.fullName || '',
      shortDescription: proj.shortDescription,
      fullDescription: proj.fullDescription,
      category: proj.category,
      technologiesText: proj.technologies.join(', '),
      coverImageUrl: proj.coverImageUrl,
      githubUrl: proj.githubUrl || '',
      liveUrl: proj.liveUrl || '',
      statusLabel: proj.statusLabel,
      featured: proj.featured,
      isPublished: proj.isPublished,
      projectDate: proj.projectDate || '',
      screenshots: proj.screenshots.map((s) => ({
        imageUrl: s.imageUrl,
        caption: s.caption,
      })),
    });
  };

  const handleCoverUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingForm) return;
    setUploadingCover(true);
    try {
      const { url } = await uploadAdminImage(file, csrfToken);
      setEditingForm((prev) => (prev ? { ...prev, coverImageUrl: url } : prev));
      onNotify('success', 'Cover image uploaded.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Cover upload failed.'
      );
    } finally {
      setUploadingCover(false);
      e.target.value = '';
    }
  };

  const handleScreenshotsUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0 || !editingForm) return;
    setUploadingShots(true);
    try {
      const uploaded: Array<{ imageUrl: string; caption: string }> = [];
      for (const f of files) {
        const { url } = await uploadAdminImage(f, csrfToken);
        uploaded.push({
          imageUrl: url,
          caption: f.name.replace(/\.[^.]+$/, ''),
        });
      }
      setEditingForm((prev) =>
        prev
          ? { ...prev, screenshots: [...prev.screenshots, ...uploaded] }
          : prev
      );
      onNotify('success', `Uploaded ${uploaded.length} screenshot(s).`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Screenshot upload failed.'
      );
    } finally {
      setUploadingShots(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingForm) return;
    setSaving(true);

    const payload = {
      title: editingForm.title.trim(),
      fullName: editingForm.fullName.trim() || null,
      shortDescription: editingForm.shortDescription.trim(),
      fullDescription:
        editingForm.fullDescription.trim() ||
        editingForm.shortDescription.trim(),
      category: editingForm.category,
      categoryLabel: editingForm.category.toUpperCase(),
      technologies: editingForm.technologiesText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      coverImageUrl: editingForm.coverImageUrl.trim(),
      githubUrl: editingForm.githubUrl.trim() || null,
      liveUrl: editingForm.liveUrl.trim() || null,
      statusLabel: editingForm.statusLabel.trim() || 'Project',
      featured: editingForm.featured,
      isPublished: editingForm.isPublished,
      projectDate: editingForm.projectDate.trim() || null,
      screenshots: editingForm.screenshots,
    };

    try {
      if (editingForm.id) {
        await adminRequest(`/api/admin/projects/${editingForm.id}`, {
          method: 'PUT',
          csrfToken,
          body: payload,
        });
        onNotify('success', 'Project updated.');
      } else {
        await adminRequest('/api/admin/projects', {
          method: 'POST',
          csrfToken,
          body: payload,
        });
        onNotify('success', 'Project created.');
      }
      setEditingForm(null);
      onDirtyChange(false);
      await loadProjects();
      onPortfolioChanged();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to save project.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePublish = async (proj: AdminProjectRecord) => {
    try {
      await adminRequest(`/api/admin/projects/${proj.id}/publish`, {
        method: 'PATCH',
        csrfToken,
        body: { isPublished: !proj.isPublished },
      });
      await loadProjects();
      onPortfolioChanged();
      onNotify(
        'success',
        !proj.isPublished ? 'Project published.' : 'Project moved to drafts.'
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to update status.'
      );
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await adminRequest(`/api/admin/projects/${id}`, {
        method: 'DELETE',
        csrfToken,
      });
      setConfirmDeleteId(null);
      await loadProjects();
      onPortfolioChanged();
      onNotify('success', 'Project deleted.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to delete project.'
      );
    }
  };

  if (editingForm) {
    return (
      <form onSubmit={handleSave} className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold uppercase tracking-wide text-[#D7E2EA]">
              {editingForm.id ? 'Edit Project' : 'Create Project'}
            </h2>
            <p className="text-sm font-light text-[#D7E2EA]/60">
              Published projects sync automatically to the public portfolio.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setEditingForm(null)}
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
              <span>{saving ? 'Saving...' : 'Save Project'}</span>
            </button>
          </div>
        </div>

        <div className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#121212] p-6 flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                Project Title *
              </span>
              <input
                type="text"
                required
                value={editingForm.title}
                onChange={(e) =>
                  setEditingForm({ ...editingForm, title: e.target.value })
                }
                placeholder="e.g. SAATHI"
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                Category *
              </span>
              <select
                value={editingForm.category}
                onChange={(e) =>
                  setEditingForm({ ...editingForm, category: e.target.value })
                }
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              >
                {PROJECT_CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
              Full Extended Name (Optional)
            </span>
            <input
              type="text"
              value={editingForm.fullName}
              onChange={(e) =>
                setEditingForm({ ...editingForm, fullName: e.target.value })
              }
              className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
              Short Description *
            </span>
            <textarea
              required
              rows={2}
              value={editingForm.shortDescription}
              onChange={(e) =>
                setEditingForm({
                  ...editingForm,
                  shortDescription: e.target.value,
                })
              }
              className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA] resize-none"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
              Full Description
            </span>
            <textarea
              rows={4}
              value={editingForm.fullDescription}
              onChange={(e) =>
                setEditingForm({
                  ...editingForm,
                  fullDescription: e.target.value,
                })
              }
              className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA] resize-none"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                Technologies (Comma-Separated)
              </span>
              <input
                type="text"
                value={editingForm.technologiesText}
                onChange={(e) =>
                  setEditingForm({
                    ...editingForm,
                    technologiesText: e.target.value,
                  })
                }
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                Project Status Label
              </span>
              <input
                type="text"
                value={editingForm.statusLabel}
                onChange={(e) =>
                  setEditingForm({ ...editingForm, statusLabel: e.target.value })
                }
                placeholder="e.g. Featured AI Project"
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                Creation Date / Year
              </span>
              <input
                type="text"
                value={editingForm.projectDate}
                onChange={(e) =>
                  setEditingForm({ ...editingForm, projectDate: e.target.value })
                }
                placeholder="2026"
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                GitHub Repository URL (Optional)
              </span>
              <input
                type="url"
                value={editingForm.githubUrl}
                onChange={(e) =>
                  setEditingForm({ ...editingForm, githubUrl: e.target.value })
                }
                placeholder="https://github.com/shivrajawat28/..."
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                Live Demo URL (Optional)
              </span>
              <input
                type="url"
                value={editingForm.liveUrl}
                onChange={(e) =>
                  setEditingForm({ ...editingForm, liveUrl: e.target.value })
                }
                placeholder="https://..."
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-2">
            <label className="inline-flex items-center gap-2.5 cursor-pointer text-sm">
              <input
                type="checkbox"
                checked={editingForm.isPublished}
                onChange={(e) =>
                  setEditingForm({
                    ...editingForm,
                    isPublished: e.target.checked,
                  })
                }
                className="w-4 h-4 accent-[#D7E2EA]"
              />
              <span>Published on Public Website</span>
            </label>

            <label className="inline-flex items-center gap-2.5 cursor-pointer text-sm">
              <input
                type="checkbox"
                checked={editingForm.featured}
                onChange={(e) =>
                  setEditingForm({
                    ...editingForm,
                    featured: e.target.checked,
                  })
                }
                className="w-4 h-4 accent-[#D7E2EA]"
              />
              <span>Featured Project</span>
            </label>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-[#D7E2EA]/10">
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                  Cover Image Preview
                </span>
                <div className="flex items-center gap-2">
                  {editingForm.coverImageUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditingForm((prev) =>
                          prev ? { ...prev, coverImageUrl: '' } : prev
                        )
                      }
                      className="rounded-full border border-[#D7E2EA]/25 px-3 py-1.5 text-[11px] uppercase tracking-wider text-[#D7E2EA]/70 hover:bg-[#D7E2EA]/10 cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                  <label className="rounded-full border border-[#D7E2EA]/30 px-4 py-1.5 text-xs uppercase tracking-wider cursor-pointer hover:bg-[#D7E2EA]/10 inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingCover ? 'Uploading...' : 'Upload Cover'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={handleCoverUpload}
                      disabled={uploadingCover}
                    />
                  </label>
                </div>
              </div>
              <div className="rounded-2xl overflow-hidden bg-[#0C0C0C] border border-[#D7E2EA]/15 aspect-[16/9]">
                <ResilientImage
                  src={editingForm.coverImageUrl}
                  alt={editingForm.coverImageUrl ? 'Cover preview' : 'No cover image uploaded'}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                  Additional Screenshots ({editingForm.screenshots.length})
                </span>
                <label className="rounded-full border border-[#D7E2EA]/30 px-4 py-1.5 text-xs uppercase tracking-wider cursor-pointer hover:bg-[#D7E2EA]/10 inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {uploadingShots ? 'Uploading...' : 'Add Screenshots'}
                  </span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handleScreenshotsUpload}
                    disabled={uploadingShots}
                  />
                </label>
              </div>

              {editingForm.screenshots.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#D7E2EA]/20 p-6 text-center text-xs text-[#D7E2EA]/50">
                  No extra screenshots uploaded yet. Upload JPG, PNG, or WebP
                  images (max 5 MB each).
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {editingForm.screenshots.map((shot, idx) => (
                    <div
                      key={`${shot.imageUrl}-${idx}`}
                      className="rounded-xl border border-[#D7E2EA]/15 bg-[#0C0C0C] p-2 flex flex-col gap-2"
                    >
                      <div className="relative aspect-[16/9] rounded-lg overflow-hidden">
                        <ResilientImage
                          src={shot.imageUrl}
                          alt={shot.caption}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          aria-label="Remove screenshot"
                          onClick={() =>
                            setEditingForm({
                              ...editingForm,
                              screenshots: editingForm.screenshots.filter(
                                (_, sIdx) => sIdx !== idx
                              ),
                            })
                          }
                          className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/75 flex items-center justify-center text-[#D7E2EA] hover:bg-red-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={shot.caption}
                        onChange={(e) =>
                          setEditingForm({
                            ...editingForm,
                            screenshots: editingForm.screenshots.map((s, sIdx) =>
                              sIdx === idx
                                ? { ...s, caption: e.target.value }
                                : s
                            ),
                          })
                        }
                        placeholder="Caption"
                        className="text-xs bg-transparent border-b border-[#D7E2EA]/15 pb-1 text-[#D7E2EA] focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              )}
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
            Projects Management
          </h2>
          <p className="text-sm font-light text-[#D7E2EA]/60">
            Create, edit, publish, or remove portfolio projects.
          </p>
        </div>

        <button
          type="button"
          onClick={startCreate}
          className="rounded-full bg-[#D7E2EA] text-[#0C0C0C] px-6 py-2.5 text-xs font-semibold uppercase tracking-widest inline-flex items-center gap-2 hover:opacity-90 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Project</span>
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4">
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
            Could Not Load Projects
          </p>
          <p className="text-sm font-light text-red-200/80 mb-5">{loadError}</p>
          <button
            type="button"
            onClick={loadProjects}
            className="rounded-full border border-red-300/40 px-6 py-2 text-xs uppercase tracking-widest text-red-100 hover:bg-red-500/15 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#121212] p-12 text-center">
          <p className="text-base font-medium uppercase tracking-wide mb-2">
            No Projects Yet
          </p>
          <p className="text-sm font-light text-[#D7E2EA]/60 mb-4">
            Create your first AI or software project to showcase it publicly.
          </p>
          <button
            type="button"
            onClick={startCreate}
            className="rounded-full border border-[#D7E2EA] px-6 py-2 text-xs uppercase tracking-widest cursor-pointer"
          >
            Create Project
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {projects.map((proj) => (
            <div
              key={proj.id}
              className="rounded-[24px] border border-[#D7E2EA]/20 bg-[#121212] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-24 h-16 rounded-xl overflow-hidden bg-[#0C0C0C] shrink-0">
                  <ResilientImage
                    src={proj.coverImageUrl}
                    alt={proj.title}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-wider text-[#D7E2EA]/55">
                    <span>{proj.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{proj.isPublished ? 'Published' : 'Draft'}</span>
                    {proj.featured && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-amber-300">
                          <Star className="w-3 h-3" />
                          Featured
                        </span>
                      </>
                    )}
                  </div>
                  <h3 className="text-base sm:text-lg font-medium uppercase tracking-wide text-[#D7E2EA] truncate">
                    {proj.title}
                  </h3>
                  <p className="text-xs font-light text-[#D7E2EA]/60 truncate max-w-xl">
                    {proj.shortDescription}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleTogglePublish(proj)}
                  className="rounded-full border border-[#D7E2EA]/25 px-3.5 py-2 text-xs uppercase tracking-wider inline-flex items-center gap-1.5 hover:bg-[#D7E2EA]/10 cursor-pointer"
                >
                  {proj.isPublished ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Unpublish</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Publish</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => startEdit(proj)}
                  className="rounded-full border border-[#D7E2EA]/25 px-3.5 py-2 text-xs uppercase tracking-wider inline-flex items-center gap-1.5 hover:bg-[#D7E2EA]/10 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                {confirmDeleteId === proj.id ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleDelete(proj.id)}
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
                    onClick={() => setConfirmDeleteId(proj.id)}
                    aria-label={`Delete ${proj.title}`}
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

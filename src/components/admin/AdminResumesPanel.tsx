import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  FileText,
  Pencil,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  AdminApiError,
  adminRequest,
  uploadAdminResumePdf,
  type AdminResumeRoleRecord,
} from './adminApi';

interface AdminResumesPanelProps {
  csrfToken: string;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onSessionExpired: () => void;
}

export function AdminResumesPanel({
  csrfToken,
  onNotify,
  onSessionExpired,
}: AdminResumesPanelProps) {
  const [roles, setRoles] = useState<AdminResumeRoleRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleDesc, setNewRoleDesc] = useState('');
  const [creating, setCreating] = useState(false);

  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [editRoleName, setEditRoleName] = useState('');
  const [editRoleDesc, setEditRoleDesc] = useState('');

  const [uploadingRoleId, setUploadingRoleId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadRoles = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await adminRequest<{ roles: AdminResumeRoleRecord[] }>(
        '/api/admin/resumes'
      );
      setRoles(data.roles);
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Failed to load resume roles.';
      setLoadError(message);
      onNotify('error', message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRoles();
  }, []);

  const handleCreateRole = async (e: FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) return;
    setCreating(true);
    try {
      await adminRequest('/api/admin/resumes/roles', {
        method: 'POST',
        csrfToken,
        body: {
          roleName: newRoleName.trim(),
          shortDescription: newRoleDesc.trim() || null,
          isPublished: true,
        },
      });
      setNewRoleName('');
      setNewRoleDesc('');
      await loadRoles();
      onNotify(
        'success',
        'Role created. Upload a PDF resume to make it selectable publicly.'
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to create role.'
      );
    } finally {
      setCreating(false);
    }
  };

  const handleSaveEdit = async (roleId: string) => {
    if (!editRoleName.trim()) return;
    try {
      await adminRequest(`/api/admin/resumes/roles/${roleId}`, {
        method: 'PUT',
        csrfToken,
        body: {
          roleName: editRoleName.trim(),
          shortDescription: editRoleDesc.trim() || null,
        },
      });
      setEditingRoleId(null);
      await loadRoles();
      onNotify('success', 'Role updated.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to update role.'
      );
    }
  };

  const handleTogglePublish = async (role: AdminResumeRoleRecord) => {
    try {
      await adminRequest(`/api/admin/resumes/roles/${role.id}`, {
        method: 'PUT',
        csrfToken,
        body: { isPublished: !role.isPublished },
      });
      await loadRoles();
      onNotify(
        'success',
        !role.isPublished
          ? 'Role published.'
          : 'Role unpublished (hidden from public).'
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to update visibility.'
      );
    }
  };

  const handleReorder = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= roles.length) return;
    const next = [...roles];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);

    try {
      await adminRequest('/api/admin/resumes/roles/reorder', {
        method: 'PUT',
        csrfToken,
        body: { orderedIds: next.map((r) => r.id) },
      });
      await loadRoles();
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to reorder roles.'
      );
    }
  };

  const handlePdfUpload = async (
    roleId: string,
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingRoleId(roleId);
    try {
      await uploadAdminResumePdf(roleId, file, csrfToken);
      await loadRoles();
      onNotify('success', `Uploaded ${file.name}.`);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'PDF upload failed.'
      );
    } finally {
      setUploadingRoleId(null);
      e.target.value = '';
    }
  };

  const handleDeleteRole = async (id: string) => {
    try {
      await adminRequest(`/api/admin/resumes/roles/${id}`, {
        method: 'DELETE',
        csrfToken,
      });
      setConfirmDeleteId(null);
      await loadRoles();
      onNotify('success', 'Role and stored resume removed.');
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to delete role.'
      );
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-2xl font-bold uppercase tracking-wide text-[#D7E2EA]">
          Role-Based Resume Management
        </h2>
        <p className="text-sm font-light text-[#D7E2EA]/60">
          Assign separate PDF resumes per target role. Only published roles with
          an uploaded PDF appear in the public &quot;CHOOSE YOUR INTEREST&quot;
          modal.
        </p>
      </div>

      <form
        onSubmit={handleCreateRole}
        className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#121212] p-5 sm:p-6 flex flex-col sm:flex-row gap-4 items-end"
      >
        <label className="flex-1 w-full flex flex-col gap-1.5">
          <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
            New Role Name *
          </span>
          <input
            type="text"
            required
            value={newRoleName}
            onChange={(e) => setNewRoleName(e.target.value)}
            placeholder="e.g. Applied AI Engineer"
            className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
          />
        </label>
        <label className="flex-1 w-full flex flex-col gap-1.5">
          <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
            Short Description (Optional)
          </span>
          <input
            type="text"
            value={newRoleDesc}
            onChange={(e) => setNewRoleDesc(e.target.value)}
            placeholder="Focus: LLMs, RAG, Agentic Systems"
            className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
          />
        </label>
        <button
          type="submit"
          disabled={creating}
          className="rounded-full bg-[#D7E2EA] text-[#0C0C0C] px-6 py-2.5 text-xs font-semibold uppercase tracking-widest inline-flex items-center gap-2 hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{creating ? 'Adding...' : 'Add Role'}</span>
        </button>
      </form>

      {loading ? (
        <div className="flex flex-col gap-4">
          {[0, 1].map((i) => (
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
            Could Not Load Resume Roles
          </p>
          <p className="text-sm font-light text-red-200/80 mb-5">{loadError}</p>
          <button
            type="button"
            onClick={loadRoles}
            className="rounded-full border border-red-300/40 px-6 py-2 text-xs uppercase tracking-widest text-red-100 hover:bg-red-500/15 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : roles.length === 0 ? (
        <div className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#121212] p-12 text-center">
          <FileText className="w-8 h-8 text-[#D7E2EA]/40 mx-auto mb-3" />
          <p className="text-base font-medium uppercase tracking-wide mb-1">
            No Resume Roles Created Yet
          </p>
          <p className="text-sm font-light text-[#D7E2EA]/60">
            Add a role above and upload its PDF resume.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {roles.map((role, idx) => (
            <div
              key={role.id}
              className="rounded-[24px] border border-[#D7E2EA]/20 bg-[#121212] p-5 flex flex-col gap-4"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                {editingRoleId === role.id ? (
                  <div className="flex-1 flex flex-col sm:flex-row gap-3">
                    <input
                      type="text"
                      value={editRoleName}
                      onChange={(e) => setEditRoleName(e.target.value)}
                      className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/25 px-3 py-2 text-sm text-[#D7E2EA]"
                    />
                    <input
                      type="text"
                      value={editRoleDesc}
                      onChange={(e) => setEditRoleDesc(e.target.value)}
                      placeholder="Short description"
                      className="flex-1 rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/25 px-3 py-2 text-sm text-[#D7E2EA]"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveEdit(role.id)}
                      className="rounded-full bg-[#D7E2EA] text-[#0C0C0C] px-4 py-2 text-xs uppercase tracking-wider font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingRoleId(null)}
                      className="rounded-full border border-[#D7E2EA]/30 px-4 py-2 text-xs uppercase tracking-wider cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-wider text-[#D7E2EA]/55 mb-1">
                      <span>{role.isPublished ? 'Published' : 'Draft'}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {role.activeFile ? 'PDF Attached' : 'No PDF Yet'}
                      </span>
                    </div>
                    <h3 className="text-lg font-medium uppercase tracking-wide text-[#D7E2EA]">
                      {role.roleName}
                    </h3>
                    {role.shortDescription && (
                      <p className="text-xs font-light text-[#D7E2EA]/60">
                        {role.shortDescription}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleReorder(idx, -1)}
                    aria-label="Move role up"
                    className="rounded-full border border-[#D7E2EA]/25 p-2 hover:bg-[#D7E2EA]/10 cursor-pointer disabled:opacity-30"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === roles.length - 1}
                    onClick={() => handleReorder(idx, 1)}
                    aria-label="Move role down"
                    className="rounded-full border border-[#D7E2EA]/25 p-2 hover:bg-[#D7E2EA]/10 cursor-pointer disabled:opacity-30"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTogglePublish(role)}
                    className="rounded-full border border-[#D7E2EA]/25 px-3.5 py-2 text-xs uppercase tracking-wider inline-flex items-center gap-1.5 hover:bg-[#D7E2EA]/10 cursor-pointer"
                  >
                    {role.isPublished ? (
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
                    onClick={() => {
                      setEditingRoleId(role.id);
                      setEditRoleName(role.roleName);
                      setEditRoleDesc(role.shortDescription || '');
                    }}
                    className="rounded-full border border-[#D7E2EA]/25 px-3.5 py-2 text-xs uppercase tracking-wider inline-flex items-center gap-1.5 hover:bg-[#D7E2EA]/10 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>

                  {confirmDeleteId === role.id ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleDeleteRole(role.id)}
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
                      onClick={() => setConfirmDeleteId(role.id)}
                      aria-label={`Delete ${role.roleName}`}
                      className="rounded-full border border-red-400/30 text-red-300 px-3 py-2 text-xs uppercase tracking-wider inline-flex items-center gap-1 hover:bg-red-500/10 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-[#D7E2EA]/15 bg-[#0C0C0C] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                {role.activeFile ? (
                  <div className="min-w-0">
                    <p className="text-sm font-normal text-[#D7E2EA] truncate">
                      {role.activeFile.originalFilename}
                    </p>
                    <p className="text-xs font-light text-[#D7E2EA]/50">
                      {(role.activeFile.sizeBytes / 1024).toFixed(1)} KB ·
                      Storage: {role.activeFile.storageProvider.toUpperCase()} ·
                      Uploaded{' '}
                      {new Date(role.activeFile.uploadedAt).toLocaleString()}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs font-light text-[#D7E2EA]/50">
                    No PDF uploaded yet. Upload a .pdf file (max 10 MB).
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {role.activeFile && (
                    <a
                      href={role.activeFile.previewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-full border border-[#D7E2EA]/35 px-4 py-2 text-xs uppercase tracking-wider inline-flex items-center gap-1.5 hover:bg-[#D7E2EA]/10"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview PDF</span>
                    </a>
                  )}
                  <label className="rounded-full border border-[#D7E2EA] text-[#D7E2EA] px-4 py-2 text-xs uppercase tracking-wider inline-flex items-center gap-1.5 hover:bg-[#D7E2EA]/10 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploadingRoleId === role.id
                        ? 'Uploading...'
                        : role.activeFile
                          ? 'Replace PDF'
                          : 'Upload PDF'}
                    </span>
                    <input
                      type="file"
                      accept="application/pdf,.pdf"
                      className="hidden"
                      onChange={(e) => handlePdfUpload(role.id, e)}
                      disabled={uploadingRoleId === role.id}
                    />
                  </label>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

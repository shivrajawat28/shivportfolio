import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Save, Upload } from 'lucide-react';
import { AdminApiError, adminRequest, uploadAdminImage } from './adminApi';
import type { AboutContentDTO } from '../../types/portfolio';
import { ResilientImage } from '../ResilientImage';

interface AdminAboutPanelProps {
  csrfToken: string;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onSessionExpired: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onPortfolioChanged: () => void;
}

export function AdminAboutPanel({
  csrfToken,
  onNotify,
  onSessionExpired,
  onDirtyChange,
  onPortfolioChanged,
}: AdminAboutPanelProps) {
  const [form, setForm] = useState<AboutContentDTO | null>(null);
  const [initialJson, setInitialJson] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingPortrait, setUploadingPortrait] = useState(false);

  const loadAbout = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await adminRequest<{ about: AboutContentDTO | null }>(
        '/api/admin/about'
      );
      if (data.about) {
        setForm(data.about);
        setInitialJson(JSON.stringify(data.about));
        onDirtyChange(false);
      } else {
        setLoadError('About record was not found in the database.');
      }
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Failed to load About details.';
      setLoadError(message);
      onNotify('error', message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAbout();
  }, []);

  useEffect(() => {
    if (!form) return;
    onDirtyChange(JSON.stringify(form) !== initialJson);
  }, [form, initialJson, onDirtyChange]);

  const updateField = <K extends keyof AboutContentDTO>(
    key: K,
    value: AboutContentDTO[K]
  ) => {
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  };

  const handlePortraitUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPortrait(true);
    try {
      const { url } = await uploadAdminImage(file, csrfToken);
      updateField('portraitUrl', url);
      onNotify('success', 'Portrait uploaded. Click Save Changes to publish.');
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Portrait upload failed.'
      );
    } finally {
      setUploadingPortrait(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const res = await adminRequest<{ about: AboutContentDTO }>(
        '/api/admin/about',
        {
          method: 'PUT',
          csrfToken,
          body: form,
        }
      );
      setForm(res.about);
      setInitialJson(JSON.stringify(res.about));
      onDirtyChange(false);
      onPortfolioChanged();
      onNotify('success', 'About content updated on live portfolio.');
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Failed to save About content.'
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-[28px] border border-[#D7E2EA]/15 bg-[#121212] p-8 animate-pulse h-96" />
    );
  }

  if (loadError || !form) {
    return (
      <div
        role="alert"
        className="rounded-[28px] border border-red-400/35 bg-red-500/10 p-10 text-center"
      >
        <p className="text-base font-medium uppercase tracking-wide text-red-200 mb-2">
          Could Not Load About Details
        </p>
        <p className="text-sm font-light text-red-200/80 mb-5">
          {loadError || 'Unable to retrieve About content from the database.'}
        </p>
        <button
          type="button"
          onClick={() => void loadAbout()}
          className="rounded-full border border-red-300/40 px-6 py-2 text-xs uppercase tracking-widest text-red-100 hover:bg-red-500/15 cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold uppercase tracking-wide text-[#D7E2EA]">
            About &amp; Identity Management
          </h2>
          <p className="text-sm font-light text-[#D7E2EA]/60">
            Changes saved here automatically update the Hero, About, and Contact
            sections.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (initialJson) {
                setForm(JSON.parse(initialJson) as AboutContentDTO);
                onDirtyChange(false);
              }
            }}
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
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 rounded-[28px] border border-[#D7E2EA]/20 bg-[#121212] p-6 flex flex-col gap-4">
          <span className="text-xs uppercase tracking-widest text-[#D7E2EA]/60">
            Hero Portrait Image
          </span>
          <div className="rounded-2xl overflow-hidden bg-[#0C0C0C] border border-[#D7E2EA]/15 aspect-[4/5]">
            <ResilientImage
              src={form.portraitUrl}
              alt="Hero portrait preview"
              className="w-full h-full object-cover object-top"
            />
          </div>
          <label className="w-full rounded-full border border-[#D7E2EA]/35 px-4 py-2.5 text-xs uppercase tracking-widest text-center cursor-pointer hover:bg-[#D7E2EA]/10 transition-colors inline-flex items-center justify-center gap-2">
            <Upload className="w-4 h-4" />
            <span>
              {uploadingPortrait ? 'Uploading...' : 'Upload New Photo'}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={handlePortraitUpload}
              disabled={uploadingPortrait}
            />
          </label>
          <p className="text-[11px] font-light text-[#D7E2EA]/45">
            Supports JPG, PNG, or WebP up to 5 MB. Stored persistently via the
            configured storage driver.
          </p>
        </div>

        <div className="lg:col-span-8 rounded-[28px] border border-[#D7E2EA]/20 bg-[#121212] p-6 flex flex-col gap-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                Full Name
              </span>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => updateField('name', e.target.value)}
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                Professional Title
              </span>
              <input
                type="text"
                required
                value={form.professionalTitle}
                onChange={(e) =>
                  updateField('professionalTitle', e.target.value)
                }
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                About Heading
              </span>
              <input
                type="text"
                required
                value={form.aboutHeading}
                onChange={(e) => updateField('aboutHeading', e.target.value)}
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                Location
              </span>
              <input
                type="text"
                required
                value={form.location}
                onChange={(e) => updateField('location', e.target.value)}
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
              Hero Supporting Tagline
            </span>
            <input
              type="text"
              required
              value={form.heroTagline}
              onChange={(e) => updateField('heroTagline', e.target.value)}
              className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
              Short Biography
            </span>
            <textarea
              rows={3}
              required
              value={form.shortBio}
              onChange={(e) => updateField('shortBio', e.target.value)}
              className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA] resize-none"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                Personal Philosophy
              </span>
              <input
                type="text"
                value={form.personalPhilosophy}
                onChange={(e) =>
                  updateField('personalPhilosophy', e.target.value)
                }
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                Secondary Description
              </span>
              <input
                type="text"
                value={form.secondaryDescription}
                onChange={(e) =>
                  updateField('secondaryDescription', e.target.value)
                }
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                Education
              </span>
              <input
                type="text"
                value={form.education}
                onChange={(e) => updateField('education', e.target.value)}
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                College
              </span>
              <input
                type="text"
                value={form.college}
                onChange={(e) => updateField('college', e.target.value)}
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                Contact Email
              </span>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => updateField('email', e.target.value)}
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                GitHub Username
              </span>
              <input
                type="text"
                required
                value={form.githubUsername}
                onChange={(e) => updateField('githubUsername', e.target.value)}
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                GitHub URL
              </span>
              <input
                type="url"
                required
                value={form.githubUrl}
                onChange={(e) => updateField('githubUrl', e.target.value)}
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                LinkedIn URL
              </span>
              <input
                type="url"
                required
                value={form.linkedinUrl}
                onChange={(e) => updateField('linkedinUrl', e.target.value)}
                className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
              />
            </label>
          </div>
        </div>
      </div>
    </form>
  );
}

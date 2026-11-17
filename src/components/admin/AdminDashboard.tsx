import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Compass,
  Download,
  FileText,
  FolderKanban,
  Github,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Settings,
  UserCircle2,
  X,
} from 'lucide-react';
import { signOut } from 'firebase/auth';
import { auth } from '../../lib/firebase';
import {
  AdminApiError,
  adminRequest,
  downloadAdminBackupArchive,
  type AdminOverviewStats,
  type AdminUser,
} from './adminApi';
import { AdminProjectsPanel } from './AdminProjectsPanel';
import { AdminGitHubPanel } from './AdminGitHubPanel';
import { AdminAboutPanel } from './AdminAboutPanel';
import { AdminRoadmapPanel } from './AdminRoadmapPanel';
import { AdminResumesPanel } from './AdminResumesPanel';
import { AdminMessagesPanel } from './AdminMessagesPanel';

type AdminTab =
  | 'overview'
  | 'projects'
  | 'github'
  | 'about'
  | 'roadmap'
  | 'resumes'
  | 'inbox'
  | 'settings';

interface AdminDashboardProps {
  adminUser: AdminUser;
  csrfToken: string;
  onLogout: () => void;
  onSessionExpired: () => void;
  onBackToSite: () => void;
  onPortfolioChanged: () => void;
}

export function AdminDashboard({
  adminUser,
  csrfToken,
  onLogout,
  onSessionExpired,
  onBackToSite,
  onPortfolioChanged,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [overview, setOverview] = useState<AdminOverviewStats | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [pendingTab, setPendingTab] = useState<AdminTab | null>(null);
  const [toast, setToast] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);
  const [lastExportSummary, setLastExportSummary] = useState<{
    filename: string;
    recordsTotal: number | null;
    assetsTotal: number | null;
  } | null>(null);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  }, []);

  const loadOverview = useCallback(async () => {
    setOverviewError(null);
    try {
      const stats = await adminRequest<AdminOverviewStats>('/api/admin/overview');
      setOverview(stats);
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      setOverviewError(
        err instanceof Error ? err.message : 'Failed to load dashboard overview.'
      );
    }
  }, [onSessionExpired]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  const requestTabChange = (nextTab: AdminTab) => {
    if (nextTab === activeTab) {
      setMobileMenuOpen(false);
      return;
    }
    if (hasUnsavedChanges) {
      setPendingTab(nextTab);
      return;
    }
    setActiveTab(nextTab);
    setMobileMenuOpen(false);
  };

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    try {
      await adminRequest('/api/admin/settings/password', {
        method: 'POST',
        csrfToken,
        body: { currentPassword, newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      notify('success', 'Administrator password updated.');
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'Failed to update password.'
      );
    } finally {
      setSavingPassword(false);
    }
  };

  const handleLogoutClick = async () => {
    try {
      await adminRequest('/api/admin/auth/logout', {
        method: 'POST',
        csrfToken,
      });
    } catch {
      // Clear local state regardless
    }
    await signOut(auth).catch(() => {});
    onLogout();
  };

  const handleExportBackup = async () => {
    setExportingBackup(true);
    try {
      const result = await downloadAdminBackupArchive(csrfToken);
      const objectUrl = URL.createObjectURL(result.blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = result.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

      setLastExportSummary({
        filename: result.filename,
        recordsTotal: result.recordsTotal,
        assetsTotal: result.assetsTotal,
      });
      notify(
        'success',
        `Downloaded ${result.filename}${
          result.recordsTotal !== null
            ? ` (${result.recordsTotal} records, ${result.assetsTotal ?? 0} assets)`
            : ''
        }.`
      );
    } catch (err) {
      if (err instanceof AdminApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      notify(
        'error',
        err instanceof Error ? err.message : 'Failed to export CMS backup archive.'
      );
    } finally {
      setExportingBackup(false);
    }
  };

  const navItems: Array<{
    id: AdminTab;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'projects', label: 'Projects', icon: FolderKanban },
    { id: 'github', label: 'GitHub Manager', icon: Github },
    { id: 'about', label: 'About', icon: UserCircle2 },
    { id: 'roadmap', label: 'Roadmap', icon: Compass },
    { id: 'resumes', label: 'Resumes', icon: FileText },
    {
      id: 'inbox',
      label: 'Inbox',
      icon: Mail,
      badge: overview?.unreadMessages || 0,
    },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="min-h-screen bg-[#0C0C0C] text-[#D7E2EA] flex flex-col lg:flex-row">
      {/* Mobile Header */}
      <header className="lg:hidden flex items-center justify-between px-5 py-4 border-b border-[#D7E2EA]/15 bg-[#0C0C0C] sticky top-0 z-30">
        <div>
          <span className="text-xs uppercase tracking-widest text-[#D7E2EA]/50 block">
            Admin CMS
          </span>
          <span className="text-base font-bold uppercase tracking-wide">
            Shiv Rajawat
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          aria-label="Toggle admin menu"
          className="w-10 h-10 rounded-full border border-[#D7E2EA]/25 flex items-center justify-center cursor-pointer"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </header>

      {/* Sidebar */}
      <aside
        className={`${
          mobileMenuOpen ? 'flex' : 'hidden'
        } lg:flex flex-col justify-between w-full lg:w-72 shrink-0 border-b lg:border-b-0 lg:border-r border-[#D7E2EA]/15 bg-[#0C0C0C] p-6 lg:min-h-screen lg:sticky lg:top-0`}
      >
        <div className="flex flex-col gap-8">
          <div className="hidden lg:block">
            <p className="text-xs uppercase tracking-widest text-[#D7E2EA]/45 mb-1">
              Portfolio CMS
            </p>
            <h1 className="text-xl font-black uppercase tracking-tight text-[#D7E2EA]">
              Shiv Rajawat
            </h1>
            <p className="text-xs font-light text-[#D7E2EA]/55 truncate mt-1">
              {adminUser.email}
            </p>
          </div>

          <nav aria-label="Admin sections" className="flex flex-col gap-1.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => requestTabChange(item.id)}
                  className={`flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm font-medium uppercase tracking-wider transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#D7E2EA] text-[#0C0C0C]'
                      : 'text-[#D7E2EA]/75 hover:bg-[#D7E2EA]/10 hover:text-[#D7E2EA]'
                  }`}
                >
                  <span className="inline-flex items-center gap-3">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && item.badge > 0 && (
                    <span
                      className={`text-xs font-bold tabular-nums px-2 py-0.5 rounded-full ${
                        active
                          ? 'bg-[#0C0C0C] text-[#D7E2EA]'
                          : 'bg-[#D7E2EA]/20 text-[#D7E2EA]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="flex flex-col gap-2 pt-8 border-t border-[#D7E2EA]/15 mt-8">
          <button
            type="button"
            onClick={onBackToSite}
            className="flex items-center justify-between rounded-2xl border border-[#D7E2EA]/20 px-4 py-3 text-xs uppercase tracking-widest text-[#D7E2EA]/80 hover:bg-[#D7E2EA]/10 cursor-pointer"
          >
            <span>View Public Site</span>
            <ArrowUpRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleLogoutClick}
            className="flex items-center justify-between rounded-2xl border border-red-400/25 px-4 py-3 text-xs uppercase tracking-widest text-red-300 hover:bg-red-500/10 cursor-pointer"
          >
            <span>Logout</span>
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-5 sm:p-8 lg:p-10 max-w-6xl w-full mx-auto">
        {toast && (
          <div
            role="status"
            className={`mb-6 rounded-2xl border px-5 py-3.5 text-sm ${
              toast.type === 'success'
                ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
                : 'border-red-400/35 bg-red-500/10 text-red-200'
            }`}
          >
            {toast.text}
          </div>
        )}

        {activeTab === 'overview' && (
          <div className="flex flex-col gap-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-2xl sm:text-3xl font-bold uppercase tracking-wide text-[#D7E2EA]">
                  Dashboard Overview
                </h2>
                <p className="text-sm font-light text-[#D7E2EA]/60">
                  Real-time portfolio metrics pulled directly from your database.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportBackup}
                disabled={exportingBackup}
                className="inline-flex items-center gap-2 rounded-full border border-[#D7E2EA]/30 bg-[#121212] px-5 py-2.5 text-xs font-medium uppercase tracking-widest text-[#D7E2EA] hover:bg-[#D7E2EA] hover:text-[#0C0C0C] transition-colors cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exportingBackup ? 'Preparing Archive...' : 'Export Backup (.zip)'}</span>
              </button>
            </div>

            {overviewError && (
              <div
                role="alert"
                className="rounded-2xl border border-red-400/35 bg-red-500/10 px-5 py-4 text-sm text-red-200 flex flex-wrap items-center justify-between gap-3"
              >
                <span>{overviewError}</span>
                <button
                  type="button"
                  onClick={loadOverview}
                  className="rounded-full border border-red-300/40 px-4 py-1.5 text-xs uppercase tracking-wider hover:bg-red-500/15 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="rounded-[24px] border border-[#D7E2EA]/20 bg-[#121212] p-6">
                <p className="text-xs uppercase tracking-widest text-[#D7E2EA]/50 mb-2">
                  Published Projects
                </p>
                <p className="text-4xl font-black tabular-nums text-[#D7E2EA]">
                  {overview?.publishedProjects ?? '—'}
                </p>
              </div>

              <div className="rounded-[24px] border border-[#D7E2EA]/20 bg-[#121212] p-6">
                <p className="text-xs uppercase tracking-widest text-[#D7E2EA]/50 mb-2">
                  Draft Projects
                </p>
                <p className="text-4xl font-black tabular-nums text-[#D7E2EA]">
                  {overview?.draftProjects ?? '—'}
                </p>
              </div>

              <div className="rounded-[24px] border border-[#D7E2EA]/20 bg-[#121212] p-6">
                <p className="text-xs uppercase tracking-widest text-[#D7E2EA]/50 mb-2">
                  Contact Messages
                </p>
                <p className="text-4xl font-black tabular-nums text-[#D7E2EA]">
                  {overview?.totalMessages ?? '—'}
                </p>
              </div>

              <div className="rounded-[24px] border border-[#D7E2EA]/20 bg-[#121212] p-6">
                <p className="text-xs uppercase tracking-widest text-[#D7E2EA]/50 mb-2">
                  Unread Messages
                </p>
                <p className="text-4xl font-black tabular-nums text-[#D7E2EA]">
                  {overview?.unreadMessages ?? '—'}
                </p>
              </div>

              <div className="rounded-[24px] border border-[#D7E2EA]/20 bg-[#121212] p-6">
                <p className="text-xs uppercase tracking-widest text-[#D7E2EA]/50 mb-2">
                  Resume Roles
                </p>
                <p className="text-4xl font-black tabular-nums text-[#D7E2EA]">
                  {overview?.resumeRolesCount ?? '—'}
                </p>
              </div>

              <div className="rounded-[24px] border border-[#D7E2EA]/20 bg-[#121212] p-6">
                <p className="text-xs uppercase tracking-widest text-[#D7E2EA]/50 mb-2">
                  Last Content Update
                </p>
                <p className="text-base font-medium text-[#D7E2EA] pt-2">
                  {overview?.lastContentUpdate
                    ? new Date(overview.lastContentUpdate).toLocaleString()
                    : '—'}
                </p>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'projects' && (
          <AdminProjectsPanel
            csrfToken={csrfToken}
            onNotify={notify}
            onSessionExpired={onSessionExpired}
            onDirtyChange={setHasUnsavedChanges}
            onPortfolioChanged={() => {
              onPortfolioChanged();
              loadOverview();
            }}
          />
        )}

        {activeTab === 'github' && (
          <AdminGitHubPanel
            csrfToken={csrfToken}
            onNotify={notify}
            onSessionExpired={onSessionExpired}
            onDirtyChange={setHasUnsavedChanges}
            onPortfolioChanged={() => {
              onPortfolioChanged();
              loadOverview();
            }}
          />
        )}

        {activeTab === 'about' && (
          <AdminAboutPanel
            csrfToken={csrfToken}
            onNotify={notify}
            onSessionExpired={onSessionExpired}
            onDirtyChange={setHasUnsavedChanges}
            onPortfolioChanged={() => {
              onPortfolioChanged();
              loadOverview();
            }}
          />
        )}

        {activeTab === 'roadmap' && (
          <AdminRoadmapPanel
            csrfToken={csrfToken}
            onNotify={notify}
            onSessionExpired={onSessionExpired}
            onDirtyChange={setHasUnsavedChanges}
            onPortfolioChanged={() => {
              onPortfolioChanged();
              loadOverview();
            }}
          />
        )}

        {activeTab === 'resumes' && (
          <AdminResumesPanel
            csrfToken={csrfToken}
            onNotify={(type, text) => {
              notify(type, text);
              loadOverview();
            }}
            onSessionExpired={onSessionExpired}
          />
        )}

        {activeTab === 'inbox' && (
          <AdminMessagesPanel
            csrfToken={csrfToken}
            onNotify={notify}
            onSessionExpired={onSessionExpired}
            onUnreadCountChange={loadOverview}
          />
        )}

        {activeTab === 'settings' && (
          <div className="flex flex-col gap-6 max-w-2xl">
            <div>
              <h2 className="text-2xl font-bold uppercase tracking-wide text-[#D7E2EA]">
                Settings &amp; Storage
              </h2>
              <p className="text-sm font-light text-[#D7E2EA]/60">
                Manage administrator password and review persistent storage
                configuration.
              </p>
            </div>

            <div className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#121212] p-6 flex flex-col gap-3">
              <span className="text-xs uppercase tracking-widest text-[#D7E2EA]/50">
                Active Persistent Storage Driver
              </span>
              <p className="text-lg font-medium uppercase text-[#D7E2EA]">
                {overview?.storageDriver === 's3'
                  ? 'S3-Compatible Object Storage'
                  : overview?.storageDriver === 'supabase'
                    ? 'Supabase Storage'
                    : 'Database Persistent Object Store (DB Fallback)'}
              </p>
              <p className="text-xs font-light text-[#D7E2EA]/60 leading-relaxed">
                Configure <code>STORAGE_PROVIDER=s3</code> or{' '}
                <code>STORAGE_PROVIDER=supabase</code> in your environment to
                route uploaded cover images and private PDF resumes directly to
                cloud object buckets.
              </p>
            </div>

            <div className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#121212] p-6 flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <span className="text-xs uppercase tracking-widest text-[#D7E2EA]/50">
                  Migration Safety Backup
                </span>
                <h3 className="text-base font-medium uppercase tracking-wide text-[#D7E2EA]">
                  Export All CMS Data &amp; Media Archive
                </h3>
                <p className="text-xs font-light text-[#D7E2EA]/65 leading-relaxed">
                  Downloads a ZIP archive containing <code>database.json</code>,{' '}
                  <code>manifest.json</code> (record counts, filenames, MIME
                  types, sizes, and SHA-256 checksums),{' '}
                  <code>checksums.sha256</code>, and accessible cover images,
                  screenshots, and resume PDFs. Read-only and available only to
                  your authenticated admin session.
                </p>
              </div>
              {lastExportSummary && (
                <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
                  Last export: <code>{lastExportSummary.filename}</code>
                  {lastExportSummary.recordsTotal !== null
                    ? ` — ${lastExportSummary.recordsTotal} records, ${
                        lastExportSummary.assetsTotal ?? 0
                      } assets`
                    : ''}
                </div>
              )}
              <button
                type="button"
                onClick={handleExportBackup}
                disabled={exportingBackup}
                className="self-start inline-flex items-center gap-2 rounded-full bg-[#D7E2EA] text-[#0C0C0C] px-6 py-2.5 text-xs font-semibold uppercase tracking-widest cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  {exportingBackup
                    ? 'Generating Backup Archive...'
                    : 'Download Full CMS Backup (.zip)'}
                </span>
              </button>
            </div>

            <form
              onSubmit={handlePasswordChange}
              className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#121212] p-6 flex flex-col gap-4"
            >
              <h3 className="text-base font-medium uppercase tracking-wide">
                Update Administrator Password
              </h3>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                  Current Password
                </span>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
                />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                  New Password (Min 8 Characters)
                </span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="rounded-xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-2.5 text-sm text-[#D7E2EA]"
                />
              </label>
              <button
                type="submit"
                disabled={savingPassword}
                className="self-start rounded-full bg-[#D7E2EA] text-[#0C0C0C] px-6 py-2.5 text-xs font-semibold uppercase tracking-widest cursor-pointer disabled:opacity-50"
              >
                {savingPassword ? 'Updating...' : 'Change Password'}
              </button>
            </form>
          </div>
        )}
      </main>

      {/* Unsaved Changes Confirmation Dialog */}
      {pendingTab && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
        >
          <div className="w-full max-w-md rounded-[28px] border border-[#D7E2EA]/30 bg-[#121212] p-6 text-[#D7E2EA]">
            <h3 className="text-lg font-bold uppercase tracking-wide mb-2">
              Unsaved Changes
            </h3>
            <p className="text-sm font-light text-[#D7E2EA]/70 mb-6">
              You have unsaved edits in the current form. Leave without saving?
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingTab(null)}
                className="rounded-full border border-[#D7E2EA]/30 px-5 py-2 text-xs uppercase tracking-wider cursor-pointer"
              >
                Stay
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = pendingTab;
                  setPendingTab(null);
                  setHasUnsavedChanges(false);
                  setActiveTab(target);
                  setMobileMenuOpen(false);
                }}
                className="rounded-full bg-[#D7E2EA] text-[#0C0C0C] px-5 py-2 text-xs font-semibold uppercase tracking-wider cursor-pointer"
              >
                Discard &amp; Switch
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useState, type FormEvent } from 'react';
import { ArrowLeft, Lock, ShieldAlert } from 'lucide-react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleAuthProvider } from '../../lib/firebase';
import { adminRequest, type AdminUser } from './adminApi';

interface AdminLoginProps {
  adminConfigured: boolean;
  initialNotice?: string | null;
  onSuccess: (payload: { adminUser: AdminUser; csrfToken: string }) => void;
  onBackToSite: () => void;
}

export function AdminLogin({
  adminConfigured,
  initialNotice,
  onSuccess,
  onBackToSite,
}: AdminLoginProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(initialNotice || null);
  const [cookieBlockedHint, setCookieBlockedHint] = useState(false);

  const verifyCookieAndComplete = async (fallbackData: {
    adminUser: AdminUser;
    csrfToken: string;
  }) => {
    // Verify browser retained and sent the HTTP-only session cookie
    const sessionCheck = await adminRequest<{
      authenticated: boolean;
      adminUser?: AdminUser;
      csrfToken?: string;
    }>('/api/admin/auth/me');

    if (!sessionCheck.authenticated || !sessionCheck.adminUser) {
      setCookieBlockedHint(true);
      setError(
        'Your browser blocked the session cookie inside this embedded frame. Open the Admin Portal in a standalone tab or enable partitioned cookies.'
      );
      return;
    }

    onSuccess({
      adminUser: sessionCheck.adminUser,
      csrfToken: sessionCheck.csrfToken || fallbackData.csrfToken,
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setCookieBlockedHint(false);
    setSubmitting(true);

    try {
      const data = await adminRequest<{
        adminUser: AdminUser;
        csrfToken: string;
      }>('/api/admin/auth/login', {
        method: 'POST',
        body: { identifier: identifier.trim(), password },
      });

      await verifyCookieAndComplete(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setCookieBlockedHint(false);
    setGoogleSubmitting(true);

    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();

      const res = await fetch('/api/admin/auth/firebase', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        credentials: 'same-origin',
      });

      const payload = (await res.json().catch(() => ({}))) as {
        adminUser?: AdminUser;
        csrfToken?: string;
        error?: string;
      };

      if (!res.ok || !payload.adminUser || !payload.csrfToken) {
        await signOut(auth).catch(() => {});
        throw new Error(
          payload.error || 'Google sign-in could not be verified for admin access.'
        );
      }

      await verifyCookieAndComplete({
        adminUser: payload.adminUser,
        csrfToken: payload.csrfToken,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Google sign-in failed.';
      if (!message.includes('auth/popup-closed-by-user')) {
        setError(message);
      }
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const busy = submitting || googleSubmitting;

  return (
    <div className="min-h-screen bg-[#0C0C0C] text-[#D7E2EA] flex flex-col justify-between p-6 sm:p-10">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBackToSite}
          className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-[#D7E2EA]/70 hover:text-[#D7E2EA] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Portfolio</span>
        </button>

        <span className="text-xs uppercase tracking-widest text-[#D7E2EA]/40">
          Private Admin Portal
        </span>
      </div>

      <div className="w-full max-w-md mx-auto my-12 rounded-[36px] border-2 border-[#D7E2EA]/30 bg-[#111111] p-7 sm:p-9">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-full border border-[#D7E2EA]/30 flex items-center justify-center">
            <Lock className="w-4 h-4 text-[#D7E2EA]" />
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-widest text-[#D7E2EA]/50">
              Shiv Rajawat CMS
            </p>
            <h1 className="text-xl font-bold uppercase tracking-wide text-[#D7E2EA]">
              Administrator Login
            </h1>
          </div>
        </div>

        {!adminConfigured && (
          <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-4 mb-6 text-xs text-amber-100 leading-relaxed flex gap-3">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" />
            <div>
              <p className="font-medium uppercase tracking-wider mb-1">
                Admin Account Not Initialized
              </p>
              <p className="text-amber-100/80">
                Configure <code>ADMIN_EMAIL</code>, <code>ADMIN_USERNAME</code>,
                and <code>ADMIN_PASSWORD</code> in your environment and run{' '}
                <code>npm run admin:seed</code> (or restart the server).
              </p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
              Email or Username
            </span>
            <input
              type="text"
              required
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="admin@domain.com"
              className="w-full rounded-2xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-3 text-sm text-[#D7E2EA] placeholder:text-[#D7E2EA]/30 focus:outline-none focus:border-[#D7E2EA]"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
              Password
            </span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full rounded-2xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-3 text-sm text-[#D7E2EA] placeholder:text-[#D7E2EA]/30 focus:outline-none focus:border-[#D7E2EA]"
            />
          </label>

          {error && (
            <div
              role="alert"
              className="rounded-2xl border border-red-400/35 bg-red-500/10 px-4 py-3 text-xs text-red-200 flex flex-col gap-2"
            >
              <span>{error}</span>
              {cookieBlockedHint && (
                <a
                  href="/admin"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-medium text-[#D7E2EA] w-fit"
                >
                  Open Admin Portal in New Tab
                </a>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || !adminConfigured}
            className="mt-2 w-full rounded-full text-white font-medium uppercase tracking-widest py-3.5 px-8 text-xs sm:text-sm cursor-pointer transition-transform duration-200 hover:scale-[1.01] disabled:opacity-50 disabled:cursor-not-allowed"
            style={{
              background:
                'linear-gradient(123deg, #18011F 7%, #B600A8 37%, #7621B0 72%, #BE4C00 100%)',
              boxShadow:
                '0px 4px 4px rgba(181, 1, 167, 0.25), 4px 4px 12px #7721B1 inset',
              outline: '2px solid #FFFFFF',
              outlineOffset: '-3px',
            }}
          >
            {submitting ? 'Signing In...' : 'Sign In'}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-[#D7E2EA]/15" />
          <span className="text-[10px] uppercase tracking-[0.2em] text-[#D7E2EA]/40">
            Or
          </span>
          <div className="h-px flex-1 bg-[#D7E2EA]/15" />
        </div>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={busy || !adminConfigured}
          className="w-full rounded-full border border-[#D7E2EA]/30 bg-[#0C0C0C] text-[#D7E2EA] font-medium uppercase tracking-widest py-3 px-6 text-xs cursor-pointer transition-colors hover:bg-[#D7E2EA]/10 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2.5"
        >
          <svg
            className="w-4 h-4 shrink-0"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              fill="currentColor"
              d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
            />
          </svg>
          <span>
            {googleSubmitting ? 'Verifying Google...' : 'Sign In with Google'}
          </span>
        </button>
      </div>

      <div className="text-center text-xs uppercase tracking-widest text-[#D7E2EA]/35">
        Protected Session · HTTP-Only Cookie + CSRF Guard
      </div>
    </div>
  );
}

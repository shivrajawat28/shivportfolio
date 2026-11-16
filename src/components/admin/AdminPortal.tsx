import { useEffect, useState } from 'react';
import { adminRequest, type AdminUser } from './adminApi';
import { AdminLogin } from './AdminLogin';
import { AdminDashboard } from './AdminDashboard';

interface AdminPortalProps {
  onBackToSite: () => void;
  onPortfolioChanged: () => void;
}

export function AdminPortal({
  onBackToSite,
  onPortfolioChanged,
}: AdminPortalProps) {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [adminConfigured, setAdminConfigured] = useState(true);
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [csrfToken, setCsrfToken] = useState<string>('');
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setCheckingAuth(true);

    adminRequest<{
      authenticated: boolean;
      adminConfigured: boolean;
      adminUser?: AdminUser;
      csrfToken?: string;
    }>('/api/admin/auth/me')
      .then((data) => {
        if (cancelled) return;
        setAdminConfigured(data.adminConfigured);
        if (data.authenticated && data.adminUser && data.csrfToken) {
          setAdminUser(data.adminUser);
          setCsrfToken(data.csrfToken);
        } else {
          setAdminUser(null);
          setCsrfToken('');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAdminUser(null);
          setCsrfToken('');
        }
      })
      .finally(() => {
        if (!cancelled) setCheckingAuth(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#0C0C0C] text-[#D7E2EA] flex items-center justify-center">
        <span className="text-xs uppercase tracking-[0.3em] text-[#D7E2EA]/60">
          Verifying Session...
        </span>
      </div>
    );
  }

  if (!adminUser || !csrfToken) {
    return (
      <AdminLogin
        adminConfigured={adminConfigured}
        initialNotice={sessionNotice}
        onSuccess={({ adminUser: user, csrfToken: token }) => {
          setSessionNotice(null);
          setAdminUser(user);
          setCsrfToken(token);
        }}
        onBackToSite={onBackToSite}
      />
    );
  }

  return (
    <AdminDashboard
      adminUser={adminUser}
      csrfToken={csrfToken}
      onLogout={() => {
        setSessionNotice(null);
        setAdminUser(null);
        setCsrfToken('');
      }}
      onSessionExpired={() => {
        setSessionNotice(
          'Your admin session expired or could not be verified. Please sign in again.'
        );
        setAdminUser(null);
        setCsrfToken('');
      }}
      onBackToSite={onBackToSite}
      onPortfolioChanged={onPortfolioChanged}
    />
  );
}

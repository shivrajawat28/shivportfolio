import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, Download, Eye, FileText, X } from 'lucide-react';
import type { PublicResumeRoleDTO } from '../types/portfolio';

interface ResumeModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ResumeModal({ isOpen, onClose }: ResumeModalProps) {
  const [roles, setRoles] = useState<PublicResumeRoleDTO[]>([]);
  const [selectedRole, setSelectedRole] =
    useState<PublicResumeRoleDTO | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch('/api/resumes')
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to load resumes');
        return (await res.json()) as { roles: PublicResumeRoleDTO[] };
      })
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data.roles) ? data.roles : [];
        setRoles(list);
        setSelectedRole(list.length > 0 ? list[0] : null);
      })
      .catch(() => {
        if (!cancelled) {
          setError('Unable to load available resumes right now.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="resume-modal-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm p-4 sm:p-6 overflow-y-auto"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ duration: 0.25, ease: [0.25, 0.1, 0.25, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-[36px] border-2 border-[#D7E2EA]/40 bg-[#0C0C0C] p-6 sm:p-8 text-[#D7E2EA]"
          >
            <div className="flex items-start justify-between gap-4 mb-6">
              <div>
                <h2
                  id="resume-modal-title"
                  className="hero-heading text-2xl sm:text-4xl font-black uppercase tracking-tight leading-none mb-2"
                >
                  CHOOSE YOUR INTEREST
                </h2>
                <p className="text-sm sm:text-base font-light text-[#D7E2EA]/70">
                  Select the role you&apos;re interested in to view the relevant
                  resume.
                </p>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close resume selector"
                className="w-11 h-11 rounded-full border border-[#D7E2EA]/30 flex items-center justify-center text-[#D7E2EA] hover:bg-[#D7E2EA]/10 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loading && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-4">
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-20 rounded-2xl border border-[#D7E2EA]/15 bg-[#141414] animate-pulse"
                  />
                ))}
              </div>
            )}

            {!loading && error && (
              <div className="rounded-2xl border border-red-400/30 bg-red-500/10 p-5 text-sm text-red-200">
                {error}
              </div>
            )}

            {!loading && !error && roles.length === 0 && (
              <div className="rounded-2xl border border-[#D7E2EA]/15 bg-[#141414] p-8 text-center flex flex-col items-center gap-3">
                <FileText
                  className="w-8 h-8 text-[#D7E2EA]/45"
                  aria-hidden="true"
                />
                <p className="text-base font-medium uppercase tracking-wide text-[#D7E2EA]">
                  No Public Resumes Available Yet
                </p>
                <p className="text-sm font-light text-[#D7E2EA]/60 max-w-md">
                  Role-specific resumes are managed from the private portfolio
                  admin panel. Please check back soon or reach out via Contact.
                </p>
              </div>
            )}

            {!loading && !error && roles.length > 0 && (
              <div className="flex flex-col gap-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {roles.map((role) => {
                    const isSelected = selectedRole?.id === role.id;
                    return (
                      <button
                        key={role.id}
                        type="button"
                        onClick={() => setSelectedRole(role)}
                        className={`text-left rounded-2xl border p-4 transition-colors duration-150 cursor-pointer flex flex-col gap-1 ${
                          isSelected
                            ? 'border-[#D7E2EA] bg-[#D7E2EA]/10 text-[#D7E2EA]'
                            : 'border-[#D7E2EA]/20 bg-[#121212] text-[#D7E2EA]/75 hover:border-[#D7E2EA]/50 hover:text-[#D7E2EA]'
                        }`}
                      >
                        <span className="text-sm sm:text-base font-medium uppercase tracking-wide">
                          {role.roleName}
                        </span>
                        {role.shortDescription && (
                          <span className="text-xs font-light text-[#D7E2EA]/60 line-clamp-2">
                            {role.shortDescription}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {selectedRole && (
                  <div className="rounded-2xl border border-[#D7E2EA]/20 bg-[#141414] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-xs uppercase tracking-widest text-[#D7E2EA]/50 mb-1">
                        Selected Role Resume
                      </p>
                      <p className="text-base font-medium text-[#D7E2EA] truncate">
                        {selectedRole.roleName}
                      </p>
                      <p className="text-xs font-light text-[#D7E2EA]/55 truncate">
                        {selectedRole.originalFilename} · Updated{' '}
                        {new Date(selectedRole.updatedAt).toLocaleDateString()}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 shrink-0">
                      <a
                        href={selectedRole.viewUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-full border-2 border-[#D7E2EA] text-[#D7E2EA] font-medium uppercase tracking-widest px-5 py-2.5 text-xs inline-flex items-center gap-2 hover:bg-[#D7E2EA]/10 transition-colors whitespace-nowrap"
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>View Resume</span>
                        <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>

                      <a
                        href={selectedRole.downloadUrl}
                        download={selectedRole.originalFilename}
                        className="rounded-full text-white font-medium uppercase tracking-widest px-6 py-2.5 text-xs inline-flex items-center gap-2 transition-transform duration-200 hover:scale-[1.02] whitespace-nowrap"
                        style={{
                          background:
                            'linear-gradient(123deg, #18011F 7%, #B600A8 37%, #7621B0 72%, #BE4C00 100%)',
                          boxShadow:
                            '0px 4px 4px rgba(181, 1, 167, 0.25), 4px 4px 12px #7721B1 inset',
                          outline: '2px solid #FFFFFF',
                          outlineOffset: '-3px',
                        }}
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Download Resume</span>
                      </a>
                    </div>
                  </div>
                )}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

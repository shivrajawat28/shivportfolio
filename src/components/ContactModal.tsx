import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, Check, Copy, Mail, Send, X } from 'lucide-react';
import { DEFAULT_PROFILE } from '../constants/portfolioDefaults';
import type { AboutContentDTO } from '../types/portfolio';

interface ContactModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultSubject?: string;
  about?: AboutContentDTO | null;
}

export function ContactModal({
  isOpen,
  onClose,
  defaultSubject = '',
  about,
}: ContactModalProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [organization, setOrganization] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');

  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(null);

  const contactEmail = about?.email || DEFAULT_PROFILE.email;
  const githubUrl = about?.githubUrl || DEFAULT_PROFILE.githubUrl;
  const displayName = about?.name || DEFAULT_PROFILE.name;
  const location = about?.location || DEFAULT_PROFILE.location;

  useEffect(() => {
    if (defaultSubject && isOpen) {
      setSubject(`Inquiry regarding ${defaultSubject}`);
      setMessage(
        `Hi Shiv, I'd like to connect regarding your ${defaultSubject} project.`
      );
    }
  }, [defaultSubject, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(contactEmail);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          organization: organization.trim(),
          subject: subject.trim(),
          message: message.trim(),
          website,
        }),
      });
      const data = (await res.json()) as { id?: string; error?: string };
      if (!res.ok || !data.id) {
        throw new Error(data.error || 'Could not send message.');
      }
      setReceiptId(data.id);
      setFullName('');
      setEmail('');
      setPhone('');
      setOrganization('');
      setSubject('');
      setMessage('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to send message.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setReceiptId(null);
    setErrorMsg(null);
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="contact-modal-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 sm:p-6 overflow-y-auto"
          onClick={handleClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ duration: 0.25, ease: [0.25, 0.1, 0.25, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl rounded-[32px] border-2 border-[#D7E2EA]/40 bg-[#0C0C0C] p-6 sm:p-8 text-[#D7E2EA]"
          >
            <div className="flex items-start justify-between gap-4 mb-6">
              <div>
                <p className="text-xs uppercase tracking-widest text-[#D7E2EA]/60 mb-1">
                  {displayName} · {location}
                </p>
                <h2
                  id="contact-modal-title"
                  className="hero-heading text-2xl sm:text-4xl font-black uppercase tracking-tight leading-none"
                >
                  Let&apos;s Build Together
                </h2>
              </div>

              <button
                type="button"
                onClick={handleClose}
                aria-label="Close contact dialog"
                className="w-11 h-11 rounded-full border border-[#D7E2EA]/30 flex items-center justify-center text-[#D7E2EA] hover:bg-[#D7E2EA]/10 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 py-3 px-4 rounded-2xl border border-[#D7E2EA]/15 bg-[#141414] mb-6">
              <a
                href={`mailto:${contactEmail}`}
                className="flex items-center gap-3 min-w-0 hover:opacity-80 transition-opacity"
              >
                <Mail className="w-4 h-4 text-[#D7E2EA]/70 shrink-0" />
                <span className="text-sm font-light truncate">
                  {contactEmail}
                </span>
              </a>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyEmail}
                  className="flex items-center gap-1.5 text-xs uppercase tracking-wider px-3 py-1.5 rounded-full border border-[#D7E2EA]/30 hover:bg-[#D7E2EA]/10 transition-colors cursor-pointer whitespace-nowrap"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </>
                  )}
                </button>
                <a
                  href={githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 text-xs uppercase tracking-wider px-3 py-1.5 rounded-full border border-[#D7E2EA]/30 hover:bg-[#D7E2EA]/10 transition-colors whitespace-nowrap"
                >
                  <span>GitHub</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {receiptId ? (
              <div className="rounded-2xl border border-[#D7E2EA]/25 bg-[#141414] p-6 text-center flex flex-col items-center gap-3">
                <Check className="w-8 h-8 text-emerald-300" />
                <h3 className="text-lg font-medium uppercase tracking-wide">
                  Message Received
                </h3>
                <p className="text-sm font-light text-[#D7E2EA]/75">
                  Your message has been saved to Shiv&apos;s inbox (ID:{' '}
                  <span className="font-mono text-xs">{receiptId}</span>).
                </p>
                <button
                  type="button"
                  onClick={handleClose}
                  className="mt-2 rounded-full border-2 border-[#D7E2EA] px-8 py-2.5 text-xs uppercase tracking-widest hover:bg-[#D7E2EA]/10 transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <div className="hidden" aria-hidden="true">
                  <input
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                      Full Name *
                    </span>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Your name"
                      className="w-full rounded-2xl bg-[#141414] border border-[#D7E2EA]/20 px-4 py-3 text-sm text-[#D7E2EA] placeholder:text-[#D7E2EA]/35 focus:outline-none focus:border-[#D7E2EA]"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                      Email *
                    </span>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@domain.com"
                      className="w-full rounded-2xl bg-[#141414] border border-[#D7E2EA]/20 px-4 py-3 text-sm text-[#D7E2EA] placeholder:text-[#D7E2EA]/35 focus:outline-none focus:border-[#D7E2EA]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                      Phone (Optional)
                    </span>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 ..."
                      className="w-full rounded-2xl bg-[#141414] border border-[#D7E2EA]/20 px-4 py-3 text-sm text-[#D7E2EA] placeholder:text-[#D7E2EA]/35 focus:outline-none focus:border-[#D7E2EA]"
                    />
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                      Organization (Optional)
                    </span>
                    <input
                      type="text"
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                      placeholder="Company / Lab"
                      className="w-full rounded-2xl bg-[#141414] border border-[#D7E2EA]/20 px-4 py-3 text-sm text-[#D7E2EA] placeholder:text-[#D7E2EA]/35 focus:outline-none focus:border-[#D7E2EA]"
                    />
                  </label>
                </div>

                <label className="flex flex-col gap-1.5">
                  <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                    Subject (Optional)
                  </span>
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Topic"
                    className="w-full rounded-2xl bg-[#141414] border border-[#D7E2EA]/20 px-4 py-3 text-sm text-[#D7E2EA] placeholder:text-[#D7E2EA]/35 focus:outline-none focus:border-[#D7E2EA]"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                    Message *
                  </span>
                  <textarea
                    required
                    rows={4}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Share what you're building or would like to collaborate on..."
                    className="w-full rounded-2xl bg-[#141414] border border-[#D7E2EA]/20 px-4 py-3 text-sm text-[#D7E2EA] placeholder:text-[#D7E2EA]/35 focus:outline-none focus:border-[#D7E2EA] resize-none"
                  />
                </label>

                {errorMsg && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-red-400/35 bg-red-500/10 px-4 py-2.5 text-xs text-red-200"
                  >
                    {errorMsg}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-2 w-full rounded-full text-white font-medium uppercase tracking-widest py-3.5 px-8 text-sm flex items-center justify-center gap-2 cursor-pointer transition-transform duration-200 hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60"
                  style={{
                    background:
                      'linear-gradient(123deg, #18011F 7%, #B600A8 37%, #7621B0 72%, #BE4C00 100%)',
                    boxShadow:
                      '0px 4px 4px rgba(181, 1, 167, 0.25), 4px 4px 12px #7721B1 inset',
                    outline: '2px solid #FFFFFF',
                    outlineOffset: '-3px',
                  }}
                >
                  <Send className="w-4 h-4" />
                  <span>{submitting ? 'Sending...' : 'Send Message'}</span>
                </button>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

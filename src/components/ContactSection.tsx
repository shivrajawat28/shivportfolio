import { useState, type FormEvent } from 'react';
import { ArrowUpRight, Check, Copy, Mail, Send } from 'lucide-react';
import { FadeIn } from './FadeIn';
import { DEFAULT_PROFILE } from '../constants/portfolioDefaults';
import type { AboutContentDTO } from '../types/portfolio';

interface ContactSectionProps {
  about: AboutContentDTO | null;
  onNavigatePath?: (path: string) => void;
}

export function ContactSection({ about, onNavigatePath }: ContactSectionProps) {
  const [copied, setCopied] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [organization, setOrganization] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState(''); // spam honeypot

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{
    id: string;
    createdAt: number;
  } | null>(null);

  const displayName = about?.name || DEFAULT_PROFILE.name;
  const title = about?.professionalTitle || DEFAULT_PROFILE.title;
  const education = about?.education || DEFAULT_PROFILE.education;
  const college = about?.college || DEFAULT_PROFILE.college;
  const contactEmail = about?.email || DEFAULT_PROFILE.email;
  const githubUrl = about?.githubUrl || DEFAULT_PROFILE.githubUrl;
  const githubUsername = about?.githubUsername || DEFAULT_PROFILE.githubUsername;
  const linkedinUrl = about?.linkedinUrl || DEFAULT_PROFILE.linkedinUrl;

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
    setReceipt(null);

    if (fullName.trim().length < 2) {
      setErrorMsg('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    if (message.trim().length < 10) {
      setErrorMsg('Please write a message of at least 10 characters.');
      return;
    }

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

      const data = (await res.json()) as {
        id?: string;
        createdAt?: number;
        error?: string;
      };

      if (!res.ok || !data.id) {
        throw new Error(data.error || 'Could not send message. Please try again.');
      }

      setReceipt({ id: data.id, createdAt: data.createdAt || Date.now() });
      setFullName('');
      setEmail('');
      setPhone('');
      setOrganization('');
      setSubject('');
      setMessage('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Network error while sending message. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <footer
      id="contact"
      className="bg-[#0C0C0C] text-[#D7E2EA] px-5 sm:px-8 md:px-10 pt-16 sm:pt-24 pb-20 sm:pb-28 border-t border-[#D7E2EA]/10 relative z-30"
    >
      <div className="max-w-5xl mx-auto">
        <FadeIn delay={0} y={40}>
          <h2
            className="hero-heading font-black uppercase leading-[0.95] tracking-tight mb-10 sm:mb-14"
            style={{ fontSize: 'clamp(2.5rem, 8.5vw, 118px)' }}
          >
            LET&apos;S BUILD SOMETHING INTELLIGENT.
          </h2>
        </FadeIn>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 pb-14 border-b border-[#D7E2EA]/15 items-start">
          <FadeIn delay={0.1} y={24} className="lg:col-span-5 flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <p className="text-xl sm:text-2xl font-medium uppercase tracking-wide text-[#D7E2EA]">
                {displayName}
              </p>
              <p className="text-xs sm:text-sm uppercase tracking-widest text-[#D7E2EA]/70 font-light">
                {title}
              </p>
              <p className="text-sm text-[#D7E2EA]/60 font-light leading-relaxed mt-1">
                {education}
                <br />
                {college}
              </p>
            </div>

            <div className="flex flex-col gap-4 pt-2">
              <div className="flex flex-col gap-1.5">
                <span className="text-xs uppercase tracking-widest text-[#D7E2EA]/45 font-light">
                  Direct Email
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <a
                    href={`mailto:${contactEmail}`}
                    className="inline-flex items-center gap-2 text-sm sm:text-base text-[#D7E2EA] hover:opacity-75 transition-opacity"
                  >
                    <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{contactEmail}</span>
                  </a>
                  <button
                    type="button"
                    onClick={handleCopyEmail}
                    className="inline-flex items-center gap-1 text-xs uppercase tracking-wider px-3 py-1 rounded-full border border-[#D7E2EA]/25 text-[#D7E2EA]/80 hover:bg-[#D7E2EA]/10 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3 h-3" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        Copy
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-xs uppercase tracking-widest text-[#D7E2EA]/45 font-light">
                  GitHub
                </span>
                <a
                  href={githubUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm sm:text-base text-[#D7E2EA] hover:opacity-75 transition-opacity w-fit"
                >
                  <span>github.com/{githubUsername}</span>
                  <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </a>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-xs uppercase tracking-widest text-[#D7E2EA]/45 font-light">
                  LinkedIn
                </span>
                <a
                  href={linkedinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm sm:text-base text-[#D7E2EA] hover:opacity-75 transition-opacity w-fit"
                >
                  <span>linkedin.com/in/shiv-rajawat-aiml</span>
                  <ArrowUpRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </a>
              </div>
            </div>
          </FadeIn>

          <FadeIn delay={0.18} y={24} className="lg:col-span-7">
            <div className="rounded-[32px] border border-[#D7E2EA]/20 bg-[#111111] p-6 sm:p-8">
              <h3 className="text-lg sm:text-xl font-medium uppercase tracking-wide text-[#D7E2EA] mb-1">
                Send a Message
              </h3>
              <p className="text-xs sm:text-sm font-light text-[#D7E2EA]/55 mb-6">
                Messages are delivered directly to Shiv&apos;s private portfolio
                inbox.
              </p>

              {receipt ? (
                <div className="rounded-2xl border border-[#D7E2EA]/25 bg-[#0C0C0C] p-6 flex flex-col gap-3">
                  <div className="inline-flex items-center gap-2 text-emerald-300 text-sm font-medium uppercase tracking-wider">
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>Message Received</span>
                  </div>
                  <p className="text-sm font-light text-[#D7E2EA]/80 leading-relaxed">
                    Thank you for reaching out. Your message has been stored
                    with reference ID{' '}
                    <span className="font-mono text-xs text-[#D7E2EA]">
                      {receipt.id}
                    </span>
                    .
                  </p>
                  <button
                    type="button"
                    onClick={() => setReceipt(null)}
                    className="self-start mt-1 rounded-full border border-[#D7E2EA]/35 px-5 py-2 text-xs uppercase tracking-widest hover:bg-[#D7E2EA]/10 transition-colors cursor-pointer"
                  >
                    Send Another Message
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                  {/* Honeypot field hidden from human visitors */}
                  <div className="hidden" aria-hidden="true">
                    <label>
                      Website
                      <input
                        type="text"
                        tabIndex={-1}
                        autoComplete="off"
                        value={website}
                        onChange={(e) => setWebsite(e.target.value)}
                      />
                    </label>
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
                        placeholder="Your full name"
                        className="w-full rounded-2xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-3 text-sm text-[#D7E2EA] placeholder:text-[#D7E2EA]/35 focus:outline-none focus:border-[#D7E2EA]"
                      />
                    </label>

                    <label className="flex flex-col gap-1.5">
                      <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                        Email Address *
                      </span>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@company.com"
                        className="w-full rounded-2xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-3 text-sm text-[#D7E2EA] placeholder:text-[#D7E2EA]/35 focus:outline-none focus:border-[#D7E2EA]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="flex flex-col gap-1.5">
                      <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                        Phone Number (Optional)
                      </span>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 ..."
                        className="w-full rounded-2xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-3 text-sm text-[#D7E2EA] placeholder:text-[#D7E2EA]/35 focus:outline-none focus:border-[#D7E2EA]"
                      />
                    </label>

                    <label className="flex flex-col gap-1.5">
                      <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/70">
                        Company / Organization (Optional)
                      </span>
                      <input
                        type="text"
                        value={organization}
                        onChange={(e) => setOrganization(e.target.value)}
                        placeholder="Organization name"
                        className="w-full rounded-2xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-3 text-sm text-[#D7E2EA] placeholder:text-[#D7E2EA]/35 focus:outline-none focus:border-[#D7E2EA]"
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
                      placeholder="AI Engineering Role / Collaboration"
                      className="w-full rounded-2xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-3 text-sm text-[#D7E2EA] placeholder:text-[#D7E2EA]/35 focus:outline-none focus:border-[#D7E2EA]"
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
                      placeholder="Tell me about the opportunity, project, or idea..."
                      className="w-full rounded-2xl bg-[#0C0C0C] border border-[#D7E2EA]/20 px-4 py-3 text-sm text-[#D7E2EA] placeholder:text-[#D7E2EA]/35 focus:outline-none focus:border-[#D7E2EA] resize-none"
                    />
                  </label>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="rounded-2xl border border-red-400/35 bg-red-500/10 px-4 py-3 text-xs sm:text-sm text-red-200"
                    >
                      {errorMsg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="mt-1 w-full rounded-full text-white font-medium uppercase tracking-widest py-3.5 px-8 text-sm flex items-center justify-center gap-2 cursor-pointer transition-transform duration-200 hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed"
                    style={{
                      background:
                        'linear-gradient(123deg, #18011F 7%, #B600A8 37%, #7621B0 72%, #BE4C00 100%)',
                      boxShadow:
                        '0px 4px 4px rgba(181, 1, 167, 0.25), 4px 4px 12px #7721B1 inset',
                      outline: '2px solid #FFFFFF',
                      outlineOffset: '-3px',
                    }}
                  >
                    <Send className="w-4 h-4" aria-hidden="true" />
                    <span>{submitting ? 'Sending...' : 'Send Message'}</span>
                  </button>
                </form>
              )}
            </div>
          </FadeIn>
        </div>

        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs uppercase tracking-widest text-[#D7E2EA]/40 font-light">
          <span>{displayName} — Applied AI Engineer</span>
          <div className="flex items-center gap-4">
            <a
              href="/projects"
              onClick={(e) => {
                if (
                  !onNavigatePath ||
                  e.metaKey ||
                  e.ctrlKey ||
                  e.shiftKey ||
                  e.altKey ||
                  e.button !== 0
                ) {
                  return;
                }
                e.preventDefault();
                onNavigatePath('/projects');
              }}
              className="hover:text-[#D7E2EA]/80 transition-colors"
            >
              Projects
            </a>
            <span aria-hidden="true">·</span>
            <a
              href={githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#D7E2EA]/80 transition-colors"
            >
              GitHub
            </a>
            <span aria-hidden="true">·</span>
            <a
              href={linkedinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#D7E2EA]/80 transition-colors"
            >
              LinkedIn
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

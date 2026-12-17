import { useEffect, useState } from 'react';
import { ArrowUpRight, GitBranch } from 'lucide-react';
import { FadeIn } from './FadeIn';
import { LiveProjectButton } from './LiveProjectButton';
import { DEFAULT_PROFILE } from '../constants/portfolioDefaults';
import type { AboutContentDTO, PublicGitHubRepoDTO } from '../types/portfolio';

interface GitHubSectionProps {
  about: AboutContentDTO | null;
  refreshKey?: number;
}

export function GitHubSection({ about, refreshKey = 0 }: GitHubSectionProps) {
  const [repos, setRepos] = useState<PublicGitHubRepoDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchFailed, setFetchFailed] = useState(false);

  const profileUrl = about?.githubUrl || DEFAULT_PROFILE.githubUrl;
  const username = about?.githubUsername || DEFAULT_PROFILE.githubUsername;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFetchFailed(false);

    const loadRepos = async () => {
      try {
        const res = await fetch('/api/github/repos', {
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error('Failed to load curated GitHub repositories');
        }
        const payload = (await res.json()) as {
          source: string;
          repos: PublicGitHubRepoDTO[];
        };

        if (Array.isArray(payload.repos)) {
          setRepos(payload.repos);
        } else {
          setRepos([]);
        }
      } catch {
        if (!controller.signal.aborted) {
          setFetchFailed(true);
          setRepos([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    loadRepos();
    return () => controller.abort();
  }, [username, refreshKey]);

  return (
    <section
      id="build-log"
      className="bg-[#0C0C0C] text-[#D7E2EA] rounded-t-[40px] sm:rounded-t-[50px] md:rounded-t-[60px] -mt-10 sm:-mt-12 md:-mt-14 relative z-30 px-5 sm:px-8 md:px-10 pt-20 sm:pt-24 md:pt-32 pb-20 sm:pb-24"
    >
      <div className="max-w-5xl mx-auto">
        <FadeIn delay={0} y={40}>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 mb-14 sm:mb-16">
            <div>
              <p className="text-xs sm:text-sm uppercase tracking-widest text-[#D7E2EA]/55 font-light mb-2">
                Open Source &amp; Build Log · @{username}
              </p>
              <h2
                className="hero-heading font-black uppercase leading-none tracking-tight"
                style={{ fontSize: 'clamp(2.5rem, 8vw, 110px)' }}
              >
                GITHUB
              </h2>
            </div>

            <LiveProjectButton href={profileUrl} label="Visit GitHub" />
          </div>
        </FadeIn>

        {loading && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[0, 1, 2, 3].map((item) => (
              <div
                key={item}
                className="rounded-[28px] border border-[#D7E2EA]/15 bg-[#121212] p-6 animate-pulse h-36"
              />
            ))}
          </div>
        )}

        {!loading && repos.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
            {repos.map((repo, idx) => (
              <FadeIn key={repo.id} delay={idx * 0.08} y={24}>
                <a
                  href={repo.html_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group flex flex-col justify-between gap-4 rounded-[28px] border border-[#D7E2EA]/20 bg-[#0C0C0C] p-6 hover:border-[#D7E2EA]/60 transition-colors duration-200 h-full"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3 mb-2">
                      <span className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-[#D7E2EA]/55 font-light">
                        <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{repo.language || 'Repository'}</span>
                        {repo.isFeatured && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Featured</span>
                          </>
                        )}
                      </span>
                      <ArrowUpRight
                        className="w-4 h-4 text-[#D7E2EA]/50 group-hover:text-[#D7E2EA] transition-colors"
                        aria-hidden="true"
                      />
                    </div>
                    <h3 className="text-lg sm:text-xl font-medium uppercase tracking-wide text-[#D7E2EA] mb-2">
                      {repo.name}
                    </h3>
                    <p className="text-sm font-light text-[#D7E2EA]/65 leading-relaxed">
                      {repo.description ||
                        'Public repository on GitHub — view source code and commit history.'}
                    </p>
                  </div>

                  <span className="text-xs uppercase tracking-widest text-[#D7E2EA]/50 font-light">
                    Updated {new Date(repo.updated_at).toLocaleDateString()}
                  </span>
                </a>
              </FadeIn>
            ))}
          </div>
        )}

        {!loading && repos.length === 0 && (
          <FadeIn delay={0.05} y={20}>
            <div className="rounded-[28px] border border-[#D7E2EA]/20 bg-[#0C0C0C] p-8 sm:p-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div>
                <p className="text-base sm:text-lg font-medium uppercase tracking-wide text-[#D7E2EA] mb-1.5">
                  {fetchFailed
                    ? 'GitHub Showcase Temporarily Unavailable'
                    : 'No Repositories Currently Showcased'}
                </p>
                <p className="text-sm font-light text-[#D7E2EA]/60 leading-relaxed max-w-xl">
                  {fetchFailed
                    ? `Unable to load curated repositories right now. Explore all public repositories directly on @${username}.`
                    : `Selected open-source repositories from @${username} will appear here once published.`}
                </p>
              </div>
              <a
                href={profileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 text-xs uppercase tracking-widest text-[#D7E2EA]/80 hover:text-[#D7E2EA] transition-colors shrink-0"
              >
                <span>github.com/{username}</span>
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </a>
            </div>
          </FadeIn>
        )}
      </div>
    </section>
  );
}

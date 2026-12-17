import { ArrowLeft, ArrowUpRight } from 'lucide-react';

interface NotFoundPageProps {
  onNavigatePath: (path: string) => void;
}

export function NotFoundPage({ onNavigatePath }: NotFoundPageProps) {
  const handleLinkClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    path: string
  ) => {
    if (
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      e.button !== 0
    ) {
      return;
    }
    e.preventDefault();
    onNavigatePath(path);
  };

  return (
    <div className="min-h-screen bg-[#0C0C0C] text-[#D7E2EA] flex flex-col justify-between px-5 sm:px-8 md:px-10 py-10">
      <header className="flex items-center justify-between">
        <a
          href="/"
          onClick={(e) => handleLinkClick(e, '/')}
          className="text-[#D7E2EA] font-medium uppercase tracking-wider text-sm sm:text-base hover:opacity-75 transition-opacity"
        >
          Shiv Rajawat
        </a>
        <span className="text-xs uppercase tracking-widest text-[#D7E2EA]/45">
          HTTP 404
        </span>
      </header>

      <main className="max-w-3xl mx-auto text-center py-16">
        <p className="text-xs uppercase tracking-[0.25em] text-[#D7E2EA]/50 mb-4">
          Page Not Found
        </p>
        <h1
          className="hero-heading font-black uppercase leading-none tracking-tight mb-6"
          style={{ fontSize: 'clamp(4rem, 16vw, 150px)' }}
        >
          404
        </h1>
        <p className="text-sm sm:text-base font-light text-[#D7E2EA]/75 max-w-lg mx-auto mb-10 leading-relaxed">
          The page you requested does not exist or may have moved. Explore the
          main portfolio or browse published Applied AI &amp; Machine Learning
          projects below.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-4">
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="rounded-full border-2 border-[#D7E2EA] px-6 py-3 text-xs sm:text-sm uppercase tracking-widest font-medium text-[#D7E2EA] hover:bg-[#D7E2EA]/10 transition-colors inline-flex items-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Return Home</span>
          </a>

          <a
            href="/projects"
            onClick={(e) => handleLinkClick(e, '/projects')}
            className="rounded-full border border-[#D7E2EA]/35 px-6 py-3 text-xs sm:text-sm uppercase tracking-widest font-medium text-[#D7E2EA]/85 hover:border-[#D7E2EA] transition-colors inline-flex items-center gap-2"
          >
            <span>Browse Projects</span>
            <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
          </a>
        </div>
      </main>

      <footer className="text-center text-xs uppercase tracking-widest text-[#D7E2EA]/40">
        Shiv Rajawat — Applied AI Engineer
      </footer>
    </div>
  );
}

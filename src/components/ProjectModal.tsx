import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowUpRight, ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { PublicProjectDTO } from '../types/portfolio';
import { ResilientImage } from './ResilientImage';

interface ProjectModalProps {
  project: PublicProjectDTO | null;
  initialImageIndex?: number;
  onClose: () => void;
  onInquire: (projectName: string) => void;
}

export function ProjectModal({
  project,
  initialImageIndex = 0,
  onClose,
  onInquire,
}: ProjectModalProps) {
  const [activeIndex, setActiveIndex] = useState(initialImageIndex);

  const visuals = project
    ? [
        ...project.screenshots.map((s) => ({
          src: s.imageUrl,
          caption: s.caption,
        })),
        { src: project.coverImageUrl, caption: `${project.title} — Cover` },
      ]
    : [];

  useEffect(() => {
    const safeIdx =
      visuals.length > 0
        ? Math.min(initialImageIndex, visuals.length - 1)
        : 0;
    setActiveIndex(safeIdx);
  }, [project, initialImageIndex, visuals.length]);

  useEffect(() => {
    if (!project || visuals.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') {
        setActiveIndex((prev) => (prev + 1) % visuals.length);
      }
      if (e.key === 'ArrowLeft') {
        setActiveIndex((prev) => (prev - 1 + visuals.length) % visuals.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [project, onClose, visuals.length]);

  return (
    <AnimatePresence>
      {project && visuals.length > 0 && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="project-modal-title"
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
            className="w-full max-w-4xl rounded-[36px] border-2 border-[#D7E2EA]/40 bg-[#0C0C0C] p-5 sm:p-8 text-[#D7E2EA]"
          >
            <div className="flex items-start justify-between gap-4 mb-6">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-widest text-[#D7E2EA]/60 mb-1">
                  <span>{project.categoryLabel || project.category}</span>
                  {project.statusLabel && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{project.statusLabel}</span>
                    </>
                  )}
                  {project.projectDate && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{project.projectDate}</span>
                    </>
                  )}
                </div>
                <h2
                  id="project-modal-title"
                  className="text-2xl sm:text-4xl font-black uppercase tracking-tight leading-none text-[#D7E2EA]"
                >
                  {project.title}
                </h2>
                {project.fullName && (
                  <p className="text-sm text-[#D7E2EA]/75 mt-2">
                    {project.fullName}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close project preview"
                className="w-11 h-11 rounded-full border border-[#D7E2EA]/30 flex items-center justify-center text-[#D7E2EA] hover:bg-[#D7E2EA]/10 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative rounded-[28px] overflow-hidden bg-[#141414] aspect-[16/9] mb-4">
              <ResilientImage
                src={visuals[activeIndex]?.src || project.coverImageUrl}
                alt={visuals[activeIndex]?.caption || project.title}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 px-5 py-3 bg-gradient-to-t from-black/85 via-black/40 to-transparent">
                <span className="text-xs uppercase tracking-wider text-[#D7E2EA]/85">
                  {visuals[activeIndex]?.caption || project.title}
                </span>
              </div>

              {visuals.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveIndex(
                        (prev) => (prev - 1 + visuals.length) % visuals.length
                      )
                    }
                    aria-label="Previous visual"
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 border border-[#D7E2EA]/30 flex items-center justify-center text-[#D7E2EA] hover:bg-black/80 transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setActiveIndex((prev) => (prev + 1) % visuals.length)
                    }
                    aria-label="Next visual"
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-black/60 border border-[#D7E2EA]/30 flex items-center justify-center text-[#D7E2EA] hover:bg-black/80 transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            {visuals.length > 1 && (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 mb-6">
                {visuals.map((visual, idx) => (
                  <button
                    key={`${project.id}-vis-${idx}`}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    aria-label={`Select visual ${idx + 1}`}
                    className={`rounded-2xl overflow-hidden aspect-[16/9] cursor-pointer border-2 transition-opacity ${
                      idx === activeIndex
                        ? 'border-[#D7E2EA] opacity-100'
                        : 'border-transparent opacity-55 hover:opacity-85'
                    }`}
                  >
                    <ResilientImage
                      src={visual.src}
                      alt={visual.caption}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 pt-4 border-t border-[#D7E2EA]/15">
              <div className="flex flex-col gap-2 max-w-xl">
                <p className="text-sm sm:text-base font-light text-[#D7E2EA]/80 leading-relaxed">
                  {project.fullDescription || project.shortDescription}
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-wider text-[#D7E2EA]/55">
                  {project.technologies.map((item, idx) => (
                    <span key={item} className="flex items-center gap-2">
                      {idx > 0 && <span aria-hidden="true">·</span>}
                      <span>{item}</span>
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                {project.liveUrl && (
                  <a
                    href={project.liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full border-2 border-[#D7E2EA] text-[#D7E2EA] font-medium uppercase tracking-widest px-6 py-3 text-xs sm:text-sm inline-flex items-center gap-2 hover:bg-[#D7E2EA]/10 transition-colors whitespace-nowrap"
                  >
                    <span>Live Project</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </a>
                )}
                {project.githubUrl && (
                  <a
                    href={project.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full border-2 border-[#D7E2EA] text-[#D7E2EA] font-medium uppercase tracking-widest px-6 py-3 text-xs sm:text-sm inline-flex items-center gap-2 hover:bg-[#D7E2EA]/10 transition-colors whitespace-nowrap"
                  >
                    <span>GitHub</span>
                    <ArrowUpRight className="w-4 h-4" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const name = project.title;
                    onClose();
                    onInquire(name);
                  }}
                  className="rounded-full border-2 border-[#D7E2EA] text-[#D7E2EA] font-medium uppercase tracking-widest px-6 py-3 text-xs sm:text-sm inline-flex items-center gap-2 hover:bg-[#D7E2EA]/10 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Discuss Project</span>
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

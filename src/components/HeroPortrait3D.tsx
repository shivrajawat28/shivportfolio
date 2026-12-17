import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { ResilientImage } from './ResilientImage';

interface HeroPortrait3DProps {
  src: string;
  alt: string;
}

/**
 * Renders the hero portrait with a layered 2.5D depth effect:
 * - Background volumetric atmospheric rim layer (counter-parallax)
 * - Midground subject portrait preserving 100% authentic facial identity with feathered edge blending
 * - Foreground dynamic specular highlight & grounding #0C0C0C vignette shadow
 * - Mouse-responsive 3D perspective tilt
 */
export function HeroPortrait3D({ src, alt }: HeroPortrait3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useReducedMotion();
  const [tilt, setTilt] = useState({ rotateX: 0, rotateY: 0, px: 0, py: 0, lightX: 50, lightY: 30 });

  useEffect(() => {
    if (prefersReducedMotion) return;

    const handleMouseMove = (e: MouseEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const nx = (e.clientX - (rect.left + rect.width / 2)) / (window.innerWidth / 2);
      const ny = (e.clientY - (rect.top + rect.height / 2)) / (window.innerHeight / 2);

      const clampedX = Math.max(-1, Math.min(1, nx));
      const clampedY = Math.max(-1, Math.min(1, ny));

      setTilt({
        rotateY: clampedX * 7,
        rotateX: -clampedY * 5,
        px: clampedX * 14,
        py: clampedY * 10,
        lightX: 50 + clampedX * 28,
        lightY: 32 + clampedY * 22,
      });
    };

    const handleMouseLeave = () => {
      setTilt({ rotateX: 0, rotateY: 0, px: 0, py: 0, lightX: 50, lightY: 30 });
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    document.addEventListener('mouseleave', handleMouseLeave);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseleave', handleMouseLeave);
    };
  }, [prefersReducedMotion]);

  return (
    <div
      ref={containerRef}
      className="relative w-full aspect-[3/4] sm:aspect-[4/5]"
      style={{ perspective: '1100px' }}
    >
      {/* Background atmospheric depth & rim-light aura (counter-parallax) */}
      <div
        aria-hidden="true"
        className="absolute inset-x-4 top-6 bottom-4 rounded-[48px] pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 34%, rgba(187, 204, 215, 0.24) 0%, rgba(100, 105, 115, 0.12) 42%, rgba(12, 12, 12, 0) 76%)',
          filter: 'blur(26px)',
          transform: `translate3d(${-tilt.px * 0.85}px, ${-tilt.py * 0.85}px, -40px)`,
          transition: 'transform 0.35s cubic-bezier(0.16, 1, 0.3, 1)',
          willChange: 'transform',
        }}
      />

      {/* Midground 2.5D subject plane with natural edge feathering into #0C0C0C */}
      <div
        className="relative w-full h-full overflow-hidden rounded-t-[44px] sm:rounded-t-[56px]"
        style={{
          transform: `rotateX(${tilt.rotateX}deg) rotateY(${tilt.rotateY}deg) translate3d(${tilt.px * 0.45}px, ${tilt.py * 0.45}px, 18px)`,
          transformStyle: 'preserve-3d',
          transition: 'transform 0.35s cubic-bezier(0.16, 1, 0.3, 1)',
          willChange: 'transform',
          boxShadow: '0 28px 65px -20px rgba(0, 0, 0, 0.9)',
        }}
      >
        <ResilientImage
          src={src}
          alt={alt}
          loading="eager"
          decoding="sync"
          fetchPriority="high"
          width={1024}
          height={1536}
          sizes="(max-width: 640px) 280px, (max-width: 768px) 360px, (max-width: 1024px) 440px, 520px"
          className="w-full h-full object-cover object-top block select-none scale-[1.03]"
          style={{
            filter: 'contrast(1.06) brightness(0.96) saturate(0.92)',
            maskImage:
              'radial-gradient(ellipse 84% 88% at 50% 42%, #000 58%, rgba(0,0,0,0.6) 78%, transparent 98%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 84% 88% at 50% 42%, #000 58%, rgba(0,0,0,0.6) 78%, transparent 98%)',
          }}
        />

        {/* Foreground dynamic cinematic lighting & rim sheen */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background: `radial-gradient(circle at ${tilt.lightX}% ${tilt.lightY}%, rgba(215, 226, 234, 0.16) 0%, rgba(118, 33, 176, 0.06) 35%, rgba(12, 12, 12, 0.48) 85%)`,
            mixBlendMode: 'screen',
          }}
        />

        {/* Atmospheric bottom & edge vignette blending portrait into #0C0C0C */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(180deg, rgba(12,12,12,0.18) 0%, rgba(12,12,12,0) 24%, rgba(12,12,12,0) 62%, rgba(12,12,12,0.92) 94%, #0C0C0C 100%)',
          }}
        />
      </div>
    </div>
  );
}

import { useEffect, useState, type CSSProperties } from 'react';
import { Layers } from 'lucide-react';

interface ResilientImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackClassName?: string;
  loading?: 'lazy' | 'eager';
  decoding?: 'sync' | 'async' | 'auto';
  fetchPriority?: 'high' | 'low' | 'auto';
  width?: number;
  height?: number;
  sizes?: string;
  draggable?: boolean;
  style?: CSSProperties;
}

function getBundledWebpVariant(cleanSrc: string): string | null {
  if (cleanSrc === '/assets/aistudio/instapfp_8f4f4c4e.png') {
    return '/assets/aistudio/instapfp_8f4f4c4e.webp';
  }
  if (
    cleanSrc.startsWith('/src/assets/images/') &&
    cleanSrc.toLowerCase().endsWith('.jpg')
  ) {
    return cleanSrc.replace(/\.jpg$/i, '.webp');
  }
  return null;
}

export function ResilientImage({
  src,
  alt,
  className = '',
  fallbackClassName = '',
  loading,
  decoding = 'async',
  fetchPriority,
  width,
  height,
  sizes,
  draggable = false,
  style,
}: ResilientImageProps) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  const cleanSrc = typeof src === 'string' ? src.trim() : '';

  if (!cleanSrc || hasError) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#16181D] via-[#101216] to-[#0C0C0C] text-[#D7E2EA]/60 border border-[#D7E2EA]/10 ${fallbackClassName || className}`}
      >
        <Layers className="w-6 h-6 opacity-60" aria-hidden="true" />
        <span className="text-xs uppercase tracking-widest text-center px-4">
          {alt}
        </span>
      </div>
    );
  }

  const webpVariant = getBundledWebpVariant(cleanSrc);
  const imgElement = (
    <img
      src={cleanSrc}
      alt={alt}
      loading={loading}
      decoding={decoding}
      fetchPriority={fetchPriority}
      width={width}
      height={height}
      sizes={sizes}
      draggable={draggable}
      style={style}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );

  if (webpVariant) {
    const webpSrcSet =
      cleanSrc === '/assets/aistudio/instapfp_8f4f4c4e.png'
        ? '/assets/aistudio/instapfp_8f4f4c4e-520.webp 520w, /assets/aistudio/instapfp_8f4f4c4e.webp 800w'
        : webpVariant;
    return (
      <picture className="block w-full h-full">
        <source
          srcSet={webpSrcSet}
          sizes={sizes || '(max-width: 640px) 420px, 800px'}
          type="image/webp"
        />
        {imgElement}
      </picture>
    );
  }

  return imgElement;
}

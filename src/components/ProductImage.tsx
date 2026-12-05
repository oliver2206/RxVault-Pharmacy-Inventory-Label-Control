import { useEffect, useState } from 'react';
import { Pill } from 'lucide-react';

interface ProductImageProps {
  src?: string;
  alt: string;
  title?: string;
  subtitle?: string;
  className?: string;
  imgClassName?: string;
}

export function ProductImage({
  src,
  alt,
  title,
  subtitle,
  className = '',
  imgClassName = 'w-full h-full object-cover',
}: ProductImageProps) {
  const [hasError, setHasError] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setHasError(false);
    setLoaded(false);
  }, [src]);

  if (!src || hasError) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-slate-100 text-slate-500 border border-slate-200 select-none ${className}`}
      >
        <Pill className="w-5 h-5 text-teal-700 mb-1.5" strokeWidth={1.75} />
        {title && (
          <span className="text-xs font-medium text-slate-700 px-2 text-center truncate max-w-full">
            {title}
          </span>
        )}
        {subtitle && (
          <span className="text-[11px] font-mono text-slate-500 px-2 text-center truncate max-w-full">
            {subtitle}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-slate-100 ${className}`}>
      {!loaded && <div className="absolute inset-0 bg-slate-100" aria-hidden="true" />}
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        onLoad={() => setLoaded(true)}
        onError={() => setHasError(true)}
        className={`${imgClassName} transition-opacity duration-200 ${loaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </div>
  );
}

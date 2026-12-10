import { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { resolveReportImageUrl } from '../lib/firestoreService';

interface ReportImageProps {
  imageUrl: string;
  mediaId: string;
  alt: string;
  className?: string;
}

export function ReportImage({ imageUrl, mediaId, alt, className = '' }: ReportImageProps) {
  const [resolvedUrl, setResolvedUrl] = useState<string>(() =>
    imageUrl && !imageUrl.startsWith('media://') ? imageUrl : ''
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);
    if (!imageUrl) {
      setResolvedUrl('');
      return;
    }
    if (!imageUrl.startsWith('media://')) {
      setResolvedUrl(imageUrl);
      return;
    }
    resolveReportImageUrl(imageUrl, mediaId)
      .then((url) => {
        if (active) setResolvedUrl(url);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [imageUrl, mediaId]);

  if (!resolvedUrl || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-slate-100 text-slate-400 border border-slate-200 ${className}`}
        aria-label={alt}
      >
        <Package className="w-7 h-7 mb-1.5 text-slate-400" />
        <span className="text-xs font-medium text-slate-500 px-2 text-center truncate max-w-full">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={resolvedUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}

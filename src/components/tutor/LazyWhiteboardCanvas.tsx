import React, { Suspense, lazy } from 'react';
import { PenTool } from 'lucide-react';
import type { WhiteboardCanvasProps } from './whiteboardUtils';

const WhiteboardCanvasImpl = lazy(() =>
  import('./WhiteboardCanvas').then((m) => ({ default: m.WhiteboardCanvas })),
);

export const LazyWhiteboardCanvas: React.FC<WhiteboardCanvasProps> = (props) => {
  const isArabic = props.isArabic;
  const fallbackHeight = props.compact ? 200 : 300;
  return (
    <Suspense
      fallback={
        <div
          className="tutor-chunk-skeleton"
          dir={isArabic ? 'rtl' : 'ltr'}
          style={{ minHeight: fallbackHeight }}
          role="status"
          aria-live="polite"
        >
          <PenTool size={20} style={{ color: 'var(--primary)', opacity: 0.7 }} />
          <span className="small muted">
            {isArabic ? 'جارٍ تحميل السبورة...' : 'Loading whiteboard...'}
          </span>
        </div>
      }
    >
      <WhiteboardCanvasImpl {...props} />
    </Suspense>
  );
};

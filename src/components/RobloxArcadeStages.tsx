import React, { Suspense, lazy } from 'react';
import { RobloxModeId, RobloxStageProps } from './arcade/roblox/robloxTypes';

export type { RobloxModeId };

const RobloxObbyStage = lazy(() =>
  import('./arcade/roblox/RobloxObbyStage').then((m) => ({ default: m.RobloxObbyStage }))
);
const RobloxMm2Stage = lazy(() =>
  import('./arcade/roblox/RobloxMm2Stage').then((m) => ({ default: m.RobloxMm2Stage }))
);
const RobloxDoorsStage = lazy(() =>
  import('./arcade/roblox/RobloxDoorsStage').then((m) => ({ default: m.RobloxDoorsStage }))
);

const RobloxLoadingFallback: React.FC<{ isArabic?: boolean }> = ({ isArabic }) => (
  <div
    className="card tutor-chunk-skeleton"
    style={{ minHeight: 240, padding: 28 }}
    role="status"
    aria-live="polite"
  >
    <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
      {isArabic ? 'جارٍ تحميل العالم...' : 'Loading world...'}
    </span>
  </div>
);

export const RobloxArcadeStage: React.FC<RobloxStageProps> = ({ mode, ...rest }) => {
  return (
    <Suspense fallback={<RobloxLoadingFallback isArabic={rest.isArabic} />}>
      {mode === 'ROBLOX_OBBY' ? (
        <RobloxObbyStage {...rest} />
      ) : mode === 'ROBLOX_MM2' ? (
        <RobloxMm2Stage {...rest} />
      ) : (
        <RobloxDoorsStage {...rest} />
      )}
    </Suspense>
  );
};

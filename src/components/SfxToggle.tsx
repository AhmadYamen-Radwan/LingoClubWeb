import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';

interface SfxToggleProps {
  testId?: string;
  announceChanges?: boolean;
}

export const SfxToggle: React.FC<SfxToggleProps> = ({
  testId = 'sfx-mute-toggle',
  announceChanges = true,
}) => {
  const { sfx, toggleSfxMuted, tr } = useApp();
  const [announcement, setAnnouncement] = useState('');
  const prevMutedRef = useRef<boolean>(sfx.muted);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      prevMutedRef.current = sfx.muted;
      return;
    }
    if (announceChanges && prevMutedRef.current !== sfx.muted) {
      prevMutedRef.current = sfx.muted;
      setAnnouncement(
        sfx.muted
          ? tr('Sound effects muted.', 'انكتمت المؤثّرات الصوتية.')
          : tr('Sound effects enabled.', 'اشتغلت المؤثّرات الصوتية.')
      );
    } else {
      prevMutedRef.current = sfx.muted;
    }
  }, [announceChanges, sfx.muted, tr]);

  const descriptiveLabel = sfx.muted
    ? tr('Sound effects are muted. Enable game sound effects', 'الصوت مكتوم. كبوس لتشغّل مؤثّرات اللعبة')
    : tr('Sound effects are enabled. Mute game sound effects', 'الصوت شغّال. كبوس لتكتم مؤثّرات اللعبة');
  const tooltipLabel = sfx.muted
    ? tr('Sound effects OFF (click to enable)', 'المؤثّرات مطفيّة (كبوس للتشغيل)')
    : tr('Sound effects ON (click to mute)', 'المؤثّرات شغّالة (كبوس للكتم)');

  return (
    <>
      <button
        type="button"
        className={`sfx-toggle-btn ${sfx.muted ? 'is-muted' : 'is-active'}`}
        data-testid={testId}
        aria-label={descriptiveLabel}
        aria-pressed={!sfx.muted}
        title={tooltipLabel}
        onClick={toggleSfxMuted}
      >
        <span aria-hidden="true">{sfx.muted ? '🔇' : '🔊'}</span>
        <span className="sfx-toggle-label">
          {sfx.muted ? tr('Muted', 'مكتوم') : tr('SFX On', 'الصوت شغّال')}
        </span>
      </button>
      {announceChanges ? (
        <span className="sr-only" aria-live="polite" aria-atomic="true">
          {announcement}
        </span>
      ) : null}
    </>
  );
};

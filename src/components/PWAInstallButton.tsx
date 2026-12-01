import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'chip';
  testId?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  testId = 'pwa-install-btn',
}) => {
  const { uiStrings, isArabic, sfx } = useApp();
  const { canInstall, hasNativePrompt, isIosSafari, promptInstall } = usePWAInstall();
  const [showIosModal, setShowIosModal] = useState(false);

  if (!canInstall) return null;

  const pwa = uiStrings.pwa;

  const handleClick = async () => {
    sfx.playClick();
    if (hasNativePrompt) {
      await promptInstall();
      return;
    }
    if (isIosSafari) {
      setShowIosModal(true);
    }
  };

  return (
    <>
      <button
        type="button"
        className={`${variant === 'chip' ? 'chip' : 'pwa-install-btn'} ${isArabic ? 'arabic-text' : ''}`}
        data-testid={testId}
        aria-label={pwa.installAria}
        onClick={() => void handleClick()}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3v12" />
          <path d="m7 10 5 5 5-5" />
          <path d="M5 20h14" />
        </svg>
        <span>{pwa.installBtn}</span>
      </button>

      {showIosModal ? (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={pwa.iosTitle}
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowIosModal(false);
          }}
        >
          <div className={`modal-panel stack-md ${isArabic ? 'arabic-text' : ''}`} style={{ maxWidth: 420 }}>
            <div className="row-between">
              <h2 className="section-title" style={{ margin: 0 }}>
                {pwa.iosTitle}
              </h2>
              <button
                type="button"
                className="btn-icon"
                style={{ width: 34, height: 34, minWidth: 34 }}
                onClick={() => setShowIosModal(false)}
                aria-label={pwa.gotItBtn}
              >
                ✕
              </button>
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              {pwa.iosSubtitle}
            </p>
            <ol className="stack-xs" style={{ margin: 0, paddingInlineStart: 20 }}>
              {pwa.iosSteps.map((step, idx) => (
                <li key={idx} className="small">
                  {step}
                </li>
              ))}
            </ol>
            <button
              type="button"
              className="btn btn-primary btn-full"
              onClick={() => setShowIosModal(false)}
            >
              {pwa.gotItBtn}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
};

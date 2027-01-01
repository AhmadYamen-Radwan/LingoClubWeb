import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  Maximize2,
  Minimize2,
  QrCode,
  Radio,
  X,
} from 'lucide-react';
import { buildChamberInviteUrl, normalizeJoinCode } from '../../utils/tutorChamber';
import { getTutorCopy } from './tutorCopy';

export interface ChamberQrModalProps {
  chamberTitle: string;
  joinCode: string;
  isArabic: boolean;
  liveSessionTitle?: string;
  onClose: () => void;
  toast?: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}

export const ChamberQrModal: React.FC<ChamberQrModalProps> = ({
  chamberTitle,
  joinCode,
  isArabic,
  liveSessionTitle,
  onClose,
  toast,
}) => {
  const copy = getTutorCopy(isArabic);
  const cleanCode = useMemo(() => normalizeJoinCode(joinCode), [joinCode]);
  const inviteUrl = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return buildChamberInviteUrl(origin, cleanCode);
  }, [cleanCode]);

  const [previewDataUrl, setPreviewDataUrl] = useState<string>('');
  const [downloadDataUrl, setDownloadDataUrl] = useState<string>('');
  const [generating, setGenerating] = useState<boolean>(true);
  const [genError, setGenError] = useState<string>('');
  const [projectorMode, setProjectorMode] = useState<boolean>(false);
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (projectorMode) {
          setProjectorMode(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, projectorMode]);

  useEffect(() => {
    let active = true;
    if (!inviteUrl) {
      setPreviewDataUrl('');
      setDownloadDataUrl('');
      setGenerating(false);
      setGenError(isArabic ? 'رمز القاعة غير صالح لتوليد رمز QR.' : 'Invalid chamber join code for QR generation.');
      return;
    }

    setGenerating(true);
    setGenError('');

    const qrBaseOptions = {
      errorCorrectionLevel: 'M' as const,
      margin: 2,
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    };

    Promise.all([
      QRCode.toDataURL(inviteUrl, { ...qrBaseOptions, width: 420 }),
      QRCode.toDataURL(inviteUrl, { ...qrBaseOptions, width: 1024, margin: 3 }),
    ])
      .then(([previewUrl, hiResUrl]) => {
        if (!active) return;
        setPreviewDataUrl(previewUrl);
        setDownloadDataUrl(hiResUrl);
        setGenerating(false);
      })
      .catch(() => {
        if (!active) return;
        setGenError(
          isArabic ? 'تعذّر توليد رمز QR الآن. يمكنك نسخ الرابط أو الرمز.' : 'Could not generate QR code right now. Use the code or link below.',
        );
        setGenerating(false);
      });

    return () => {
      active = false;
    };
  }, [inviteUrl, isArabic]);

  const handleCopy = async (kind: 'code' | 'link') => {
    const text = kind === 'code' ? cleanCode : inviteUrl;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(kind);
      toast?.(kind === 'code' ? copy.codeCopied : copy.inviteCopied, 'info');
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === kind ? null : prev));
      }, 1800);
    } catch {
      toast?.(text, 'info');
    }
  };

  const handleDownloadPng = () => {
    if (!downloadDataUrl) return;
    const link = document.createElement('a');
    link.href = downloadDataUrl;
    link.download = `lingoclub-join-${cleanCode.toLowerCase()}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast?.(isArabic ? 'تم تنزيل صورة QR بجودة عالية.' : 'Downloaded high-resolution QR PNG.', 'info');
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={`modal-root${projectorMode ? ' qr-projector-backdrop' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="chamber-qr-modal-title"
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="chamber-qr-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={`modal-card tutor-modal-card qr-modal-card${projectorMode ? ' is-projector' : ''} stack-md`}>
        <div className="row-between" style={{ gap: 10, alignItems: 'flex-start' }}>
          <div className="row" style={{ gap: 10, alignItems: 'center', minWidth: 0 }}>
            <span className="qr-modal-icon" aria-hidden="true">
              <QrCode size={18} />
            </span>
            <div className="stack-xs" style={{ gap: 2, minWidth: 0 }}>
              <h2 id="chamber-qr-modal-title" className="card-title" style={{ margin: 0 }}>
                {copy.qrModalTitle}
              </h2>
              <span className="xs muted" dir="auto" style={{ overflowWrap: 'anywhere' }}>
                {chamberTitle}
              </span>
            </div>
          </div>

          <div className="row" style={{ gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              className="btn-icon"
              aria-label={projectorMode ? copy.qrExitProjector : copy.qrProjectorView}
              title={projectorMode ? copy.qrExitProjector : copy.qrProjectorView}
              data-testid="qr-projector-toggle-btn"
              onClick={() => setProjectorMode((prev) => !prev)}
            >
              {projectorMode ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>
            <button
              type="button"
              className="btn-icon"
              aria-label={isArabic ? 'إغلاق' : 'Close'}
              onClick={onClose}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {liveSessionTitle ? (
          <div className="qr-live-callout" role="status">
            <span className="tutor-live-dot" aria-hidden="true" />
            <Radio size={14} aria-hidden="true" />
            <span className="xs" style={{ fontWeight: 700 }} dir="auto">
              {copy.liveNow}: {liveSessionTitle}
            </span>
          </div>
        ) : null}

        <div className="qr-stage-box">
          <div className={`qr-code-frame${projectorMode ? ' is-projector' : ''}`}>
            {generating ? (
              <div className="qr-code-placeholder" role="status" aria-live="polite">
                <QrCode size={42} style={{ opacity: 0.35 }} />
              </div>
            ) : genError ? (
              <div className="qr-code-placeholder" role="alert">
                <span className="xs" style={{ color: 'var(--secondary)', textAlign: 'center', padding: 12 }}>
                  {genError}
                </span>
              </div>
            ) : (
              <img
                src={previewDataUrl}
                alt={
                  isArabic
                    ? `رمز QR للانضمام إلى ${chamberTitle} بالرمز ${cleanCode}`
                    : `QR code to join ${chamberTitle} with code ${cleanCode}`
                }
                className="qr-code-img"
                data-testid="chamber-qr-image"
              />
            )}
          </div>

          <div className="qr-code-caption">
            <span className="xs muted">{copy.qrScanHint}</span>
            <strong
              className={`qr-join-code mono tabular-nums${projectorMode ? ' is-projector' : ''}`}
              dir="ltr"
              data-testid="chamber-qr-code-text"
            >
              {cleanCode}
            </strong>
          </div>
        </div>

        {!projectorMode && inviteUrl ? (
          <div className="qr-url-row">
            <span className="mono xs muted qr-url-text" dir="ltr" title={inviteUrl}>
              {inviteUrl}
            </span>
          </div>
        ) : null}

        <div className="qr-actions-grid">
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => void handleCopy('code')}
            data-testid="qr-copy-code-btn"
          >
            {copiedField === 'code' ? <Check size={15} /> : <Copy size={15} />}
            <span>{copy.qrCopyCode}</span>
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => void handleCopy('link')}
            data-testid="qr-copy-link-btn"
          >
            {copiedField === 'link' ? <Check size={15} /> : <Copy size={15} />}
            <span>{copy.copyInviteLink}</span>
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!downloadDataUrl}
            onClick={handleDownloadPng}
            data-testid="qr-download-png-btn"
          >
            <Download size={15} />
            <span>{copy.downloadPng}</span>
          </button>
        </div>

        <p className="xs muted" style={{ margin: 0, textAlign: 'center', lineHeight: 1.5 }}>
          {copy.qrSignInNote}
        </p>
      </div>
    </div>,
    document.body,
  );
};

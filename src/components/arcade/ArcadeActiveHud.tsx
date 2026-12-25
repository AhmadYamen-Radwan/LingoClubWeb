import React from 'react';
import {
  ArcadePowerUpId,
  getComboMultiplierInfo,
} from '../../utils/arcadeGamification';

export interface ScorePopEvent {
  id: number;
  text: string;
  kind: 'hit' | 'fever' | 'miss' | 'power';
}

export interface ArcadeActiveHudProps {
  modeId: string;
  combo: number;
  inventory: Record<ArcadePowerUpId, number>;
  hearts: number;
  isFrozen: boolean;
  isArabic: boolean;
  scorePop: ScorePopEvent | null;
  onUsePowerUp: (id: ArcadePowerUpId) => void;
}

const FREEZE_MODES = new Set([
  'DASH',
  'AR_BLITZ',
  'BALLOON',
  'METEOR',
  'AR_METEOR',
  'AR_RUNNER',
  'DUEL',
  'AR_DUEL',
]);

const FIFTY_MODES = new Set([
  'DASH',
  'AR_BLITZ',
  'BALLOON',
  'METEOR',
  'AR_METEOR',
  'ROCKET',
  'DUEL',
  'AR_DUEL',
]);

const HEART_MODES = new Set([
  'BALLOON',
  'METEOR',
  'AR_METEOR',
  'AR_RUNNER',
  'AR_MAZE',
]);

const HINT_MODES = new Set([
  'DETECTIVE',
  'AR_DETECTIVE',
  'VAULT',
  'AR_VAULT',
]);

const HOTKEY_MODES = new Set([
  'DASH',
  'AR_BLITZ',
  'BALLOON',
  'METEOR',
  'AR_METEOR',
  'ROCKET',
  'AR_RUNNER',
  'DUEL',
  'AR_DUEL',
]);

export const ArcadeActiveHud: React.FC<ArcadeActiveHudProps> = ({
  modeId,
  combo,
  inventory,
  hearts,
  isFrozen,
  isArabic,
  scorePop,
  onUsePowerUp,
}) => {
  const comboInfo = getComboMultiplierInfo(combo);

  const canFreeze = FREEZE_MODES.has(modeId);
  const canFifty = FIFTY_MODES.has(modeId);
  const canHeart = HEART_MODES.has(modeId);
  const canHint = HINT_MODES.has(modeId);
  const hasPowerBar = canFreeze || canFifty || canHeart || canHint;
  const showHotkeys = HOTKEY_MODES.has(modeId);

  return (
    <div
      className={`arcade-active-hud tier-${comboInfo.tier.toLowerCase()} ${isFrozen ? 'is-frozen' : ''}`}
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="arcade-active-hud"
    >
      {/* Floating Score / Fever Pop Feedback */}
      {scorePop ? (
        <div
          key={scorePop.id}
          className={`arcade-score-pop kind-${scorePop.kind} mono`}
          dir="ltr"
          aria-live="polite"
        >
          {scorePop.text}
        </div>
      ) : null}

      {/* Combo & Fever Meter */}
      <div className="arcade-fever-block">
        <div className="row-between" style={{ gap: 8 }}>
          <span className={`arcade-fever-label ${isArabic ? 'arabic-text' : ''}`}>
            {comboInfo.isFever ? '🔥 ' : combo >= 3 ? '⚡ ' : ''}
            {isArabic ? comboInfo.labelAr : comboInfo.labelEn}{' '}
            <bdi dir="ltr" className="mono">{comboInfo.multiplier}×</bdi>
          </span>
          <div className="row" style={{ gap: 6 }}>
            {isFrozen ? (
              <span className={`arcade-frozen-tag ${isArabic ? 'arabic-text' : 'mono'}`} dir={isArabic ? 'rtl' : 'ltr'}>
                ❄️ {isArabic ? 'مجمّد' : 'FROZEN'}
              </span>
            ) : null}
            {showHotkeys ? (
              <span className="arcade-hotkey-hint xs muted mono" dir="ltr">
                ⌨ 1–4
              </span>
            ) : null}
          </div>
        </div>
        <div
          className="arcade-fever-track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={comboInfo.meterPct}
          aria-label={isArabic ? 'مؤشر الحماس' : 'Fever meter'}
        >
          <div
            className="arcade-fever-fill"
            style={{ transform: `scaleX(${Math.max(0.03, comboInfo.meterPct / 100)})` }}
          />
        </div>
      </div>

      {/* Interactive Power-Up Quick Bar */}
      {hasPowerBar ? (
        <div className="arcade-powerbar" role="group" aria-label={isArabic ? 'القوى المساعدة' : 'Power-ups'}>
          {canFreeze ? (
            <button
              type="button"
              className="arcade-power-btn"
              disabled={(inventory.freeze || 0) <= 0 || isFrozen}
              onClick={() => onUsePowerUp('freeze')}
              title={isArabic ? 'تجميد المؤقت 5 ثوانٍ' : 'Freeze timer/waves for 5s'}
              data-testid="arcade-use-freeze"
            >
              <span aria-hidden="true">❄️</span>
              <span className={isArabic ? 'arabic-text' : ''}>
                {isArabic ? 'تجميد' : 'Freeze'}
              </span>
              <bdi dir="ltr" className="arcade-power-qty mono">{inventory.freeze || 0}</bdi>
            </button>
          ) : null}
          {canFifty ? (
            <button
              type="button"
              className="arcade-power-btn"
              disabled={(inventory.fiftyFifty || 0) <= 0}
              onClick={() => onUsePowerUp('fiftyFifty')}
              title={isArabic ? 'حذف خيارين خاطئين' : 'Cut 2 wrong options'}
              data-testid="arcade-use-fifty"
            >
              <span aria-hidden="true">✂️</span>
              <span className="mono" dir="ltr">50/50</span>
              <bdi dir="ltr" className="arcade-power-qty mono">{inventory.fiftyFifty || 0}</bdi>
            </button>
          ) : null}
          {canHeart ? (
            <button
              type="button"
              className="arcade-power-btn"
              disabled={(inventory.extraHeart || 0) <= 0 || hearts >= 3}
              onClick={() => onUsePowerUp('extraHeart')}
              title={isArabic ? 'استعادة قلب واحد' : 'Restore +1 heart'}
              data-testid="arcade-use-heart"
            >
              <span aria-hidden="true">❤️</span>
              <span className="mono" dir="ltr">+1</span>
              <bdi dir="ltr" className="arcade-power-qty mono">{inventory.extraHeart || 0}</bdi>
            </button>
          ) : null}
          {canHint ? (
            <button
              type="button"
              className="arcade-power-btn"
              disabled={(inventory.hint || 0) <= 0}
              onClick={() => onUsePowerUp('hint')}
              title={isArabic ? 'كشف حرف مساعد' : 'Reveal a clue letter'}
              data-testid="arcade-use-hint"
            >
              <span aria-hidden="true">💡</span>
              <span className={isArabic ? 'arabic-text' : ''}>
                {isArabic ? 'تلميح' : 'Hint'}
              </span>
              <bdi dir="ltr" className="arcade-power-qty mono">{inventory.hint || 0}</bdi>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useSound } from '../hooks/useSound';
import { useSoundEffects } from '../hooks/useSoundEffects';
import { avatarColorForTag } from '../utils/constants';
import { hasArabicChars, resolveTextDirection } from '../utils/gameLogic';

function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

export const TeamBuzzerOverlay: React.FC = () => {
  const {
    teamBuzzer,
    closeTeamBuzzer,
    triggerTeamBuzz,
    resolveTeamBuzz,
    resetTeamBuzzLock,
    tr,
    isArabic,
  } = useApp();
  const { play } = useSound();
  const { playEvent: playEffect } = useSoundEffects();

  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!teamBuzzer.open) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 80);
    return () => window.clearInterval(id);
  }, [teamBuzzer.open]);

  // Auto-unlock when 5s timer expires
  useEffect(() => {
    if (!teamBuzzer.open || !teamBuzzer.activeBuzz) return;
    if (nowMs >= teamBuzzer.activeBuzz.lockUntilMs) {
      play('tick');
      resetTeamBuzzLock();
    }
  }, [nowMs, play, resetTeamBuzzLock, teamBuzzer.activeBuzz, teamBuzzer.open]);

  // Keyboard shortcuts: Escape closes, 1-4 triggers team pads (skipping text inputs/IME)
  useEffect(() => {
    if (!teamBuzzer.open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.isComposing || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (isEditableEventTarget(ev.target)) return;
      if (ev.key === 'Escape') {
        closeTeamBuzzer();
        return;
      }
      const num = Number(ev.key);
      if (num >= 1 && num <= 4) {
        const team = teamBuzzer.teams[num - 1];
        if (team) {
          playEffect('buzzer-press');
          triggerTeamBuzz(team);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [closeTeamBuzzer, playEffect, teamBuzzer.open, teamBuzzer.teams, triggerTeamBuzz]);

  if (!teamBuzzer.open) return null;

  const active = teamBuzzer.activeBuzz;
  const remainingMs = active ? Math.max(0, active.lockUntilMs - nowMs) : 0;
  const pct = active ? Math.min(100, Math.round((remainingMs / 5000) * 100)) : 0;

  return (
    <div
      className="buzzer-root"
      role="dialog"
      aria-modal="true"
      aria-label={tr('Team Fast-Buzz Arena', 'ساحة جرس الفرق السريع')}
      onClick={closeTeamBuzzer}
      data-testid="team-buzzer-overlay"
    >
      <div className="buzzer-card stack-md" onClick={(e) => e.stopPropagation()}>
        <div className="row-between">
          <div className="stack-xs">
            <span className="xs muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>
              {tr('Team Fast-Buzz Lockout', 'جرس قفل الفرق السريع')}
            </span>
            <h2
              dir={resolveTextDirection(teamBuzzer.title)}
              className={`section-title ${hasArabicChars(teamBuzzer.title) ? 'arabic-text' : 'bidi-auto'}`}
              style={{ margin: 0 }}
            >
              {teamBuzzer.title}
            </h2>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label={tr('Close team buzzer', 'سكّر جرس الفرق')}
            onClick={closeTeamBuzzer}
          >
            ✕
          </button>
        </div>

        <p
          dir={resolveTextDirection(teamBuzzer.prompt)}
          className={`small muted ${hasArabicChars(teamBuzzer.prompt) ? 'arabic-text' : 'bidi-auto'}`}
          style={{ margin: 0 }}
        >
          {teamBuzzer.prompt}{' '}
          {tr('(Shortcuts: keys 1–4 to buzz, Esc to close)', '(اختصارات: كبسات 1–4 للجرس، Esc للإغلاق)')}
        </p>

        {active ? (
          <div className="card card-soft-amber stack-sm" style={{ padding: 14 }}>
            <div className="row-between">
              <div className="row">
                <span
                  style={{
                    width: 14,
                    height: 14,
                    borderRadius: '50%',
                    background: active.avatarColor,
                    display: 'inline-block',
                  }}
                />
                <strong className="bidi-auto">
                  {isArabic
                    ? `${active.teamName} حجز الدور! (${active.playerName})`
                    : `${active.teamName} locked the floor! (${active.playerName})`}
                </strong>
              </div>
              <span className="mono tabular-nums" style={{ fontWeight: 800 }}>
                {(remainingMs / 1000).toFixed(1)}s
              </span>
            </div>
            <div className="buzzer-progress-track">
              <div
                className="buzzer-progress-fill"
                style={{ width: `${pct}%`, background: active.avatarColor || 'var(--primary)' }}
              />
            </div>
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-mint btn-sm"
                onClick={() => {
                  play('answer-correct');
                  resolveTeamBuzz('AWARDED', 100);
                }}
              >
                {tr('✓ Correct (+100 pts)', '✓ صح (+100 نقطة)')}
              </button>
              <button
                type="button"
                className="btn btn-danger-soft btn-sm"
                onClick={() => {
                  play('answer-wrong');
                  resolveTeamBuzz('WRONG', 0);
                }}
              >
                {tr('✕ Missed & Unlock', '✕ غلط · افتح الجرس')}
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={resetTeamBuzzLock}
              >
                {tr('Reset Lock', 'تصفير القفل')}
              </button>
            </div>
          </div>
        ) : (
          <div className="card card-soft-mint" style={{ padding: '10px 14px' }}>
            <span className="small" style={{ fontWeight: 700 }}>
              {tr(
                '🟢 Floor open — tap your team pad first to lock for 5.0 seconds!',
                '🟢 الدور مفتوح — اكبس زر فريقك أوّل شي لتحجز 5 ثواني!'
              )}
            </span>
          </div>
        )}

        <div className="buzzer-grid">
          {teamBuzzer.teams.slice(0, 4).map((team, idx) => {
            const isWinner = active?.teamId === team.id;
            const lockedOut = Boolean(active && !isWinner);
            const score = teamBuzzer.sessionScores[team.id] || 0;
            const hex = avatarColorForTag(team.accentColor);
            return (
              <button
                key={team.id}
                type="button"
                disabled={lockedOut}
                onClick={() => {
                  playEffect('buzzer-press');
                  triggerTeamBuzz(team);
                }}
                className={`buzzer-pad ${isWinner ? 'winner' : ''} ${lockedOut ? 'locked-out' : ''}`}
                style={{ borderColor: isWinner ? hex : undefined }}
                data-testid={`buzzer-pad-${team.id}`}
              >
                <span className="mono xs muted">
                  {tr(`KEY ${idx + 1}`, `كبسة ${idx + 1}`)}
                </span>
                <span style={{ fontSize: '1.1rem', fontWeight: 800 }}>{team.name}</span>
                <span className="small muted tabular-nums" style={{ fontWeight: 700 }}>
                  {score} {tr('pts', 'نقطة')}
                </span>
              </button>
            );
          })}
        </div>

        {teamBuzzer.buzzHistory.length > 0 ? (
          <div className="stack-xs">
            <span className="xs muted" style={{ fontWeight: 700 }}>
              {tr('Recent Buzz Log', 'آخر ضغطات الجرس')}
            </span>
            <div className="row-wrap">
              {teamBuzzer.buzzHistory.slice(0, 4).map((h) => (
                <span key={h.id} className="badge-pill">
                  {h.teamName}:{' '}
                  {h.outcome === 'AWARDED'
                    ? `+${h.pointsDelta}`
                    : h.outcome === 'WRONG'
                    ? tr('Missed', 'غلط')
                    : tr('Pending', 'معلّق')}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};

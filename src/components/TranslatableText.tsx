import React, { useEffect, useState } from 'react';
import { GlossaryMatch, lookupGlossaryWord } from '../data/dictionary';
import { ttsSpeaker } from '../services/speechMedia';
import { useApp } from '../context/AppContext';
import { hasArabicChars, hasLatinChars, resolveTextDirection } from '../utils/gameLogic';

export const TranslatableText: React.FC<{
  text: string;
  className?: string;
}> = ({ text, className = '' }) => {
  const { sfx, tr } = useApp();
  const [selected, setSelected] = useState<GlossaryMatch | null>(null);

  useEffect(() => {
    if (!selected) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);

  const rawText = String(text || '');
  const baseDir = resolveTextDirection(rawText);
  const isMixed = hasArabicChars(rawText) && hasLatinChars(rawText);
  const tokens = rawText.split(/(\s+)/);

  return (
    <>
      <span
        dir={baseDir}
        className={`${className} bidi-auto ${baseDir === 'rtl' && !hasLatinChars(rawText) ? 'arabic-text' : ''}`.trim()}
        style={{ display: 'block', unicodeBidi: 'plaintext', textAlign: 'start' }}
      >
        {tokens.map((tok, idx) => {
          if (!tok.trim()) return <React.Fragment key={idx}>{tok}</React.Fragment>;
          const match = lookupGlossaryWord(tok);
          if (!match) {
            if (isMixed && (hasArabicChars(tok) || hasLatinChars(tok))) {
              return (
                <bdi key={idx} dir={resolveTextDirection(tok)}>
                  {tok}
                </bdi>
              );
            }
            return <React.Fragment key={idx}>{tok}</React.Fragment>;
          }
          return (
            <button
              key={idx}
              type="button"
              dir="ltr"
              className="translatable-word"
              onClick={(e) => {
                e.stopPropagation();
                sfx.playPop();
                setSelected(match);
              }}
            >
              {tok}
            </button>
          );
        })}
      </span>

      {selected ? (
        <div
          className="popover-root"
          role="dialog"
          aria-modal="true"
          aria-label={tr(`Word definition for ${selected.word}`, `معنى كلمة ${selected.word}`)}
          onClick={() => setSelected(null)}
        >
          <div className="modal-card stack-sm" onClick={(e) => e.stopPropagation()}>
            <div className="row-between" dir="ltr">
              <div className="stack-xs ltr-text">
                <span className="xs muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>
                  {selected.partOfSpeech || tr('Vocabulary', 'مفردات')}
                </span>
                <h3 className="section-title" style={{ margin: 0 }}>
                  {selected.word}
                </h3>
                {selected.phonetic ? (
                  <span className="mono small muted">{selected.phonetic}</span>
                ) : null}
              </div>
              <button
                type="button"
                className="btn-icon"
                aria-label={tr('Close dictionary popup', 'سكّر نافذة المعنى')}
                onClick={() => setSelected(null)}
              >
                ✕
              </button>
            </div>

            <div className="card card-soft-primary stack-xs" style={{ padding: 14 }}>
              <span className="xs muted" style={{ fontWeight: 700 }}>
                {tr('Arabic Translation', 'الترجمة بالعربي')}
              </span>
              <div className="arabic-text" dir="rtl" style={{ fontSize: '1.35rem', fontWeight: 800 }}>
                {selected.arabic}
              </div>
            </div>

            {selected.meaning ? (
              <p
                className="small bidi-auto"
                dir={resolveTextDirection(selected.meaning)}
                style={{ margin: 0 }}
              >
                <bdi dir="auto"><strong>{tr('Context:', 'السياق:')}</strong></bdi>{' '}
                <bdi dir={resolveTextDirection(selected.meaning)}>{selected.meaning}</bdi>
              </p>
            ) : null}

            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  sfx.playClick();
                  ttsSpeaker.speak(selected.word, { lang: 'en-US' });
                }}
              >
                {tr('🔊 Listen', '🔊 اسمع اللفظ')}
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setSelected(null)}
              >
                {tr('Done', 'تمّ')}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
};

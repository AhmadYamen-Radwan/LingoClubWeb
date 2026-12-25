import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { GlossaryMatch, lookupGlossaryWord } from '../data/dictionary';
import { ttsSpeaker } from '../services/speechMedia';
import { useApp } from '../context/AppContext';
import { hasArabicChars, hasLatinChars, resolveTextDirection } from '../utils/gameLogic';
import { getStudioCopy } from '../utils/studioStrings';
import { formatAmericanIpa } from '../utils/dictionaryCategories';

export const TranslatableText: React.FC<{
  text: string;
  className?: string;
}> = ({ text, className = '' }) => {
  const { sfx, language, isArabic } = useApp();
  const copy = getStudioCopy(language).translatable;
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

      {selected
        ? (() => {
            const popoverNode = (
              <div
                className="popover-root"
          role="dialog"
          aria-modal="true"
          aria-label={copy.definitionAria(selected.word)}
          onClick={() => setSelected(null)}
        >
          <div className="modal-card stack-sm" onClick={(e) => e.stopPropagation()}>
            <div className="row-between" dir={isArabic ? 'rtl' : 'ltr'}>
              <div className="stack-xs" style={{ textAlign: 'start' }}>
                <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700, textTransform: 'uppercase' }}>
                  {selected.partOfSpeech || copy.vocabLabel}
                </span>
                <h3 className="section-title ltr-text" dir="ltr" style={{ margin: 0 }}>
                  {selected.word}
                </h3>
                {formatAmericanIpa(selected.phonetic) ? (
                  <span className="mono small muted ltr-text" dir="ltr">
                    US {formatAmericanIpa(selected.phonetic)}
                  </span>
                ) : null}
              </div>
              <button
                type="button"
                className="btn-icon"
                aria-label={copy.closeAria}
                onClick={() => setSelected(null)}
              >
                ✕
              </button>
            </div>

            <div className="card card-soft-primary stack-xs" style={{ padding: 14 }}>
              <span className={`xs muted ${isArabic ? 'arabic-text' : 'ltr-text'}`} style={{ fontWeight: 700 }}>
                {copy.arabicLabel}
              </span>
              <div className="arabic-text" dir="rtl" style={{ fontSize: '1.35rem', fontWeight: 800 }}>
                {selected.arabic}
              </div>
            </div>

            {selected.meaning ? (
              <p
                className="small bidi-auto"
                dir={isArabic ? 'rtl' : resolveTextDirection(selected.meaning)}
                style={{ margin: 0 }}
              >
                <strong className={isArabic ? 'arabic-text' : ''}>{copy.contextLabel}</strong>{' '}
                <bdi dir={resolveTextDirection(selected.meaning)}>{selected.meaning}</bdi>
              </p>
            ) : null}

            <div className="row-wrap">
              <button
                type="button"
                className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => {
                  sfx.playClick();
                  ttsSpeaker.speak(selected.word, { lang: 'en-US', rate: 1.0 });
                }}
              >
                {copy.listenBtn}
              </button>
              <button
                type="button"
                className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => {
                  sfx.playClick();
                  ttsSpeaker.speak(selected.word, { lang: 'en-US', rate: 0.72 });
                }}
              >
                {isArabic ? '🐢 بطيء 0.72x' : '🐢 Slow 0.72x'}
              </button>
              <button
                type="button"
                className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={() => setSelected(null)}
              >
                {copy.doneBtn}
              </button>
            </div>
                </div>
              </div>
            );
            return typeof document === 'undefined'
              ? popoverNode
              : createPortal(popoverNode, document.body);
          })()
        : null}
    </>
  );
};

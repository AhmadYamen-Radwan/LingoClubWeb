import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookmarkCheck, BookmarkPlus } from 'lucide-react';
import { GlossaryMatch, loadFullDictionary, lookupGlossaryWord } from '../data/dictionary';
import { ttsSpeaker } from '../services/speechMedia';
import { useApp } from '../context/AppContext';
import { useUnknownWords } from '../services/unknownWordsService';
import { hasArabicChars, hasLatinChars, resolveTextDirection } from '../utils/gameLogic';
import { getStudioCopy } from '../utils/studioStrings';
import { formatAmericanIpa } from '../utils/dictionaryCategories';

export const TranslatableText: React.FC<{
  text: string;
  className?: string;
  /** When true, eagerly hydrates the full 18,500+ word dictionary and makes every Latin word tappable. */
  bindFullDictionary?: boolean;
  /** Optional session or reading title recorded when saving a word to Unknown Words. */
  sourceSessionTitle?: string;
  /** Whether to show the Add to Unknown Words button in the word popover (default true). */
  allowSaveUnknown?: boolean;
}> = ({
  text,
  className = '',
  bindFullDictionary = false,
  sourceSessionTitle = '',
  allowSaveUnknown = true,
}) => {
  const { sfx, language, isArabic, toast } = useApp();
  const copy = getStudioCopy(language).translatable;
  const { hasWord, toggleWord } = useUnknownWords();
  const [selected, setSelected] = useState<GlossaryMatch | null>(null);
  const [dictReadyNonce, setDictReadyNonce] = useState(0);
  const [loadingToken, setLoadingToken] = useState<string | null>(null);

  useEffect(() => {
    if (!bindFullDictionary) return;
    let alive = true;
    void loadFullDictionary().then(() => {
      if (alive) setDictReadyNonce((n) => n + 1);
    });
    return () => {
      alive = false;
    };
  }, [bindFullDictionary]);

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
  const parsedTokens = useMemo(() => {
    void dictReadyNonce;
    return rawText.split(/(\s+)/).map((tok) => {
      if (!tok.trim()) return { tok, isSpace: true as const, isTappable: false as const, lookupKey: '' };
      const match = lookupGlossaryWord(tok);
      const cleanedAlpha = tok.replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, '');
      const isTappable = Boolean(match) || (bindFullDictionary && cleanedAlpha.length >= 2);
      return {
        tok,
        isSpace: false as const,
        isTappable,
        lookupKey: match ? match.word : cleanedAlpha,
      };
    });
  }, [rawText, bindFullDictionary, dictReadyNonce]);

  const handleTapWord = async (tok: string) => {
    sfx.playPop();
    let match = lookupGlossaryWord(tok);
    if (!match && bindFullDictionary) {
      setLoadingToken(tok);
      await loadFullDictionary();
      setDictReadyNonce((n) => n + 1);
      setLoadingToken(null);
      match = lookupGlossaryWord(tok);
    }
    if (match) {
      setSelected(match);
    } else if (bindFullDictionary) {
      const cleaned = tok.replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, '');
      if (cleaned) {
        setSelected({
          word: cleaned,
          arabic: isArabic ? 'غير متوفرة في القاموس المحلي' : 'No local translation yet',
          phonetic: '',
          partOfSpeech: '',
          meaning: '',
          exampleAr: '',
        });
      }
    }
  };

  // Reference dictReadyNonce so React refreshes matches after 18K dictionary loads
  void dictReadyNonce;

  const isSelectedSaved = selected ? hasWord(selected.word) : false;

  const buildContextSnippet = (word: string): string => {
    const clean = rawText.replace(/\s+/g, ' ').trim();
    if (clean.length <= 180) return clean;
    const idx = clean.toLowerCase().indexOf(word.toLowerCase());
    if (idx < 0) return clean.slice(0, 180);
    const start = Math.max(0, idx - 60);
    const end = Math.min(clean.length, idx + word.length + 80);
    return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`;
  };

  return (
    <>
      <span
        dir={baseDir}
        className={`${className} bidi-auto ${baseDir === 'rtl' && !hasLatinChars(rawText) ? 'arabic-text' : ''}`.trim()}
        style={{ display: 'block', unicodeBidi: 'plaintext', textAlign: 'start' }}
      >
        {parsedTokens.map(({ tok, isSpace, isTappable, lookupKey }, idx) => {
          if (isSpace) return <React.Fragment key={idx}>{tok}</React.Fragment>;
          if (!isTappable) {
            if (isMixed && (hasArabicChars(tok) || hasLatinChars(tok))) {
              return (
                <bdi key={idx} dir={resolveTextDirection(tok)}>
                  {tok}
                </bdi>
              );
            }
            return <React.Fragment key={idx}>{tok}</React.Fragment>;
          }
          const savedHighlight = hasWord(lookupKey);
          return (
            <button
              key={idx}
              type="button"
              dir="ltr"
              className={`translatable-word${savedHighlight ? ' is-saved-unknown' : ''}`}
              disabled={loadingToken === tok}
              onClick={(e) => {
                e.stopPropagation();
                void handleTapWord(tok);
              }}
            >
              {tok}
            </button>
          );
        })}
      </span>

      {selected
        ? (() => {
            const canSaveWord =
              allowSaveUnknown &&
              Boolean(selected.arabic) &&
              selected.arabic !== 'No local translation yet' &&
              selected.arabic !== 'غير متوفرة في القاموس المحلي';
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
                      <span
                        className={`xs muted ${isArabic ? 'arabic-text' : ''}`}
                        style={{ fontWeight: 700, textTransform: 'uppercase' }}
                      >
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

                  <div className="row-wrap" style={{ gap: 8 }}>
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
                    {canSaveWord ? (
                      <button
                        type="button"
                        data-testid="translatable-save-unknown-btn"
                        className={`btn ${isSelectedSaved ? 'btn-soft' : 'btn-outline'} btn-sm ${isArabic ? 'arabic-text' : ''}`}
                        onClick={() => {
                          sfx.playClick();
                          void toggleWord({
                            word: selected.word,
                            arabic: selected.arabic,
                            phonetic: selected.phonetic,
                            partOfSpeech: selected.partOfSpeech,
                            topic: selected.meaning,
                            contextSnippet: buildContextSnippet(selected.word),
                            sourceSessionTitle,
                          }).then((added) => {
                            toast?.(
                              added
                                ? isArabic
                                  ? `أُضيفت "${selected.word}" إلى الكلمات غير المعروفة`
                                  : `Added "${selected.word}" to Unknown Words`
                                : isArabic
                                ? `أُزيلت "${selected.word}" من الكلمات غير المعروفة`
                                : `Removed "${selected.word}" from Unknown Words`,
                              added ? 'badge' : 'info',
                            );
                          });
                        }}
                      >
                        {isSelectedSaved ? <BookmarkCheck size={14} /> : <BookmarkPlus size={14} />}
                        <span>
                          {isSelectedSaved
                            ? isArabic
                              ? 'محفوظة في غير المعروفة'
                              : 'Saved in Unknown'
                            : isArabic
                            ? 'إضافة لغير المعروفة'
                            : 'Add to Unknown Words'}
                        </span>
                      </button>
                    ) : null}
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

import React from 'react';
import { QuizQuestion, QuizQuestionType } from '../../types';
import { hasArabicChars, resolveTextDirection } from '../../utils/gameLogic';
import { stripRichTextFormatting } from '../../utils/richText';
import { FormattedText } from '../FormattedText';
import { QuizStudioTypeMeta } from './QuizStudioOutlineRail';

const KAHOOT_SHAPES = ['▲', '◆', '●', '■'];

export interface QuizStudioPreviewPaneProps {
  isArabic: boolean;
  mobilePane: 'EDIT' | 'PREVIEW';
  safeIdx: number;
  activeItem: QuizQuestion;
  activeType: QuizQuestionType;
  typeMeta: Record<QuizQuestionType, QuizStudioTypeMeta>;
  accentClass: string;
  activeMediaUrl: string;
  isStoryline: boolean;
  previewReveal: boolean;
  onToggleReveal: () => void;
}

export const QuizStudioPreviewPane: React.FC<QuizStudioPreviewPaneProps> = ({
  isArabic,
  mobilePane,
  safeIdx,
  activeItem,
  activeType,
  typeMeta,
  accentClass,
  activeMediaUrl,
  isStoryline,
  previewReveal,
  onToggleReveal,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);

  return (
    <aside
      className={`card stack-md quiz-studio-preview-pane ${mobilePane === 'EDIT' ? 'is-hidden-mobile' : ''}`}
      data-testid="studio-live-preview"
      aria-label={tr('Live player stage preview', 'معاينة العرض المباشر للاعبين')}
    >
      <div className="row-between row-wrap" style={{ gap: 8 }}>
        <div className="stack-xs" style={{ gap: 2 }}>
          <span className="xs muted" style={{ fontWeight: 700 }}>
            {tr('LIVE STAGE PREVIEW', 'معاينة العرض المباشر')}
          </span>
          <strong className="small">
            {tr(`How players see Item #${safeIdx + 1}`, `كيف يظهر العنصر #${safeIdx + 1} للاعبين`)}
          </strong>
        </div>
        {activeType !== 'SLIDE' ? (
          <button
            type="button"
            data-testid="studio-preview-reveal-btn"
            className={`btn btn-sm ${previewReveal ? 'btn-primary' : 'btn-outline'}`}
            onClick={onToggleReveal}
          >
            {previewReveal
              ? tr('Showing Answer Reveal', 'إظهار الإجابة الصحيحة')
              : tr('Preview Reveal', 'معاينة الإجابة')}
          </button>
        ) : null}
      </div>

      {activeType === 'SLIDE' ? (
        <div className={`quiz-slide-stage ${accentClass}`} style={{ padding: 18 }}>
          <div className="row-between row-wrap" style={{ gap: 6 }}>
            <span className="xs muted" style={{ fontWeight: 700 }}>
              {isStoryline
                ? tr('Storyline Chapter Slide · Untimed', 'شريحة فصل من القصة · بدون مؤقت')
                : tr('Teaching Slide · Untimed', 'شريحة تعليمية · بدون مؤقت')}
            </span>
            <span className="xs muted">{activeItem.slideLayout || 'KEY_TAKEAWAY'}</span>
          </div>

          <div className="row" style={{ gap: 12, alignItems: 'flex-start' }}>
            <div className="quiz-slide-emoji" aria-hidden="true">
              {activeItem.slideEmoji || '📖'}
            </div>
            <div className="stack-xs" style={{ flex: 1 }}>
              <h3
                className={`section-title bidi-auto ${hasArabicChars(activeItem.prompt) ? 'arabic-text' : ''}`}
                dir={resolveTextDirection(activeItem.prompt)}
                style={{ margin: 0 }}
              >
                <FormattedText
                  text={activeItem.prompt}
                  fallback={tr('Slide Headline', 'عنوان الشريحة')}
                />
              </h3>
              {activeItem.slideSubtitle ? (
                <p
                  className={`small muted bidi-auto ${hasArabicChars(activeItem.slideSubtitle) ? 'arabic-text' : ''}`}
                  dir={resolveTextDirection(activeItem.slideSubtitle)}
                  style={{ margin: 0 }}
                >
                  <FormattedText text={activeItem.slideSubtitle} />
                </p>
              ) : null}
            </div>
          </div>

          {activeMediaUrl ? (
            <div className="quiz-media-frame">
              <img
                src={activeMediaUrl}
                alt={
                  activeItem.imageCaption ||
                  stripRichTextFormatting(activeItem.prompt) ||
                  tr('Slide artwork', 'صورة الشريحة')
                }
                referrerPolicy="no-referrer"
              />
              {activeItem.imageCaption ? (
                <div className="quiz-media-caption" dir={resolveTextDirection(activeItem.imageCaption)}>
                  {activeItem.imageCaption}
                </div>
              ) : null}
            </div>
          ) : null}

          {(activeItem.bullets || []).filter((b) => b.trim()).length > 0 ? (
            <ul className="quiz-slide-bullets" style={{ marginTop: 4 }}>
              {(activeItem.bullets || [])
                .filter((b) => b.trim())
                .map((b, bi) => (
                  <li
                    key={bi}
                    dir={resolveTextDirection(b)}
                    className={hasArabicChars(b) ? 'arabic-text' : 'bidi-auto'}
                  >
                    <FormattedText text={b} />
                  </li>
                ))}
            </ul>
          ) : null}

          {activeItem.slideArabicNote ? (
            <div className="quiz-slide-arabic-note arabic-text" dir="rtl">
              <FormattedText text={activeItem.slideArabicNote} />
            </div>
          ) : null}

          {activeItem.tip ? (
            <div
              dir={resolveTextDirection(activeItem.tip)}
              className={`xs muted bidi-auto ${hasArabicChars(activeItem.tip) ? 'arabic-text' : ''}`}
            >
              💡 <FormattedText text={activeItem.tip} />
            </div>
          ) : null}
        </div>
      ) : (
        <div className="quiz-studio-q-preview stack-md">
          <div className="row-between">
            <span className="xs muted" style={{ fontWeight: 700 }}>
              {isArabic ? typeMeta[activeType].labelAr : typeMeta[activeType].label}
            </span>
            <span className="mono small tabular-nums" style={{ fontWeight: 800 }}>
              {activeItem.timeLimitSec || 20}s
            </span>
          </div>

          <h3
            dir={resolveTextDirection(activeItem.prompt)}
            className={`section-title bidi-auto ${hasArabicChars(activeItem.prompt) ? 'arabic-text' : ''}`}
            style={{ margin: 0 }}
          >
            <FormattedText
              text={activeItem.prompt}
              fallback={tr('Question prompt preview', 'معاينة نص السؤال')}
            />
          </h3>

          {activeMediaUrl ? (
            <div className="quiz-media-frame">
              <img
                src={activeMediaUrl}
                alt={
                  activeItem.imageCaption ||
                  stripRichTextFormatting(activeItem.prompt) ||
                  tr('Question visual', 'صورة السؤال')
                }
                referrerPolicy="no-referrer"
              />
              {activeItem.imageCaption ? (
                <div className="quiz-media-caption" dir={resolveTextDirection(activeItem.imageCaption)}>
                  {activeItem.imageCaption}
                </div>
              ) : null}
            </div>
          ) : null}

          {activeType === 'TYPE_ANSWER' ? (
            <div className="type-answer-stage">
              <span className="xs muted" style={{ fontWeight: 700 }}>
                {tr('Player types short exact answer:', 'يكتب اللاعب إجابة قصيرة دقيقة:')}
              </span>
              <div className="field" style={{ opacity: 0.72 }}>
                {tr('Type answer here…', 'اكتب الإجابة هنا…')}
              </div>
              {previewReveal ? (
                <div className="row-wrap" style={{ gap: 6 }}>
                  {(activeItem.acceptedAnswers || activeItem.options || [])
                    .filter(Boolean)
                    .map((ans, ai) => (
                      <span key={ai} className="type-answer-chip is-hit" dir={resolveTextDirection(ans)}>
                        ✓ {ans}
                      </span>
                    ))}
                </div>
              ) : null}
            </div>
          ) : activeType === 'TRUE_FALSE' ? (
            <div className="tf-duel-grid">
              {(activeItem.options || (isArabic ? ['صحيح', 'خطأ'] : ['True', 'False']))
                .slice(0, 2)
                .map((opt, idx) => {
                  const isCorrectOpt = idx === Number(activeItem.correctIndex);
                  return (
                    <div
                      key={idx}
                      dir={resolveTextDirection(opt)}
                      className={`tf-tile ${idx === 0 ? 'tf-tile-true' : 'tf-tile-false'} ${
                        hasArabicChars(opt) ? 'arabic-text' : 'bidi-auto'
                      } ${previewReveal && !isCorrectOpt ? 'dimmed' : ''} ${
                        previewReveal && isCorrectOpt ? 'selected-ring' : ''
                      }`}
                      style={{ minHeight: 74, cursor: 'default', fontSize: '1rem' }}
                    >
                      <span className="tf-tile-badge" aria-hidden="true">
                        {idx === 0 ? '✓' : '✕'}
                      </span>
                      <span>
                        {opt ||
                          (idx === 0
                            ? isArabic
                              ? 'صحيح'
                              : 'True'
                            : isArabic
                            ? 'خطأ'
                            : 'False')}
                      </span>
                    </div>
                  );
                })}
            </div>
          ) : (
            <div className="kahoot-grid">
              {(activeItem.options || []).map((opt, idx) => {
                const isCorrectOpt = activeType === 'POLL' || idx === Number(activeItem.correctIndex);
                return (
                  <div
                    key={idx}
                    dir={resolveTextDirection(opt)}
                    className={`kahoot-tile c-${idx % 4} ${hasArabicChars(opt) ? 'arabic-text' : 'bidi-auto'} ${
                      previewReveal && !isCorrectOpt ? 'dimmed' : ''
                    } ${previewReveal && activeType !== 'POLL' && isCorrectOpt ? 'selected-ring' : ''}`}
                    style={{ minHeight: 68, cursor: 'default' }}
                  >
                    <span className="kahoot-shape-badge" aria-hidden="true">
                      {KAHOOT_SHAPES[idx % 4]}
                    </span>
                    <span>{opt || tr(`Choice ${idx + 1}`, `الخيار ${idx + 1}`)}</span>
                  </div>
                );
              })}
            </div>
          )}

          {previewReveal && activeItem.tip ? (
            <div className="card card-soft-mint" style={{ padding: 12 }}>
              <div
                dir={resolveTextDirection(activeItem.tip)}
                className={`small bidi-auto ${hasArabicChars(activeItem.tip) ? 'arabic-text' : ''}`}
              >
                💡 <FormattedText text={activeItem.tip} />
              </div>
            </div>
          ) : null}
        </div>
      )}
    </aside>
  );
};

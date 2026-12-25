import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AppRoute, MistakeReviewItem } from '../../types';
import { CefrBadge } from '../CefrBadge';
import { hasArabicChars, resolveTextDirection } from '../../utils/gameLogic';
import { ttsSpeaker } from '../../services/speechMedia';
import { filterMistakesBySource, getMistakeSourceCounts } from '../../utils/profileInsights';

interface HomeMistakesModalProps {
  mistakes: MistakeReviewItem[];
  isArabic: boolean;
  modalTitle: string;
  modalAria: string;
  clearAllLabel: string;
  closeAria: string;
  emptyText: string;
  markReviewedLabel: string;
  speakAnswerAria: (answer: string) => string;
  onResolve: (id: string) => void;
  onClearAll: () => void;
  onClose: () => void;
  onNavigate: (route: AppRoute) => void;
}

export const HomeMistakesModal: React.FC<HomeMistakesModalProps> = ({
  mistakes,
  isArabic,
  modalTitle,
  modalAria,
  clearAllLabel,
  closeAria,
  emptyText,
  markReviewedLabel,
  speakAnswerAria,
  onResolve,
  onClearAll,
  onClose,
  onNavigate,
}) => {
  const [sourceFilter, setSourceFilter] = useState<string>('ALL');

  const sourceCounts = useMemo(() => getMistakeSourceCounts(mistakes), [mistakes]);
  const visibleMistakes = useMemo(
    () => filterMistakesBySource(mistakes, sourceFilter),
    [mistakes, sourceFilter]
  );

  const jumpTo = (route: AppRoute) => {
    onClose();
    onNavigate(route);
  };

  const modalContent = (
    <div
      className="modal-root"
      role="dialog"
      aria-modal="true"
      aria-label={modalAria}
      onClick={onClose}
      data-testid="mistakes-modal"
    >
      <div
        dir={isArabic ? 'rtl' : 'ltr'}
        className="modal-card stack-md stage-enter"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="row-between row-wrap" style={{ gap: 8 }}>
          <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {modalTitle}
          </h2>
          <div className="row" style={{ gap: 6 }}>
            {mistakes.length > 0 ? (
              <button
                type="button"
                className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                onClick={onClearAll}
              >
                {clearAllLabel}
              </button>
            ) : null}
            <button
              type="button"
              className="btn-icon"
              aria-label={closeAria}
              onClick={onClose}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Smart Quick Practice Shortcuts */}
        <div className="row-wrap" style={{ gap: 6 }}>
          <button
            type="button"
            data-testid="mistakes-jump-cards"
            className={`btn btn-soft btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => jumpTo('cards')}
          >
            {isArabic ? '🃏 مراجعة بالبطاقات' : '🃏 Review in Cards'}
          </button>
          <button
            type="button"
            data-testid="mistakes-jump-dictionary"
            className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => jumpTo('dictionary')}
          >
            {isArabic ? '📖 اختبار القاموس' : '📖 Dictionary Quiz'}
          </button>
          <button
            type="button"
            data-testid="mistakes-jump-curriculum"
            className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => jumpTo('curriculum')}
          >
            {isArabic ? '📅 تحدي 200 كلمة' : '📅 200 Words'}
          </button>
        </div>

        {sourceCounts.length > 1 ? (
          <div className="row-wrap" role="group" aria-label={isArabic ? 'تصفية الأخطاء حسب المصدر' : 'Filter mistakes by source'} style={{ gap: 6 }}>
            <button
              type="button"
              aria-pressed={sourceFilter === 'ALL'}
              className={`chip ${sourceFilter === 'ALL' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => setSourceFilter('ALL')}
            >
              {isArabic ? 'الكل' : 'All'} (<bdi dir="ltr" className="mono">{mistakes.length}</bdi>)
            </button>
            {sourceCounts.map((item) => (
              <button
                key={item.source}
                type="button"
                aria-pressed={sourceFilter === item.source}
                className={`chip ${sourceFilter === item.source ? 'selected' : ''}`}
                onClick={() => setSourceFilter(item.source)}
              >
                <bdi dir="ltr" className="mono">{item.source}</bdi> (<bdi dir="ltr" className="mono">{item.count}</bdi>)
              </button>
            ))}
          </div>
        ) : null}

        {mistakes.length === 0 ? (
          <div className="card card-soft-mint stack-xs" style={{ padding: 14 }}>
            <p className={`small ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0, fontWeight: 700 }}>
              {emptyText}
            </p>
          </div>
        ) : visibleMistakes.length === 0 ? (
          <div className="row-between row-wrap card card-soft-primary" style={{ padding: 12 }}>
            <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
              {isArabic ? 'لا توجد أخطاء ضمن هذا التصنيف.' : 'No mistakes match this filter.'}
            </span>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => setSourceFilter('ALL')}
            >
              {isArabic ? 'عرض الكل' : 'Show All'}
            </button>
          </div>
        ) : (
          <div className="stack-sm" style={{ maxHeight: '55vh', overflowY: 'auto' }}>
            {visibleMistakes.map((m) => (
              <div key={m.id} className="mistake-row">
                <div className="row-between row-wrap">
                  <div className="row" style={{ gap: 6 }}>
                    <span dir="ltr" className="badge-pill card-soft-secondary mono">
                      {m.source}
                    </span>
                    <CefrBadge level={m.cefrLevel} />
                  </div>
                  <button
                    type="button"
                    className={`btn btn-mint btn-sm ${isArabic ? 'arabic-text' : ''}`}
                    onClick={() => onResolve(m.id)}
                  >
                    {markReviewedLabel}
                  </button>
                </div>
                <div
                  dir={resolveTextDirection(m.prompt)}
                  className={`small ${hasArabicChars(m.prompt) ? 'arabic-text' : ''}`}
                  style={{ fontWeight: 700, overflowWrap: 'anywhere' }}
                >
                  {m.prompt}
                </div>
                <div className="row-between row-wrap">
                  <div className="row-wrap" style={{ gap: 8 }}>
                    <span
                      dir={resolveTextDirection(m.correctAnswer)}
                      className={`small ${hasArabicChars(m.correctAnswer) ? 'arabic-text' : ''}`}
                      style={{ color: 'var(--tertiary)', fontWeight: 800 }}
                    >
                      ✓ <bdi dir={resolveTextDirection(m.correctAnswer)}>{m.correctAnswer}</bdi>
                    </span>
                    {m.userAnswer ? (
                      <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                        {isArabic ? 'إجابتك: ' : 'You picked: '}
                        <bdi dir={resolveTextDirection(m.userAnswer)}>{m.userAnswer}</bdi>
                      </span>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label={speakAnswerAria(m.correctAnswer)}
                    onClick={() => ttsSpeaker.speak(m.correctAnswer)}
                  >
                    🔊
                  </button>
                </div>
                {m.explanation ? (
                  <div
                    dir={resolveTextDirection(m.explanation)}
                    className={`xs muted ${hasArabicChars(m.explanation) ? 'arabic-text' : ''}`}
                  >
                    {m.explanation}
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalContent;
  return createPortal(modalContent, document.body);
};

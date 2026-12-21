import React from 'react';
import { QuizQuestion, QuizQuestionType } from '../../types';
import { getQuestionType, sanitizeMediaUrl } from '../../utils/quizLogic';
import { hasArabicChars, resolveTextDirection } from '../../utils/gameLogic';
import { stripRichTextFormatting } from '../../utils/richText';

export interface QuizStudioTypeMeta {
  label: string;
  labelAr: string;
  shortLabel: string;
  shortLabelAr: string;
  icon: string;
  badgeClass: string;
}

export interface QuizStudioOutlineRailProps {
  isArabic: boolean;
  items: QuizQuestion[];
  safeIdx: number;
  typeMeta: Record<QuizQuestionType, QuizStudioTypeMeta>;
  lastDeleted: { index: number; item: QuizQuestion } | null;
  onAddItem: (type: QuizQuestionType) => void;
  onUndoDelete: () => void;
  onSelectItem: (idx: number) => void;
  onDuplicateItem: (idx: number) => void;
  onMoveItem: (idx: number, delta: -1 | 1) => void;
  onMoveItemToEdge: (idx: number, edge: 'TOP' | 'BOTTOM') => void;
  onDeleteItem: (idx: number) => void;
}

export const QuizStudioOutlineRail: React.FC<QuizStudioOutlineRailProps> = ({
  isArabic,
  items,
  safeIdx,
  typeMeta,
  lastDeleted,
  onAddItem,
  onUndoDelete,
  onSelectItem,
  onDuplicateItem,
  onMoveItem,
  onMoveItemToEdge,
  onDeleteItem,
}) => {
  return (
    <aside
      className="card quiz-studio-rail stack-sm"
      aria-label={isArabic ? 'شرائح وأسئلة المجموعة' : 'Deck slides and questions'}
    >
      <div className="row-between" style={{ gap: 8 }}>
        <h2 className="card-title" style={{ margin: 0 }}>
          {isArabic ? 'ترتيب العناصر' : 'Deck Sequence'}
        </h2>
        <span className="xs muted tabular-nums" style={{ fontWeight: 700 }}>
          {items.length} {isArabic ? 'عنصر' : items.length === 1 ? 'card' : 'cards'}
        </span>
      </div>

      <div
        className="quiz-studio-add-grid"
        role="group"
        aria-label={isArabic ? 'إضافة بطاقة' : 'Add card to deck'}
      >
        {(['SLIDE', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'TYPE_ANSWER', 'POLL'] as QuizQuestionType[]).map(
          (t) => (
            <button
              key={t}
              type="button"
              className="btn btn-outline btn-sm quiz-studio-add-btn"
              data-testid={`studio-add-${t.toLowerCase()}`}
              onClick={() => onAddItem(t)}
            >
              + {isArabic ? typeMeta[t].shortLabelAr : typeMeta[t].shortLabel}
            </button>
          )
        )}
      </div>

      {lastDeleted ? (
        <div className="row-between studio-undo-bar" style={{ gap: 8 }}>
          <span className="xs muted">
            {isArabic
              ? `تم حذف العنصر #${lastDeleted.index + 1}`
              : `Removed item #${lastDeleted.index + 1}`}
          </span>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ minHeight: 32, padding: '2px 10px' }}
            data-testid="studio-undo-delete-btn"
            onClick={onUndoDelete}
          >
            {isArabic ? '↶ تراجع' : '↶ Undo'}
          </button>
        </div>
      ) : null}

      <div className="quiz-studio-outline-list">
        {items.map((item, idx) => {
          const t = getQuestionType(item);
          const meta = typeMeta[t];
          const hasImg = Boolean(sanitizeMediaUrl(item.imageUrl));
          const plainPrompt = stripRichTextFormatting(item.prompt);
          const isSelected = idx === safeIdx;
          return (
            <div
              key={idx}
              className={`quiz-studio-outline-card ${isSelected ? 'is-selected' : ''}`}
              data-testid={`studio-outline-item-${idx}`}
            >
              <button
                type="button"
                className="quiz-builder-select-btn"
                onClick={() => onSelectItem(idx)}
              >
                <div className="row-between" style={{ gap: 6 }}>
                  <span className="xs muted tabular-nums" style={{ fontWeight: 700 }}>
                    {String(idx + 1).padStart(2, '0')} · {isArabic ? meta.labelAr : meta.label}
                  </span>
                  <span className="xs muted tabular-nums">
                    {hasImg ? '📷 ' : ''}
                    {t === 'SLIDE' ? (isArabic ? 'شريحة' : 'Slide') : `${item.timeLimitSec || 20}s`}
                  </span>
                </div>
                <span
                  className={`small ${hasArabicChars(plainPrompt) ? 'arabic-text' : ''}`}
                  dir={resolveTextDirection(plainPrompt)}
                  style={{
                    display: 'block',
                    marginTop: 5,
                    fontWeight: 700,
                    textAlign: 'start',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {plainPrompt || (isArabic ? '(عنصر بدون عنوان)' : '(Untitled item)')}
                </span>
              </button>

              <div className="quiz-studio-card-actions">
                <button
                  type="button"
                  className="quiz-studio-icon-btn"
                  onClick={() => onDuplicateItem(idx)}
                  aria-label={isArabic ? `نسخ العنصر ${idx + 1}` : `Duplicate item ${idx + 1}`}
                  title={isArabic ? 'نسخ العنصر' : 'Duplicate item'}
                >
                  {isArabic ? 'نسخ' : 'Duplicate'}
                </button>
                <div className="row" style={{ gap: 4 }}>
                  {items.length >= 3 ? (
                    <button
                      type="button"
                      className="quiz-studio-icon-btn"
                      onClick={() => onMoveItemToEdge(idx, 'TOP')}
                      disabled={idx === 0}
                      aria-label={
                        isArabic
                          ? `نقل العنصر ${idx + 1} للأعلى`
                          : `Move item ${idx + 1} to top`
                      }
                      title={isArabic ? 'نقل للأول' : 'Move to top'}
                    >
                      ⇤
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="quiz-studio-icon-btn"
                    onClick={() => onMoveItem(idx, -1)}
                    disabled={idx === 0}
                    aria-label={
                      isArabic ? `تحريك العنصر ${idx + 1} لأعلى` : `Move item ${idx + 1} up`
                    }
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="quiz-studio-icon-btn"
                    onClick={() => onMoveItem(idx, 1)}
                    disabled={idx === items.length - 1}
                    aria-label={
                      isArabic ? `تحريك العنصر ${idx + 1} لأسفل` : `Move item ${idx + 1} down`
                    }
                  >
                    ↓
                  </button>
                  {items.length >= 3 ? (
                    <button
                      type="button"
                      className="quiz-studio-icon-btn"
                      onClick={() => onMoveItemToEdge(idx, 'BOTTOM')}
                      disabled={idx === items.length - 1}
                      aria-label={
                        isArabic
                          ? `نقل العنصر ${idx + 1} للأسفل`
                          : `Move item ${idx + 1} to bottom`
                      }
                      title={isArabic ? 'نقل للآخر' : 'Move to bottom'}
                    >
                      ⇥
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="quiz-studio-icon-btn is-danger"
                    onClick={() => onDeleteItem(idx)}
                    aria-label={
                      isArabic ? `حذف العنصر ${idx + 1}` : `Delete item ${idx + 1}`
                    }
                  >
                    ✕
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
};

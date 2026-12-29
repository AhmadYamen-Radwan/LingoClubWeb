import React from 'react';
import { QuizPack } from '../../types';
import { CefrBadge } from '../CefrBadge';
import { SyriaLiberationFlag } from '../SyriaLiberationFlag';
import { hasArabicChars, resolveTextDirection } from '../../utils/gameLogic';
import { sanitizeMediaUrl, summarizeQuizComposition } from '../../utils/quizLogic';

export interface QuizPackCardProps {
  pack: QuizPack;
  isCustomTab: boolean;
  isArabic?: boolean;
  onStartSolo: (pack: QuizPack) => void;
  onHostLocal: (pack: QuizPack) => void;
  onHostCloud: (pack: QuizPack) => void;
  onEdit: (pack: QuizPack) => void;
  onConvertToFlashcards: (pack: QuizPack) => void;
  onExportCsv: (pack: QuizPack) => void;
  onDelete?: (packId: string) => void;
}

export const QuizPackCard: React.FC<QuizPackCardProps> = ({
  pack,
  isCustomTab,
  isArabic = false,
  onStartSolo,
  onHostLocal,
  onHostCloud,
  onEdit,
  onConvertToFlashcards,
  onExportCsv,
  onDelete,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const comp = summarizeQuizComposition(pack.questions);
  const hasImages = pack.questions.some((item) => Boolean(sanitizeMediaUrl(item.imageUrl)));

  return (
    <article
      dir={isArabic ? 'rtl' : 'ltr'}
      className={`card stack-sm quiz-pack-card ${isArabic ? 'arabic-text' : ''}`}
    >
      <div className="row-between">
        <div className="row-wrap">
          {pack.language !== 'AR' ? <CefrBadge level={pack.cefrLevel} /> : null}
          <span className="badge-pill">{tr(`${comp.total} items`, `${comp.total} عنصر`)}</span>
          {pack.isStoryline ? (
            <span className="badge-pill card-soft-amber">{tr('📖 Storyline', '📖 قصة متسلسلة')}</span>
          ) : null}
          {comp.slides > 0 ? (
            <span className="quiz-type-badge quiz-type-badge-slide">
              {tr(`🖼️ ${comp.slides} Slides`, `🖼️ ${comp.slides} شريحة`)}
            </span>
          ) : null}
          {comp.trueFalse > 0 ? (
            <span className="quiz-type-badge quiz-type-badge-tf">
              {tr(`⚖️ ${comp.trueFalse} T/F`, `⚖️ ${comp.trueFalse} ص/خ`)}
            </span>
          ) : null}
          {comp.typeAnswer > 0 ? (
            <span className="quiz-type-badge quiz-type-badge-type">
              {tr(`⌨️ ${comp.typeAnswer} Type`, `⌨️ ${comp.typeAnswer} كتابة`)}
            </span>
          ) : null}
          {comp.poll > 0 ? (
            <span className="quiz-type-badge quiz-type-badge-poll">
              {tr(`📊 ${comp.poll} Poll`, `📊 ${comp.poll} تصويت`)}
            </span>
          ) : null}
          {hasImages ? <span className="badge-pill">{tr('📷 Visuals', '📷 صور')}</span> : null}
          {pack.language === 'AR' ? (
            <span className="badge-pill">
              <SyriaLiberationFlag size="xs" /> AR
            </span>
          ) : null}
          {pack.isOfflineFallback ? (
            <span className="badge-pill card-soft-amber">
              {tr('Offline Draft Mode', 'مسودة محلية')}
            </span>
          ) : null}
        </div>
        {isCustomTab && onDelete ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label={tr(`Delete quiz ${pack.title}`, `حذف اختبار ${pack.title}`)}
            onClick={() => onDelete(pack.id)}
          >
            🗑️
          </button>
        ) : null}
      </div>

      <div className="stack-xs">
        <h3
          dir={resolveTextDirection(pack.title)}
          className={`card-title bidi-auto ${hasArabicChars(pack.title) ? 'arabic-text' : ''}`}
          style={{ margin: 0 }}
        >
          {pack.title}
        </h3>
        <p
          dir={resolveTextDirection(pack.description || pack.topic)}
          className={`xs muted bidi-auto ${hasArabicChars(pack.description || pack.topic) ? 'arabic-text' : ''}`}
          style={{ margin: 0 }}
        >
          {pack.description || pack.topic}
        </p>
      </div>

      <div className="row-wrap" style={{ marginTop: 'auto' }}>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => onStartSolo(pack)}
        >
          {tr('⚡ Solo Blitz', '⚡ تحدٍّ فردي')}
        </button>
        <button
          type="button"
          className="btn btn-mint btn-sm"
          onClick={() => onHostLocal(pack)}
        >
          {tr('📡 Host Local Room', '📡 غرفة محلية')}
        </button>
        <button
          type="button"
          className="btn btn-soft btn-sm"
          onClick={() => onHostCloud(pack)}
        >
          {tr('☁️ Cloud Room', '☁️ غرفة سحابية')}
        </button>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() => onEdit(pack)}
        >
          {isCustomTab ? tr('✏️ Edit', '✏️ تعديل') : tr('✏️ Remix', '✏️ تخصيص')}
        </button>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() => onConvertToFlashcards(pack)}
        >
          {tr('🃏 Flashcards', '🃏 بطاقات مراجعة')}
        </button>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          aria-label={tr(`Export ${pack.title} as Kahoot CSV`, `تصدير ${pack.title} كملف CSV`)}
          onClick={() => onExportCsv(pack)}
        >
          CSV ↓
        </button>
      </div>
    </article>
  );
};

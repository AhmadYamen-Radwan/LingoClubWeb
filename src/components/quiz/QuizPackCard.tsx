import React from 'react';
import { QuizPack } from '../../types';
import { CefrBadge } from '../CefrBadge';
import { SyriaLiberationFlag } from '../SyriaLiberationFlag';
import { hasArabicChars, resolveTextDirection } from '../../utils/gameLogic';
import { sanitizeMediaUrl, summarizeQuizComposition } from '../../utils/quizLogic';

export interface QuizPackCardProps {
  pack: QuizPack;
  isCustomTab: boolean;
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
  onStartSolo,
  onHostLocal,
  onHostCloud,
  onEdit,
  onConvertToFlashcards,
  onExportCsv,
  onDelete,
}) => {
  const comp = summarizeQuizComposition(pack.questions);
  const hasImages = pack.questions.some((item) => Boolean(sanitizeMediaUrl(item.imageUrl)));

  return (
    <article className="card stack-sm quiz-pack-card">
      <div className="row-between">
        <div className="row-wrap">
          <CefrBadge level={pack.cefrLevel} />
          <span className="badge-pill">{comp.total} items</span>
          {pack.isStoryline ? (
            <span className="badge-pill card-soft-amber">📖 Storyline</span>
          ) : null}
          {comp.slides > 0 ? (
            <span className="quiz-type-badge quiz-type-badge-slide">🖼️ {comp.slides} Slides</span>
          ) : null}
          {comp.trueFalse > 0 ? (
            <span className="quiz-type-badge quiz-type-badge-tf">⚖️ {comp.trueFalse} T/F</span>
          ) : null}
          {comp.typeAnswer > 0 ? (
            <span className="quiz-type-badge quiz-type-badge-type">⌨️ {comp.typeAnswer} Type</span>
          ) : null}
          {comp.poll > 0 ? (
            <span className="quiz-type-badge quiz-type-badge-poll">📊 {comp.poll} Poll</span>
          ) : null}
          {hasImages ? <span className="badge-pill">📷 Visuals</span> : null}
          {pack.language === 'AR' ? (
            <span className="badge-pill">
              <SyriaLiberationFlag size="xs" /> AR
            </span>
          ) : null}
          {pack.isOfflineFallback ? (
            <span className="badge-pill card-soft-amber">Offline Draft Mode</span>
          ) : null}
        </div>
        {isCustomTab && onDelete ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-label={`Delete quiz ${pack.title}`}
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
          ⚡ Solo Blitz
        </button>
        <button
          type="button"
          className="btn btn-mint btn-sm"
          onClick={() => onHostLocal(pack)}
        >
          📡 Host Local Room
        </button>
        <button
          type="button"
          className="btn btn-soft btn-sm"
          onClick={() => onHostCloud(pack)}
        >
          ☁️ Cloud Room
        </button>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() => onEdit(pack)}
        >
          {isCustomTab ? '✏️ Edit' : '✏️ Remix'}
        </button>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() => onConvertToFlashcards(pack)}
        >
          🃏 Flashcards
        </button>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          aria-label={`Export ${pack.title} as Kahoot CSV`}
          onClick={() => onExportCsv(pack)}
        >
          CSV ↓
        </button>
      </div>
    </article>
  );
};

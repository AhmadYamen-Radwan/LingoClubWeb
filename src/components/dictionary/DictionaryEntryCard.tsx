import React from 'react';
import { DictionaryEntry } from '../../types';
import { CefrBadge } from '../CefrBadge';
import { AmericanPronunciationControls } from '../AmericanPronunciationControls';
import { DictionaryPronunciationPractice } from '../DictionaryPronunciationPractice';
import { getDictionaryCategoryMeta } from '../../utils/dictionaryCategories';
import {
  getContextualExample,
  getEntryCategoryId,
  getEntryDisplayLevel,
  getRelatedSynonyms,
} from '../../utils/dictionaryStudyHelpers';

interface DictionaryEntryCardProps {
  entry: DictionaryEntry;
  scopePrefix: string;
  isSaved: boolean;
  isArabic: boolean;
  isPracticing: boolean;
  synonymsIndex: Map<string, DictionaryEntry[]>;
  saveBtnLabel: string;
  savedBtnLabel: string;
  onToggleSave: (id: string) => void;
  onTogglePractice: (practiceKey: string) => void;
  onClosePractice: () => void;
  onLookupSynonym: (word: string) => void;
  onPlayClick: () => void;
  onEditCustom?: (entry: DictionaryEntry) => void;
  onDeleteCustom?: (entry: DictionaryEntry) => void;
}

export const DictionaryEntryCard: React.FC<DictionaryEntryCardProps> = ({
  entry,
  scopePrefix,
  isSaved,
  isArabic,
  isPracticing,
  synonymsIndex,
  saveBtnLabel,
  savedBtnLabel,
  onToggleSave,
  onTogglePractice,
  onClosePractice,
  onLookupSynonym,
  onPlayClick,
  onEditCustom,
  onDeleteCustom,
}) => {
  const cid = getEntryCategoryId(entry);
  const catMeta = getDictionaryCategoryMeta(cid);
  const displayLevel = getEntryDisplayLevel(entry);
  const example = getContextualExample(entry);
  const synonyms = getRelatedSynonyms(entry, synonymsIndex, 3);
  const practiceKey = `${scopePrefix}:${entry.id}`;

  return (
    <div
      className="card bilingual-pair stack-xs"
      style={{ gap: 6, minWidth: 0, overflowWrap: 'anywhere' }}
    >
      <div className="row-between row-wrap" dir="ltr" style={{ gap: 6, alignItems: 'flex-start' }}>
        <div className="stack-xs" style={{ gap: 2, minWidth: 0, flex: '1 1 150px' }}>
          <div className="row ltr-text" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'baseline' }}>
            <strong className="card-title" style={{ margin: 0 }}>
              <bdi dir="ltr">{entry.english}</bdi>
            </strong>
            {entry.isCustom ? (
              <span className={`dict-custom-badge ${isArabic ? 'arabic-text' : ''}`}>
                {isArabic ? 'مخصصة' : 'Custom'}
              </span>
            ) : null}
            {entry.partOfSpeech ? (
              <span className="xs muted">
                <bdi dir="ltr">({entry.partOfSpeech})</bdi>
              </span>
            ) : null}
          </div>
          <AmericanPronunciationControls
            text={entry.english}
            phonetic={entry.phonetic}
            isArabic={isArabic}
            compact
          />
        </div>
        <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
          <CefrBadge level={displayLevel} />
          <button
            type="button"
            className={`btn btn-sm ${isPracticing ? 'btn-primary' : 'btn-outline'} ${isArabic ? 'arabic-text' : ''}`}
            style={{ minHeight: 30, padding: '2px 8px', fontSize: '0.72rem' }}
            onClick={() => {
              onPlayClick();
              onTogglePractice(practiceKey);
            }}
            aria-label={isArabic ? `تدرّب على نطق ${entry.english}` : `Practice pronouncing ${entry.english}`}
          >
            {isArabic ? '🎤 نطق' : '🎤 Practice'}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${isSaved ? 'btn-mint' : 'btn-outline'} ${isArabic ? 'arabic-text' : ''}`}
            style={{ minHeight: 30, padding: '2px 9px', fontSize: '0.72rem' }}
            onClick={() => onToggleSave(entry.id)}
          >
            {isSaved ? savedBtnLabel : saveBtnLabel}
          </button>
          {entry.isCustom && onEditCustom ? (
            <button
              type="button"
              className="btn btn-sm btn-outline"
              style={{ minHeight: 30, padding: '2px 8px', fontSize: '0.72rem' }}
              aria-label={isArabic ? `تعديل ${entry.english}` : `Edit ${entry.english}`}
              onClick={() => onEditCustom(entry)}
            >
              ✏️
            </button>
          ) : null}
          {entry.isCustom && onDeleteCustom ? (
            <button
              type="button"
              className="btn btn-sm btn-outline"
              style={{ minHeight: 30, padding: '2px 8px', fontSize: '0.72rem', color: 'var(--secondary)' }}
              aria-label={isArabic ? `حذف ${entry.english}` : `Delete ${entry.english}`}
              onClick={() => onDeleteCustom(entry)}
            >
              🗑️
            </button>
          ) : null}
        </div>
      </div>

      <div className="row-between row-wrap" style={{ gap: 6, alignItems: 'baseline' }}>
        <div className="small arabic-text" style={{ lineHeight: 1.55, minWidth: 0, flex: '1 1 180px' }} dir="rtl">
          {(() => {
            const meanings = String(entry.arabic || '')
              .split(/\s*(?:\/|،)\s*/)
              .map((s) => s.trim())
              .filter(Boolean);
            if (meanings.length <= 1) {
              return <strong style={{ fontWeight: 700 }}>{entry.arabic}</strong>;
            }
            const [primary, ...rest] = meanings;
            return (
              <>
                <strong style={{ fontWeight: 700 }}>{primary}</strong>
                {rest.map((m, i) => (
                  <span key={`${m}-${i}`} style={{ fontWeight: 500, color: 'var(--muted)' }}>
                    {' '}
                    <span aria-hidden="true" style={{ opacity: 0.55 }}>·</span>{' '}
                    {m}
                  </span>
                ))}
              </>
            );
          })()}
        </div>
        <span
          className={`xs muted ${isArabic ? 'arabic-text' : ''}`}
          style={{
            padding: '2px 8px',
            borderRadius: 999,
            background: 'var(--surface-soft)',
            border: '1px solid var(--outline-soft)',
            fontWeight: 700,
            whiteSpace: 'nowrap',
          }}
        >
          {catMeta.icon} {isArabic ? catMeta.labelAr : catMeta.labelEn}
        </span>
      </div>

      <div className="stack-xs" style={{ gap: 2 }}>
        <div className="xs muted ltr-text" dir="ltr" style={{ fontStyle: 'italic' }}>
          &ldquo;{example.en}&rdquo;
        </div>
        {example.ar ? (
          <div className="xs muted arabic-text" dir="rtl" style={{ opacity: 0.88 }}>
            {example.ar}
          </div>
        ) : null}
      </div>

      {synonyms.length > 0 ? (
        <div className="row row-wrap" style={{ gap: 5, alignItems: 'center', marginTop: 2 }}>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {isArabic ? 'كلمات قريبة:' : 'Related:'}
          </span>
          {synonyms.map((syn) => (
            <button
              key={syn.id}
              type="button"
              className="chip"
              dir="ltr"
              style={{
                fontSize: '0.7rem',
                padding: '2px 8px',
                minHeight: 24,
              }}
              onClick={() => onLookupSynonym(syn.english)}
              title={syn.arabic}
            >
              <bdi dir="ltr">{syn.english}</bdi>
            </button>
          ))}
        </div>
      ) : null}

      {isPracticing ? (
        <DictionaryPronunciationPractice
          word={entry.english}
          isArabic={isArabic}
          onClose={onClosePractice}
        />
      ) : null}
    </div>
  );
};

import React from 'react';
import { CRIME_MYSTERY_CASES, CURATED_EVIDENCE_CARDS } from '../../data/curatedContent';
import { CefrBadge } from '../CefrBadge';
import { TranslatableText } from '../TranslatableText';

export interface ArcadeEvidenceStageProps {
  evidenceOrder: typeof CURATED_EVIDENCE_CARDS;
  selectedEvidenceId: string;
  evidenceSolvedIds: string[];
  pinnedEvidenceIds: string[];
  evidenceScanned: boolean;
  pickedEvidenceCulprit: string | null;
  isArabic: boolean;
  onSelectCard: (cardId: string) => void;
  onTogglePin: (cardId: string) => void;
  onRunScan: () => void;
  onPickCulprit: (
    suspectName: string,
    culpritName: string,
    card: (typeof CURATED_EVIDENCE_CARDS)[number]
  ) => void;
  onSaveReport: () => void;
}

export const ArcadeEvidenceStage: React.FC<ArcadeEvidenceStageProps> = ({
  evidenceOrder,
  selectedEvidenceId,
  evidenceSolvedIds,
  pinnedEvidenceIds,
  evidenceScanned,
  pickedEvidenceCulprit,
  isArabic,
  onSelectCard,
  onTogglePin,
  onRunScan,
  onPickCulprit,
  onSaveReport,
}) => {
  const selected = evidenceOrder.find((c) => c.id === selectedEvidenceId) || evidenceOrder[0];
  const linkedIdx = CURATED_EVIDENCE_CARDS.findIndex((c) => c.id === selected.id);
  const linkedCase = CRIME_MYSTERY_CASES[Math.max(0, linkedIdx) % CRIME_MYSTERY_CASES.length];
  const culprit = linkedCase.suspects.find((s) => s.isGuilty)?.name || linkedCase.suspects[0].name;
  const isPinned = pinnedEvidenceIds.includes(selected.id);
  const isSolved = evidenceSolvedIds.includes(selected.id);

  return (
    <div className="stack-md">
      <div className="scroll-x">
        {evidenceOrder.map((card) => (
          <button
            key={card.id}
            type="button"
            className={`chip ${selected.id === card.id ? 'selected' : ''}`}
            onClick={() => onSelectCard(card.id)}
          >
            {evidenceSolvedIds.includes(card.id) ? '✅ ' : ''}
            {card.title}
          </button>
        ))}
      </div>

      <div
        className="scenario-briefing-card stack-xs"
        data-testid="evidence-scenario-briefing"
        dir={isArabic ? 'rtl' : 'ltr'}
      >
        <div className="row-between row-wrap">
          <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
            {isArabic ? '🔬 سيناريو ملف الدليل' : '🔬 EVIDENCE FILE SCENARIO'}
          </strong>
          {selected.caseTime ? <span className="badge-pill card-soft-amber">{selected.caseTime}</span> : null}
        </div>
        {selected.caseLocation ? (
          <div className="xs muted">
            {isArabic ? `📍 مكان العثور: ${selected.caseLocation}` : `📍 Recovered At: ${selected.caseLocation}`}
          </div>
        ) : null}
        {selected.incidentBrief ? <div className="small">{selected.incidentBrief}</div> : null}
        {selected.missionObjective ? (
          <div className="xs" style={{ fontWeight: 800, color: 'var(--primary)' }}>
            {isArabic ? `🎯 الهدف: ${selected.missionObjective}` : `🎯 Objective: ${selected.missionObjective}`}
          </div>
        ) : null}
      </div>

      <div className="card stack-sm">
        <div className="row-between row-wrap">
          <div>
            <span className="xs muted">{selected.category}</span>
            <h2 className="card-title" style={{ margin: 0 }}>
              {selected.title}
            </h2>
          </div>
          <div className="row">
            <CefrBadge level={selected.cefrLevel} />
            <button
              type="button"
              className={`chip ${isPinned ? 'selected' : ''}`}
              onClick={() => onTogglePin(selected.id)}
            >
              {isPinned
                ? isArabic ? '📌 مثبّت' : '📌 Pinned'
                : isArabic ? '📍 تثبيت البطاقة' : '📍 Pin Card'}
            </button>
          </div>
        </div>
        <p className="small">{selected.description}</p>
        <div className="card card-soft-primary bilingual-pair">
          <span className="xs muted">{isArabic ? 'دليل جنائي بالإنجليزية' : 'FORENSIC ENGLISH CLUE'}</span>
          <TranslatableText text={selected.englishClue || ''} className="ltr-text" />
          {selected.arabicMeaning ? (
            <span
              dir="rtl"
              className="small arabic-text"
              style={{
                fontWeight: 700,
                paddingTop: 6,
                borderTop: '1px solid rgba(86, 58, 228, 0.16)',
              }}
            >
              {selected.arabicMeaning}
            </span>
          ) : null}
        </div>

        {!evidenceScanned ? (
          <button type="button" className="btn btn-secondary" onClick={onRunScan}>
            {isArabic ? '🔬 تشغيل فحص المختبر الجنائي' : '🔬 Run Forensic Lab Scan'}
          </button>
        ) : (
          <div className="stack-xs">
            <div className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
              {isArabic
                ? `القضية المرتبطة: ${linkedCase.title} — من هو الجاني؟`
                : `LINKED CASE: ${linkedCase.title} — WHO IS THE CULPRIT?`}
            </div>
            <div className="grid-2">
              {linkedCase.suspects.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  disabled={Boolean(pickedEvidenceCulprit) || isSolved}
                  className={`btn btn-outline ${
                    pickedEvidenceCulprit === s.name
                      ? s.name === culprit
                        ? 'card-soft-mint'
                        : 'card-soft-secondary'
                      : ''
                  }`}
                  onClick={() => onPickCulprit(s.name, culprit, selected)}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="row-between" dir={isArabic ? 'rtl' : 'ltr'}>
        <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
          {isArabic
            ? `تم حل ${evidenceSolvedIds.length}/${CURATED_EVIDENCE_CARDS.length} من الأدلة`
            : `Solved ${evidenceSolvedIds.length}/${CURATED_EVIDENCE_CARDS.length} evidence items`}
        </span>
        <button type="button" className="btn btn-primary btn-sm" onClick={onSaveReport}>
          {isArabic ? 'حفظ تقرير المختبر' : 'Save Lab Report'}
        </button>
      </div>
    </div>
  );
};

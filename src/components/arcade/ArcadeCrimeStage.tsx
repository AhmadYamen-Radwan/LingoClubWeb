import React from 'react';
import { CrimeCase } from '../../types';
import { hasArabicChars, resolveTextDirection } from '../../utils/gameLogic';
import { ttsSpeaker } from '../../services/speechMedia';
import { CefrBadge } from '../CefrBadge';
import { TranslatableText } from '../TranslatableText';

export interface ArcadeCrimeStageProps {
  casesPool: CrimeCase[];
  caseIdx: number;
  isArabic: boolean;
  showCaseTip: boolean;
  interrogatedIds: string[];
  pickedSuspectId: string | null;
  onToggleTip: () => void;
  onInterrogate: (suspectId: string) => void;
  onAccuse: (curCase: CrimeCase, suspectId: string) => void;
  onFinishInvestigation: () => void;
  onNextCase: () => void;
}

export const ArcadeCrimeStage: React.FC<ArcadeCrimeStageProps> = ({
  casesPool,
  caseIdx,
  isArabic,
  showCaseTip,
  interrogatedIds,
  pickedSuspectId,
  onToggleTip,
  onInterrogate,
  onAccuse,
  onFinishInvestigation,
  onNextCase,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const curCase = casesPool[caseIdx % casesPool.length];
  if (!curCase) return null;

  return (
    <div dir={isArabic ? 'rtl' : 'ltr'} className={`stack-md ${isArabic ? 'arabic-text' : ''}`}>
      <div className="row-between">
        <span className="badge-pill card-soft-secondary">
          {tr(
            `Case ${caseIdx + 1}/${casesPool.length} · ${curCase.crimeType || 'Investigation'}`,
            `القضية ${caseIdx + 1}/${casesPool.length} · ${curCase.crimeType || 'تحقيق'}`
          )}
        </span>
        <CefrBadge level={curCase.cefrLevel} />
      </div>

      {/* Structured Case Scenario Briefing */}
      <div className="scenario-briefing-card stack-xs" data-testid="crime-scenario-briefing">
        <div className="row-between row-wrap">
          <strong className="small">
            {tr('📁 CASE SCENARIO BRIEFING', '📁 ملخص سيناريو القضية')}
          </strong>
          {curCase.caseTime ? (
            <span className="badge-pill card-soft-amber">{curCase.caseTime}</span>
          ) : null}
        </div>
        {curCase.caseLocation ? (
          <div className="xs muted bidi-auto" dir="auto">
            {tr('📍 Crime Scene:', '📍 موقع الحادث:')} {curCase.caseLocation}
          </div>
        ) : null}
        {curCase.incidentBrief ? <div className="small bidi-auto" dir="auto">{curCase.incidentBrief}</div> : null}
        {curCase.missionObjective ? (
          <div className="xs bidi-auto" dir="auto" style={{ fontWeight: 800, color: 'var(--primary)' }}>
            {tr('🎯 Mission Objective:', '🎯 هدف المهمة:')} {curCase.missionObjective}
          </div>
        ) : null}
      </div>

      <div className="card stack-xs">
        <div className="row-between">
          <h2 className="card-title bidi-auto" dir="auto" style={{ margin: 0 }}>
            {curCase.title}
          </h2>
          <button
            type="button"
            className="btn-icon"
            aria-label={tr('Read case summary aloud', 'قراءة ملخص القضية بصوت عالٍ')}
            onClick={() => ttsSpeaker.speak(`${curCase.title}. ${curCase.crimeSceneSummary || ''}`)}
          >
            🔊
          </button>
        </div>
        <TranslatableText text={curCase.crimeSceneSummary || curCase.summary || ''} />
        <div className="row row-wrap">
          <button type="button" className="chip" onClick={onToggleTip}>
            {showCaseTip
              ? tr('Hide Clue Tip', 'إخفاء التلميح')
              : tr('💡 Detective Tip', '💡 تلميح المحقق')}
          </button>
        </div>
        {showCaseTip ? (
          <div className="card card-soft-amber bilingual-pair">
            <div className="xs ltr-text" dir="ltr">
              {curCase.detectiveClue}
            </div>
            <div
              dir={resolveTextDirection(curCase.vocabularyTip)}
              className={`xs muted ${hasArabicChars(curCase.vocabularyTip) ? 'arabic-text' : 'bidi-auto'}`}
            >
              {curCase.vocabularyTip}
            </div>
          </div>
        ) : null}
      </div>

      <div className="stack-sm">
        {curCase.suspects.map((sus) => {
          const interrogated = interrogatedIds.includes(sus.id);
          const chosen = pickedSuspectId === sus.id;
          return (
            <div
              key={sus.id}
              className={`card stack-xs ${
                pickedSuspectId
                  ? sus.isGuilty
                    ? 'card-soft-mint'
                    : chosen
                    ? 'card-soft-secondary'
                    : ''
                  : ''
              }`}
            >
              <div className="row-between row-wrap">
                <div>
                  <div className="card-title bidi-auto" dir="auto" style={{ margin: 0 }}>
                    {sus.name}
                  </div>
                  <span className="xs muted bidi-auto" dir="auto">{sus.role}</span>
                </div>
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => onInterrogate(sus.id)}
                  >
                    {interrogated
                      ? tr('Questioned', 'تم التحقيق')
                      : tr('🔍 Interrogate', '🔍 استجواب')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={Boolean(pickedSuspectId)}
                    onClick={() => onAccuse(curCase, sus.id)}
                  >
                    {tr('Accuse', 'اتهام')}
                  </button>
                </div>
              </div>
              <div className="small muted bidi-auto" dir="auto">
                {tr('Alibi:', 'حجة الغياب:')} {sus.alibi}
              </div>
              {interrogated ? (
                <div className="small bidi-auto" dir="auto" style={{ color: 'var(--secondary)', fontWeight: 700 }}>
                  {tr('Detail:', 'التفاصيل:')} {sus.suspiciousDetail}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {pickedSuspectId ? (
        <div className="row-between row-wrap">
          <button
            type="button"
            className="btn btn-outline"
            onClick={onFinishInvestigation}
          >
            {tr('Finish Investigation', 'إنهاء التحقيق')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onNextCase}
          >
            {tr('Next Case →', 'القضية التالية ←')}
          </button>
        </div>
      ) : null}
    </div>
  );
};

import React from 'react';
import { CEFR_LEVELS } from '../../utils/constants';
import {
  CATEGORY_LABELS,
  CATEGORY_LABELS_AR,
  SpeakingChallenge,
  SpeakingChallengeCategory,
  SpeakingCompetitor,
} from '../../utils/speakingCompetition';
import { resolveTextDirection } from '../../utils/gameLogic';
import { ttsSpeaker } from '../../services/speechMedia';
import { CefrBadge } from '../CefrBadge';

export interface SpeakingDuelSetupPanelProps {
  isArabic: boolean;
  players: SpeakingCompetitor[];
  cefrFilter: string;
  categoryFilter: string;
  totalRounds: number;
  turnSec: number;
  freshTopicEachTurn: boolean;
  currentChallenge: SpeakingChallenge;
  showArabicCue: boolean;
  selectedTargetWords: string[];
  onAddPlayer: () => void;
  onUpdatePlayerName: (id: string, name: string) => void;
  onRemovePlayer: (id: string) => void;
  onSetCefrFilter: (val: string) => void;
  onSetCategoryFilter: (val: string) => void;
  onSetTotalRounds: (r: number) => void;
  onSetTurnSec: (sec: number) => void;
  onSetFreshTopicEachTurn: (fresh: boolean) => void;
  onRollChallenge: (nextCefr?: string, nextCat?: string) => void;
  onToggleTargetWord: (word: string) => void;
  onStartDuel: () => void;
}

export const SpeakingDuelSetupPanel: React.FC<SpeakingDuelSetupPanelProps> = ({
  isArabic,
  players,
  cefrFilter,
  categoryFilter,
  totalRounds,
  turnSec,
  freshTopicEachTurn,
  currentChallenge,
  showArabicCue,
  selectedTargetWords,
  onAddPlayer,
  onUpdatePlayerName,
  onRemovePlayer,
  onSetCefrFilter,
  onSetCategoryFilter,
  onSetTotalRounds,
  onSetTurnSec,
  onSetFreshTopicEachTurn,
  onRollChallenge,
  onToggleTargetWord,
  onStartDuel,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const categoryLabel = (cat: SpeakingChallengeCategory | 'ALL') =>
    isArabic ? CATEGORY_LABELS_AR[cat] || CATEGORY_LABELS[cat] : CATEGORY_LABELS[cat];

  return (
    <div className="stack-md" dir={isArabic ? 'rtl' : 'ltr'}>
      {/* Players Roster Setup */}
      <section className="card stack-md">
        <div className="row-between row-wrap">
          <div className="stack-xs" style={{ gap: 2 }}>
            <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {isArabic ? (
                <>
                  1. المتحدثون المتنافسون <bdi dir="ltr">({players.length}/4)</bdi>
                </>
              ) : (
                `1. Competing Speakers (${players.length}/4)`
              )}
            </h2>
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
              {tr(
                'Enter 2 to 4 players to battle round by round with fresh scenarios every turn',
                'أضف من 2 إلى 4 لاعبين للتنافس جولةً بجولة مع سيناريوهات جديدة'
              )}
            </span>
          </div>
          {players.length < 4 ? (
            <button
              type="button"
              className={`btn btn-soft btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={onAddPlayer}
              data-testid="add-speaker-btn"
            >
              {tr('+ Add Player', '+ إضافة لاعب')}
            </button>
          ) : null}
        </div>

        <div className="grid-2">
          {players.map((pl, idx) => (
            <div key={pl.id} className="row" style={{ gap: 8 }}>
              <span
                aria-hidden="true"
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: '50%',
                  background: pl.accentColor,
                  flexShrink: 0,
                }}
              />
              <input
                type="text"
                dir="auto"
                className="field flex-1"
                value={pl.name}
                onChange={(e) => onUpdatePlayerName(pl.id, e.target.value)}
                aria-label={tr(`Speaker ${idx + 1} name`, `اسم المتحدث ${idx + 1}`)}
                placeholder={tr(`Speaker ${idx + 1}`, `المتحدث ${idx + 1}`)}
                maxLength={28}
              />
              {players.length > 2 ? (
                <button
                  type="button"
                  className="btn-icon"
                  aria-label={tr(`Remove ${pl.name}`, `حذف ${pl.name}`)}
                  onClick={() => onRemovePlayer(pl.id)}
                >
                  ✕
                </button>
              ) : null}
            </div>
          ))}
        </div>

        {/* Topic Filters & Match Rules */}
        <div className="grid-2">
          <div className="stack-xs">
            <span className={`field-label ${isArabic ? 'arabic-text' : ''}`}>
              {tr('Topic & Scenario Filter', 'تصفية الموضوع والسيناريو')}
            </span>
            <div className="select-row">
              <select
                className="field"
                aria-label={tr('Speaking CEFR filter', 'مستوى CEFR للمحادثة')}
                value={cefrFilter}
                onChange={(e) => {
                  const next = e.target.value;
                  onSetCefrFilter(next);
                  onRollChallenge(next, categoryFilter);
                }}
              >
                <option value="ALL">{tr('All CEFR Levels', 'كل مستويات CEFR')}</option>
                {CEFR_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {tr(`Level ${lvl}`, `المستوى ${lvl}`)}
                  </option>
                ))}
              </select>
              <select
                className="field"
                aria-label={tr('Speaking scenario category', 'فئة سيناريو المحادثة')}
                value={categoryFilter}
                onChange={(e) => {
                  const next = e.target.value;
                  onSetCategoryFilter(next);
                  onRollChallenge(cefrFilter, next);
                }}
              >
                {(Object.keys(CATEGORY_LABELS) as Array<SpeakingChallengeCategory | 'ALL'>).map(
                  (cat) => (
                    <option key={cat} value={cat}>
                      {categoryLabel(cat)}
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          <div className="stack-xs">
            <span className={`field-label ${isArabic ? 'arabic-text' : ''}`}>
              {tr('Rounds & Turn Timer', 'الجولات ومدة الدور')}
            </span>
            <div className="row-wrap">
              {[1, 2, 3].map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`chip ${totalRounds === r ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => onSetTotalRounds(r)}
                >
                  {isArabic
                    ? r === 1
                      ? 'جولة واحدة'
                      : `${r} جولات`
                    : `${r} ${r === 1 ? 'Round' : 'Rounds'}`}
                </button>
              ))}
              {[30, 45, 60].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  className={`chip ${turnSec === sec ? 'selected' : ''} tabular-nums`}
                  onClick={() => onSetTurnSec(sec)}
                >
                  {isArabic ? `${sec} ث` : `${sec}s`}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="row-between row-wrap">
          <div className="row-wrap">
            <button
              type="button"
              className={`chip ${freshTopicEachTurn ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => onSetFreshTopicEachTurn(true)}
            >
              {tr('Fresh Topic Each Turn', 'موضوع جديد لكل دور')}
            </button>
            <button
              type="button"
              className={`chip ${!freshTopicEachTurn ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => onSetFreshTopicEachTurn(false)}
            >
              {tr('Same Topic Head-to-Head', 'نفس الموضوع للجميع')}
            </button>
          </div>
        </div>
      </section>

      {/* Preview Random Topic & Scenario Card */}
      <section className="card card-soft-primary stack-sm" data-testid="random-topic-card">
        <div className="row-between row-wrap">
          <div className="stack-xs" style={{ gap: 2 }}>
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
              {tr('RANDOM TOPIC & SCENARIO PREVIEW · ', 'معاينة الموضوع والسيناريو · ')}
              {categoryLabel(currentChallenge.category)}
            </span>
            <h3 className="section-title" style={{ margin: 0 }} dir={resolveTextDirection(currentChallenge.title)}>
              {currentChallenge.title}
            </h3>
          </div>
          <div className="row-wrap">
            <CefrBadge level={currentChallenge.cefrLevel} />
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => onRollChallenge()}
              data-testid="roll-random-topic-btn"
            >
              {tr('🎲 Roll New Topic', '🎲 موضوع عشوائي جديد')}
            </button>
          </div>
        </div>
        <p className="small" dir="ltr" style={{ margin: 0, fontWeight: 600 }}>
          {currentChallenge.topicPrompt}
        </p>
        <div className="card card-soft-amber small" dir="ltr" style={{ padding: 12, fontWeight: 700 }}>
          {currentChallenge.scenarioTwist}
        </div>
        {showArabicCue ? (
          <p className="small muted arabic-text" dir="rtl" style={{ margin: 0 }}>
            {currentChallenge.arabicCue}
          </p>
        ) : null}
        <div className="stack-xs">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {tr(
              'Target Pronunciation Words (tap to toggle or listen before starting):',
              'كلمات النطق المستهدفة (اضغط للاختيار أو الاستماع قبل البدء):'
            )}
          </span>
          <div className="target-word-grid" dir="ltr">
            {currentChallenge.targetWords.map((w) => {
              const isSelected = selectedTargetWords.includes(w);
              return (
                <div
                  key={w}
                  className={`target-word-item ${isSelected ? 'is-selected' : 'is-muted'}`}
                >
                  <button
                    type="button"
                    className="target-word-toggle"
                    aria-pressed={isSelected}
                    onClick={() => onToggleTargetWord(w)}
                  >
                    <span>{isSelected ? '✓' : '+'}</span>
                    <span>{w}</span>
                  </button>
                  <button
                    type="button"
                    className="target-word-tts"
                    aria-label={tr(`Hear pronunciation of ${w}`, `استمع لنطق ${w}`)}
                    onClick={() => ttsSpeaker.speak(w, { lang: 'en-US', rate: 0.95 })}
                  >
                    🔊
                  </button>
                  <button
                    type="button"
                    className="target-word-replay-slow"
                    aria-label={tr(`Hear slow pronunciation of ${w}`, `استمع لنطق ${w} ببطء`)}
                    onClick={() => ttsSpeaker.speak(w, { lang: 'en-US', rate: 0.72 })}
                  >
                    🐢 0.72x
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <button
        type="button"
        className={`btn btn-primary btn-lg ${isArabic ? 'arabic-text' : ''}`}
        onClick={onStartDuel}
        data-testid="start-speaking-duel-btn"
      >
        {tr('▶ Start Speaking Competition', '▶ ابدأ منافسة المحادثة')}
      </button>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  ACHIEVEMENT_RANKS,
  AchievementCategory,
  evaluateAchievementSystem,
  getRankDisplayTagline,
  getRankDisplayTitle,
} from '../utils/achievementSystem';

type FilterTab = 'ALL' | AchievementCategory;

export const AchievementSystem: React.FC = () => {
  const {
    profile,
    weeklyProgress,
    cardMasteryMap,
    sessions,
    language,
    isArabic,
    sfx,
  } = useApp();

  const tr = (en: string, ar: string) => (isArabic ? ar : en);
  const uiLanguage = language;

  const [filter, setFilter] = useState<FilterTab>('ALL');

  const system = useMemo(
    () =>
      evaluateAchievementSystem({
        profile,
        weeklyProgress,
        cardMasteryMap,
        sessions,
        lang: uiLanguage,
      }),
    [cardMasteryMap, profile, sessions, uiLanguage, weeklyProgress]
  );

  const visibleBadges = useMemo(() => {
    if (filter === 'ALL') return system.badges;
    return system.badges.filter((b) => b.category === filter);
  }, [filter, system.badges]);

  const { metrics, currentRank, nextRank, rankProgressPct, wordsToNextRank, lessonsToNextRank } =
    system;

  const nextWordsTarget = nextRank ? nextRank.minLearnedWords : currentRank.minLearnedWords;
  const nextLessonsTarget = nextRank
    ? nextRank.minCompletedLessons
    : currentRank.minCompletedLessons;
  const wordsBarPct =
    nextWordsTarget > 0
      ? Math.min(100, Math.round((metrics.learnedWords / nextWordsTarget) * 100))
      : 100;
  const lessonsBarPct =
    nextLessonsTarget > 0
      ? Math.min(100, Math.round((metrics.completedLessons / nextLessonsTarget) * 100))
      : 100;

  return (
    <section
      className={`card stack-md ${isArabic ? 'arabic-text' : ''}`}
      dir={isArabic ? 'rtl' : 'ltr'}
      aria-label={tr('Achievement System and Mastery Ranks', 'نظام الإنجازات والرتب')}
      data-testid="achievement-system"
    >
      {/* Header & Unlock Summary */}
      <div className="row-between row-wrap">
        <div className="stack-xs" style={{ gap: 2 }}>
          <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {tr('🎖️ Achievement & Rank System', '🎖️ نظام الإنجازات والرتب')}
          </h2>
          <span className="xs muted">
            {tr(
              'Earn rank titles and badges from your learned words & completed lessons',
              'اربح ألقاباً وأوسمة بناءً على مجموع كلماتك المتعلَّمة ودروسك المكتملة'
            )}
          </span>
        </div>
        <span className="badge-pill card-soft-amber mono" data-testid="achievement-unlocked-count">
          {system.unlockedCount}/{system.totalBadges} {tr('unlocked', 'مفتوح')}
        </span>
      </div>

      {/* Rank Title Crest & Dual Progress (Learned Words + Completed Lessons) */}
      <div className="achievement-rank-hero" data-testid="achievement-rank-card">
        <div className="row-between row-wrap">
          <div className="row" style={{ gap: 12 }}>
            <div className="achievement-rank-crest" aria-hidden="true">
              {currentRank.icon}
            </div>
            <div className="stack-xs" style={{ gap: 2 }}>
              <span className="xs muted" style={{ fontWeight: 800, textTransform: 'uppercase' }}>
                {tr('Current Mastery Rank', 'الرتبة الحالية')} · {tr(`Tier ${currentRank.tier}/${ACHIEVEMENT_RANKS.length}`, `المستوى ${currentRank.tier}/${ACHIEVEMENT_RANKS.length}`)}
              </span>
              <h3 className="section-title" style={{ margin: 0 }} data-testid="achievement-rank-title">
                {getRankDisplayTitle(currentRank, uiLanguage)}
              </h3>
              <span className="xs muted">{getRankDisplayTagline(currentRank, uiLanguage)}</span>
            </div>
          </div>

          <div className="achievement-rank-next">
            {nextRank ? (
              <>
                <span className="xs muted" style={{ fontWeight: 700 }}>
                  {tr('Next Rank', 'الرتبة التالية')}
                </span>
                <strong className="small">
                  {nextRank.icon} {getRankDisplayTitle(nextRank, uiLanguage)}
                </strong>
                <span className="xs mono muted">{rankProgressPct}%</span>
              </>
            ) : (
              <strong className="small">
                👑 {tr('Top Rank Achieved!', 'وصلت للقمة!')}
              </strong>
            )}
          </div>
        </div>

        {/* Dual Metrics Breakdown */}
        <div className="achievement-dual-bars">
          <div className="achievement-meter-box">
            <div className="row-between">
              <span className="xs" style={{ fontWeight: 800 }}>
                📚 {tr('Learned Words', 'الكلمات المتعلَّمة')}
              </span>
              <span className="xs mono tabular-nums" style={{ fontWeight: 800 }} data-testid="achievement-learned-words">
                {metrics.learnedWords}
                {nextRank ? ` / ${nextRank.minLearnedWords}` : ''}
              </span>
            </div>
            <div className="progress-track">
              <div className="progress-fill mint" style={{ width: `${wordsBarPct}%` }} />
            </div>
            <span className="xs muted">
              {nextRank && wordsToNextRank > 0
                ? isArabic
                  ? `متبقٍ ${wordsToNextRank} كلمة للرتبة التالية`
                  : `${wordsToNextRank} more words for ${getRankDisplayTitle(nextRank, uiLanguage)}`
                : tr('Word requirement met!', 'حقّقت شرط الكلمات!')}
            </span>
          </div>

          <div className="achievement-meter-box">
            <div className="row-between">
              <span className="xs" style={{ fontWeight: 800 }}>
                ✅ {tr('Completed Lessons', 'الدروس المكتملة')}
              </span>
              <span className="xs mono tabular-nums" style={{ fontWeight: 800 }} data-testid="achievement-completed-lessons">
                {metrics.completedLessons}
                {nextRank ? ` / ${nextRank.minCompletedLessons}` : ''}
              </span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${lessonsBarPct}%` }} />
            </div>
            <span className="xs muted">
              {nextRank && lessonsToNextRank > 0
                ? isArabic
                  ? `متبقٍ ${lessonsToNextRank} درس للرتبة التالية`
                  : `${lessonsToNextRank} more lessons for ${getRankDisplayTitle(nextRank, uiLanguage)}`
                : tr('Lesson requirement met!', 'حقّقت شرط الدروس!')}
            </span>
          </div>
        </div>

        {/* Rank Ladder Strip */}
        <div className="achievement-ladder">
          {ACHIEVEMENT_RANKS.map((tier) => {
            const reached = currentRank.tier >= tier.tier;
            const isCurrent = currentRank.id === tier.id;
            return (
              <div
                key={tier.id}
                className={`achievement-ladder-step ${isCurrent ? 'is-current' : reached ? 'is-reached' : ''}`}
              >
                <span aria-hidden="true">{tier.icon}</span>
                <span className="xs" style={{ fontWeight: isCurrent ? 900 : 700 }}>
                  {getRankDisplayTitle(tier, uiLanguage)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Category Filter */}
      <div className="row-wrap" role="tablist" aria-label={tr('Filter achievements', 'تصفية الإنجازات')}>
        {(
          [
            ['ALL', tr('All Milestones', 'كل الإنجازات')],
            ['WORDS', tr('Learned Words', 'الكلمات')],
            ['LESSONS', tr('Completed Lessons', 'الدروس')],
            ['MASTERY', tr('Rank Mastery', 'الرتب')],
          ] as Array<[FilterTab, string]>
        ).map(([tabKey, label]) => (
          <button
            key={tabKey}
            type="button"
            role="tab"
            aria-selected={filter === tabKey}
            data-testid={`achievement-filter-${tabKey.toLowerCase()}`}
            className={`chip ${filter === tabKey ? 'selected' : ''}`}
            onClick={() => {
              sfx.playClick();
              setFilter(tabKey);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Achievement Badges Grid */}
      <div className="achievement-grid">
        {visibleBadges.map((badge) => (
          <div
            key={badge.id}
            className={`achievement-card ${badge.unlocked ? 'is-unlocked' : ''}`}
            data-testid={`achievement-badge-${badge.id}`}
          >
            <div className="row-between">
              <span style={{ fontSize: '1.5rem' }} aria-hidden="true">
                {badge.icon}
              </span>
              <span
                className="srs-pill"
                style={
                  badge.unlocked
                    ? {
                        background: 'var(--tertiary-soft)',
                        color: 'var(--on-tertiary-soft)',
                        borderColor: 'var(--tertiary)',
                      }
                    : undefined
                }
              >
                {badge.unlocked ? tr('UNLOCKED', 'مفتوح') : `${badge.progressPct}%`}
              </span>
            </div>
            <strong className="small">{badge.displayTitle}</strong>
            <span className="xs muted">{badge.displayDescription}</span>
            <div className="progress-track" style={{ marginTop: 'auto' }}>
              <div
                className={`progress-fill ${badge.unlocked ? 'mint' : ''}`}
                style={{ width: `${badge.progressPct}%` }}
              />
            </div>
            <span className="xs mono muted">
              {badge.wordsTarget > 0
                ? `${badge.wordsCurrent}/${badge.wordsTarget} ${tr('words', 'كلمة')}`
                : ''}
              {badge.wordsTarget > 0 && badge.lessonsTarget > 0 ? ' · ' : ''}
              {badge.lessonsTarget > 0
                ? `${badge.lessonsCurrent}/${badge.lessonsTarget} ${tr('lessons', 'درس')}`
                : ''}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
};

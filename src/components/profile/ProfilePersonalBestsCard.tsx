import React, { useMemo } from 'react';
import { AppRoute } from '../../types';
import { loadDictQuizStats, loadSpeedMatchStats } from '../../utils/coreLearningStats';
import { loadAllAudiobookProgress } from '../../utils/audiobookBookmarks';
import {
  computePersonalBestsSummary,
  computeQuickReviewSuggestion,
} from '../../utils/profileInsights';

interface ProfilePersonalBestsCardProps {
  mistakesCount: number;
  isArabic: boolean;
  onNavigate: (route: AppRoute) => void;
}

export const ProfilePersonalBestsCard: React.FC<ProfilePersonalBestsCardProps> = ({
  mistakesCount,
  isArabic,
  onNavigate,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);

  const summary = useMemo(
    () =>
      computePersonalBestsSummary(
        loadSpeedMatchStats(),
        loadDictQuizStats(),
        loadAllAudiobookProgress()
      ),
    []
  );

  const suggestion = useMemo(
    () => computeQuickReviewSuggestion(mistakesCount, summary),
    [mistakesCount, summary]
  );

  const suggestionCopy =
    suggestion.kind === 'MISTAKES'
      ? {
          title: tr(
            `Review ${suggestion.count} saved mistake${suggestion.count === 1 ? '' : 's'}`,
            `راجع ${suggestion.count} من الأخطاء المحفوظة`
          ),
          cta: tr('Open Home Review', 'افتح المراجعة'),
        }
      : suggestion.kind === 'DICT_QUIZ'
        ? {
            title: tr('Try a 5-word Dictionary Speed Quiz', 'جرّب اختبار القاموس السريع (5 كلمات)'),
            cta: tr('Play Quiz', 'ابدأ الاختبار'),
          }
        : suggestion.kind === 'SPEED_MATCH'
          ? {
              title: tr('Set your first Speed Match best time', 'سجّل أول رقم قياسي في تحدي السرعة'),
              cta: tr('Play Match', 'ابدأ التحدي'),
            }
          : {
              title: tr('Jump back into Bilingual Stories', 'تابع القراءة في القصص المسموعة'),
              cta: tr('Open Stories', 'افتح القصص'),
            };

  return (
    <section
      className="card stack-md"
      dir={isArabic ? 'rtl' : 'ltr'}
      data-testid="profile-personal-bests"
    >
      <div className="row-between row-wrap" style={{ gap: 8 }}>
        <div className="stack-xs" style={{ gap: 2 }}>
          <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {tr('🏅 Personal Bests & Study Recap', '🏅 أرقامك القياسية وملخص المذاكرة')}
          </h2>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
            {tr(
              'Saved locally on this device with quick replay shortcuts.',
              'محفوظة محلياً على هذا الجهاز مع اختصارات إعادة سريعة.'
            )}
          </span>
        </div>
      </div>

      <div className="grid-3" style={{ gap: 10 }}>
        <div className="card card-soft-mint stack-xs" style={{ padding: 14, gap: 6 }}>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {tr('⚡ Speed Match Best', '⚡ أسرع وقت في المطابقة')}
          </span>
          <strong className="stat-num tabular-nums" style={{ fontSize: '1.45rem' }}>
            <bdi dir="ltr" className="mono">
              {summary.bestSpeedMatchSec !== null ? `${summary.bestSpeedMatchSec}s` : '—'}
            </bdi>
          </strong>
          <span className={`xs muted tabular-nums ${isArabic ? 'arabic-text' : ''}`}>
            <bdi dir="ltr" className="mono">{summary.speedMatchWins}</bdi>{' '}
            {tr('wins · best streak', 'فوز · أفضل سلسلة')}{' '}
            <bdi dir="ltr" className="mono">{summary.speedMatchBestWinStreak}</bdi>
          </span>
          <button
            type="button"
            className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
            style={{ marginTop: 4 }}
            onClick={() => onNavigate('cards')}
          >
            {tr('↻ Quick Replay', '↻ العب مجدداً')}
          </button>
        </div>

        <div className="card card-soft-amber stack-xs" style={{ padding: 14, gap: 6 }}>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {tr('📖 Dictionary Quiz Streak', '📖 سلسلة اختبار القاموس')}
          </span>
          <strong className="stat-num tabular-nums" style={{ fontSize: '1.45rem' }}>
            <bdi dir="ltr" className="mono">{summary.dictBestStreak}</bdi>
          </strong>
          <span className={`xs muted tabular-nums ${isArabic ? 'arabic-text' : ''}`}>
            <bdi dir="ltr" className="mono">{summary.dictRoundsCompleted}</bdi>{' '}
            {tr('rounds completed', 'جولات مكتملة')}
          </span>
          <button
            type="button"
            className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
            style={{ marginTop: 4 }}
            onClick={() => onNavigate('dictionary')}
          >
            {tr('⚡ Open Quiz', '⚡ افتح الاختبار')}
          </button>
        </div>

        <div className="card card-soft-primary stack-xs" style={{ padding: 14, gap: 6 }}>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 700 }}>
            {tr('🎧 Stories & Bookmarks', '🎧 القصص والعلامات المرجعية')}
          </span>
          <strong className="stat-num tabular-nums" style={{ fontSize: '1.45rem' }}>
            <bdi dir="ltr" className="mono">{summary.storiesQuizzed}</bdi>
          </strong>
          <span className={`xs muted tabular-nums ${isArabic ? 'arabic-text' : ''}`}>
            <bdi dir="ltr" className="mono">{summary.storiesPerfectQuizzes}</bdi>{' '}
            {tr('perfect ·', 'كاملة ·')}{' '}
            <bdi dir="ltr" className="mono">{summary.totalStoryBookmarks}</bdi>{' '}
            {tr('saved', 'علامة')}
          </span>
          <button
            type="button"
            className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
            style={{ marginTop: 4 }}
            onClick={() => onNavigate('audiobooks')}
          >
            {tr('🎧 Continue Reading', '🎧 تابع القراءة')}
          </button>
        </div>
      </div>

      <div
        className="card row-between row-wrap"
        style={{ padding: '12px 14px', background: 'var(--surface-soft)', gap: 10 }}
        data-testid="profile-smart-suggestion"
      >
        <div className="stack-xs" style={{ gap: 2 }}>
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
            {tr('SMART NEXT STEP', 'الخطوة المقترحة الآن')}
          </span>
          <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
            {suggestionCopy.title}
          </strong>
        </div>
        <button
          type="button"
          className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
          onClick={() => onNavigate(suggestion.targetRoute)}
        >
          {suggestionCopy.cta}
        </button>
      </div>
    </section>
  );
};

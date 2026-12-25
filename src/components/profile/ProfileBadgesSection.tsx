import React, { useMemo, useState } from 'react';
import { AppRoute } from '../../types';
import { LINGO_BADGES } from '../../utils/constants';

interface ProfileBadgesSectionProps {
  earnedBadges: string[];
  isArabic: boolean;
  heading: string;
  subtitle: string;
  badgeUnlockedLabel: string;
  badgeLockedLabel: string;
  badgeCopy: Record<string, { title: string; criteria: string } | undefined>;
  onNavigate: (route: AppRoute) => void;
  onPlayClick: () => void;
}

export const ProfileBadgesSection: React.FC<ProfileBadgesSectionProps> = ({
  earnedBadges,
  isArabic,
  heading,
  subtitle,
  badgeUnlockedLabel,
  badgeLockedLabel,
  badgeCopy,
  onNavigate,
  onPlayClick,
}) => {
  const [badgeFilter, setBadgeFilter] = useState<'ALL' | 'EARNED' | 'LOCKED'>('ALL');
  const earnedCount = earnedBadges.length;
  const lockedCount = Math.max(0, LINGO_BADGES.length - earnedCount);

  const filteredBadges = useMemo(() => {
    if (badgeFilter === 'EARNED') return LINGO_BADGES.filter((b) => earnedBadges.includes(b.id));
    if (badgeFilter === 'LOCKED') return LINGO_BADGES.filter((b) => !earnedBadges.includes(b.id));
    return LINGO_BADGES;
  }, [badgeFilter, earnedBadges]);

  return (
    <section className="card stack-sm" data-testid="profile-badges-section">
      <div className="row-between row-wrap">
        <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
          {heading}
        </h2>
        <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>{subtitle}</span>
      </div>
      <div className="row-wrap" role="group" aria-label={isArabic ? 'تصفية الأوسمة' : 'Filter badges'}>
        {(
          [
            ['ALL', isArabic ? 'الكل' : 'All', LINGO_BADGES.length],
            ['EARNED', isArabic ? 'مكتسبة' : 'Earned', earnedCount],
            ['LOCKED', isArabic ? 'مقفلة' : 'Locked', lockedCount],
          ] as const
        ).map(([key, label, count]) => (
          <button
            key={key}
            type="button"
            aria-pressed={badgeFilter === key}
            data-testid={`profile-badge-filter-${key.toLowerCase()}`}
            className={`chip ${badgeFilter === key ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => {
              onPlayClick();
              setBadgeFilter(key);
            }}
          >
            {label} (<bdi dir="ltr" className="mono">{count}</bdi>)
          </button>
        ))}
      </div>
      {filteredBadges.length === 0 ? (
        <div className="card card-soft-primary stack-sm" style={{ padding: 16 }}>
          <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
            {badgeFilter === 'EARNED'
              ? isArabic ? 'لم تكسب أي وسام بعد' : 'No badges earned yet'
              : isArabic ? 'أحسنت! فتحت كل الأوسمة' : 'Nice! You unlocked every badge'}
          </strong>
          <p className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {badgeFilter === 'EARNED'
              ? isArabic
                ? 'أكمل مسابقة أو جولة أركيد لفتح أول وسام لك.'
                : 'Finish a quiz or Arcade round to unlock your first badge.'
              : isArabic
                ? 'كل أوسمة النادي مكتملة الآن.'
                : 'All club badges are now unlocked.'}
          </p>
          <div className="row-wrap">
            <button
              type="button"
              className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => onNavigate('quiz')}
            >
              {isArabic ? 'ابدأ مسابقة' : 'Start a Quiz'}
            </button>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => setBadgeFilter('ALL')}
            >
              {isArabic ? 'عرض كل الأوسمة' : 'Show All Badges'}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid-3">
          {filteredBadges.map((badge) => {
            const earned = earnedBadges.includes(badge.id);
            const copy = badgeCopy[badge.id];
            return (
              <div
                key={badge.id}
                className={`card stack-xs ${earned ? 'card-soft-amber' : ''}`}
                style={{ opacity: earned ? 1 : 0.62, padding: 14 }}
              >
                <div className="row-between">
                  <span style={{ fontSize: '1.55rem' }} aria-hidden="true">{badge.icon}</span>
                  <span
                    className={`badge-pill ${isArabic ? 'arabic-text' : ''}`}
                    style={{
                      background: earned ? 'var(--accent)' : 'var(--surface-variant)',
                      color: earned ? '#171625' : 'var(--muted)',
                    }}
                  >
                    {earned ? badgeUnlockedLabel : badgeLockedLabel}
                  </span>
                </div>
                <strong className={`small ${isArabic ? 'arabic-text' : ''}`}>
                  {copy?.title || badge.title}
                </strong>
                <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                  {copy?.criteria || badge.criteria}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

import React, { useMemo, useState } from 'react';
import { AppRoute, SessionRecord } from '../../types';
import { CefrBadge } from '../CefrBadge';
import { hasArabicChars, resolveTextDirection } from '../../utils/gameLogic';
import { formatRelTimeLocalized, AppLanguage } from '../../utils/i18n';

interface ProfileActivitySectionProps {
  sessions: SessionRecord[];
  language: AppLanguage;
  isArabic: boolean;
  heading: string;
  countLabel: (count: number) => string;
  emptyText: string;
  ptsUnit: string;
  activityLabels: Record<string, string>;
  onNavigate: (route: AppRoute) => void;
  onPlayClick: () => void;
}

export const ProfileActivitySection: React.FC<ProfileActivitySectionProps> = ({
  sessions,
  language,
  isArabic,
  heading,
  countLabel,
  emptyText,
  ptsUnit,
  activityLabels,
  onNavigate,
  onPlayClick,
}) => {
  const [activityFilter, setActivityFilter] = useState<string>('ALL');

  const activityTypes = useMemo(() => {
    const counts = new Map<string, number>();
    sessions.forEach((s) => {
      const key = String(s.activityType || '').toUpperCase() || 'OTHER';
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return Array.from(counts.entries());
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    if (activityFilter === 'ALL') return sessions;
    return sessions.filter(
      (s) => (String(s.activityType || '').toUpperCase() || 'OTHER') === activityFilter
    );
  }, [activityFilter, sessions]);

  return (
    <section className="card stack-sm" data-testid="profile-activity-section">
      <div className="row-between row-wrap">
        <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
          {heading}
        </h2>
        <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
          {countLabel(filteredSessions.length)}
        </span>
      </div>
      {activityTypes.length > 1 ? (
        <div className="row-wrap" role="group" aria-label={isArabic ? 'تصفية سجل النشاط' : 'Filter activity log'}>
          <button
            type="button"
            aria-pressed={activityFilter === 'ALL'}
            data-testid="profile-activity-filter-all"
            className={`chip ${activityFilter === 'ALL' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => {
              onPlayClick();
              setActivityFilter('ALL');
            }}
          >
            {isArabic ? 'الكل' : 'All'} (<bdi dir="ltr" className="mono">{sessions.length}</bdi>)
          </button>
          {activityTypes.map(([typeKey, count]) => (
            <button
              key={typeKey}
              type="button"
              aria-pressed={activityFilter === typeKey}
              data-testid={`profile-activity-filter-${typeKey.toLowerCase()}`}
              className={`chip ${activityFilter === typeKey ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => {
                onPlayClick();
                setActivityFilter(typeKey);
              }}
            >
              {activityLabels[typeKey] || typeKey} (<bdi dir="ltr" className="mono">{count}</bdi>)
            </button>
          ))}
        </div>
      ) : null}
      {sessions.length === 0 ? (
        <div className="card card-soft-primary stack-sm" style={{ padding: 16 }}>
          <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {emptyText}
          </p>
          <div className="row-wrap">
            <button
              type="button"
              className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => onNavigate('quiz')}
            >
              {isArabic ? 'ابدأ مسابقة سريعة' : 'Start a Quick Quiz'}
            </button>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => onNavigate('arcade')}
            >
              {isArabic ? 'العب في الأركيد' : 'Play Arcade'}
            </button>
          </div>
        </div>
      ) : filteredSessions.length === 0 ? (
        <div className="card card-soft-primary row-between row-wrap" style={{ padding: 14 }}>
          <span className={`small muted ${isArabic ? 'arabic-text' : ''}`}>
            {isArabic ? 'لا توجد جلسات ضمن هذا التصنيف.' : 'No sessions match this filter.'}
          </span>
          <button
            type="button"
            className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => setActivityFilter('ALL')}
          >
            {isArabic ? 'إظهار الكل' : 'Show All'}
          </button>
        </div>
      ) : (
        <div className="stack-xs">
          {filteredSessions.slice(0, 12).map((s, idx) => (
            <div key={s.id || idx} className="row-between row-wrap card" style={{ padding: 12 }}>
              <div className="stack-xs" style={{ gap: 2, minWidth: 0, flex: 1 }}>
                <strong
                  dir={resolveTextDirection(s.title)}
                  className={`small bidi-auto ${hasArabicChars(s.title) ? 'arabic-text' : ''}`}
                  style={{ overflowWrap: 'anywhere' }}
                >
                  {s.title}
                </strong>
                <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                  {activityLabels[String(s.activityType || '').toUpperCase()] || s.activityType} ·{' '}
                  {formatRelTimeLocalized(s.createdAtMs, language)}
                </span>
              </div>
              <div className="row" style={{ flexShrink: 0 }}>
                <CefrBadge level={s.cefrLevel} />
                <span className={`small tabular-nums ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
                  <bdi dir="ltr" className="mono">{s.score}</bdi> {ptsUnit}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

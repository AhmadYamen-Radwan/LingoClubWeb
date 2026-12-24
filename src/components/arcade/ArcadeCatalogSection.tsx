import React from 'react';
import { DifficultyLevel, HostArcadeRoom } from '../../types';
import { DIFFICULTY_CONFIG, DIFFICULTY_LEVELS } from '../../utils/constants';
import { filterActiveCloudRooms, formatRoomErrorMessage } from '../../utils/roomAccess';
import type { ArcadeModeStats } from '../../utils/arcadeGamification';
import { SyriaLiberationFlag } from '../SyriaLiberationFlag';

export interface ArcadeCatalogCardItem {
  id: string;
  lang: 'EN' | 'AR' | 'ROBLOX' | 'TABLETOP';
  cat: 'BLITZ' | 'DETECTIVE' | 'MEMORY' | 'ROBLOX' | 'TABLETOP';
  icon: string;
  title: string;
  titleAr?: string;
  desc: string;
  descAr?: string;
  bg: string;
  ink: string;
}

export interface ArcadeCatalogSectionProps {
  cards: ArcadeCatalogCardItem[];
  visibleCards: ArcadeCatalogCardItem[];
  activeHostArcadeRooms: HostArcadeRoom[];
  hostArcadeRoom: HostArcadeRoom | null;
  hostActionBusy: boolean;
  hubLang: 'ALL' | 'EN' | 'ROBLOX' | 'AR' | 'TABLETOP';
  hubCat: 'ALL' | 'BLITZ' | 'DETECTIVE' | 'MEMORY' | 'ROBLOX' | 'TABLETOP';
  difficulty: DifficultyLevel;
  teamContributionsCount: number;
  isArabic: boolean;
  defaultNickname: string;
  onSetHubLang: (lang: 'ALL' | 'EN' | 'ROBLOX' | 'AR' | 'TABLETOP') => void;
  onSetHubCat: (cat: 'ALL' | 'BLITZ' | 'DETECTIVE' | 'MEMORY' | 'ROBLOX' | 'TABLETOP') => void;
  onSetDifficulty: (lvl: DifficultyLevel) => void;
  onStartMode: (id: string) => void;
  onJoinOpenRoom: (roomCode: string, nickname: string) => Promise<void>;
  onAfterJoinOpenRoom: () => void;
  onToastError: (msg: string) => void;
  modeStats?: Record<string, ArcadeModeStats>;
  featuredModeId?: string;
}

const CAT_ITEMS: Array<{ id: 'ALL' | 'TABLETOP' | 'ROBLOX' | 'BLITZ' | 'DETECTIVE' | 'MEMORY'; en: string; ar: string }> = [
  { id: 'ALL', en: 'All Types', ar: 'جميع الأنواع' },
  { id: 'TABLETOP', en: 'Board, Cards & Teams', ar: 'لوحية وورق وفرق' },
  { id: 'ROBLOX', en: 'Roblox Worlds', ar: 'عوالم روبلوكس' },
  { id: 'BLITZ', en: 'Fast Blitz', ar: 'تحدي سريع' },
  { id: 'DETECTIVE', en: 'Detective & Crime', ar: 'تحقيق وغموض' },
  { id: 'MEMORY', en: 'Brain & Memory', ar: 'ذكاء وذاكرة' },
];

const DIFF_AR_LABELS: Record<DifficultyLevel, string> = {
  [DifficultyLevel.EASY]: 'سهل',
  [DifficultyLevel.MEDIUM]: 'متوسط',
  [DifficultyLevel.HARD]: 'صعب',
};

export const ArcadeCatalogSection: React.FC<ArcadeCatalogSectionProps> = ({
  cards,
  visibleCards,
  activeHostArcadeRooms,
  hostArcadeRoom,
  hostActionBusy,
  hubLang,
  hubCat,
  difficulty,
  teamContributionsCount,
  isArabic,
  defaultNickname,
  onSetHubLang,
  onSetHubCat,
  onSetDifficulty,
  onStartMode,
  onJoinOpenRoom,
  onAfterJoinOpenRoom,
  onToastError,
  modeStats = {},
  featuredModeId = '',
}) => {
  const diffCfg = DIFFICULTY_CONFIG[difficulty];
  const robloxCount = cards.filter((c) => c.lang === 'ROBLOX').length;
  const tabletopCount = cards.filter((c) => c.lang === 'TABLETOP').length;
  const enCount = cards.filter((c) => c.lang === 'EN').length;
  const arCount = cards.filter((c) => c.lang === 'AR').length;
  const discoverableArcadeRooms = !hostArcadeRoom
    ? filterActiveCloudRooms(activeHostArcadeRooms, ['FINISHED'])
    : [];

  return (
    <div className="stack-md" dir={isArabic ? 'rtl' : 'ltr'} data-testid="arcade-catalog-section">
      {discoverableArcadeRooms.length > 0 ? (
        <div
          className="card card-soft-mint stack-xs"
          data-testid="arcade-open-rooms-list"
          style={{ padding: 12 }}
        >
          <div className="row-between row-wrap">
            <span className={`small ${isArabic ? 'arabic-text' : ''}`} style={{ fontWeight: 800 }}>
              {isArabic
                ? `🟢 غرف أركيد مباشرة متاحة (${discoverableArcadeRooms.length})`
                : `🟢 Open Live Arcade Rooms (${discoverableArcadeRooms.length})`}
            </span>
            <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
              {isArabic
                ? 'متاحة للحسابات المسجّلة والضيوف المتصلين'
                : 'Works for both signed-in accounts & online guests'}
            </span>
          </div>
          <div className="row-wrap" style={{ gap: 8 }}>
            {discoverableArcadeRooms.slice(0, 6).map((rm) => (
              <button
                key={rm.roomCode}
                type="button"
                className="chip"
                disabled={hostActionBusy}
                onClick={async () => {
                  try {
                    await onJoinOpenRoom(rm.roomCode, defaultNickname || 'Challenger');
                    onAfterJoinOpenRoom();
                  } catch (err) {
                    onToastError(
                      formatRoomErrorMessage(
                        err,
                        isArabic ? 'تعذّر الانضمام للغرفة المباشرة.' : 'Unable to join live room.'
                      )
                    );
                  }
                }}
              >
                🕹️ <span className="mono" dir="ltr">{rm.roomCode}</span> · {rm.gameTitle}{' '}
                <bdi dir="ltr">({Object.keys(rm.players || {}).length})</bdi>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="row-between row-wrap" style={{ gap: 10 }}>
        <div className="row-wrap" style={{ gap: 6 }}>
          <button
            type="button"
            className={`chip ${hubLang === 'ALL' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => onSetHubLang('ALL')}
          >
            {isArabic ? `🌐 الكل (${cards.length})` : `🌐 All (${cards.length})`}
          </button>
          <button
            type="button"
            className={`chip ${hubLang === 'TABLETOP' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => onSetHubLang('TABLETOP')}
          >
            {isArabic ? `♟️ كلاسيك وفرق (${tabletopCount})` : `♟️ Classic & Teams (${tabletopCount})`}
          </button>
          <button
            type="button"
            className={`chip ${hubLang === 'ROBLOX' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => onSetHubLang('ROBLOX')}
          >
            {isArabic ? `🧱 روبلوكس (${robloxCount})` : `🧱 Roblox (${robloxCount})`}
          </button>
          <button
            type="button"
            className={`chip ${hubLang === 'EN' ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => onSetHubLang('EN')}
          >
            {isArabic ? `🇬🇧 إنجليزي (${enCount})` : `🇬🇧 English (${enCount})`}
          </button>
          <button
            type="button"
            className={`chip ${hubLang === 'AR' ? 'selected' : ''} arabic-text`}
            onClick={() => onSetHubLang('AR')}
          >
            <SyriaLiberationFlag size="xs" /> ألعاب عربية ({arCount})
          </button>
        </div>

        <div className="row-wrap" style={{ gap: 6 }}>
          {DIFFICULTY_LEVELS.map((lvl) => (
            <button
              key={lvl}
              type="button"
              className={`chip ${difficulty === lvl ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => onSetDifficulty(lvl)}
            >
              {isArabic ? DIFF_AR_LABELS[lvl] || DIFFICULTY_CONFIG[lvl].label : DIFFICULTY_CONFIG[lvl].label}
            </button>
          ))}
        </div>
      </div>

      <div className="scroll-x">
        {CAT_ITEMS.map((c) => (
          <button
            key={c.id}
            type="button"
            className={`chip ${hubCat === c.id ? 'selected' : ''} ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => onSetHubCat(c.id)}
          >
            {isArabic ? c.ar : c.en}
          </button>
        ))}
      </div>

      <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
        {isArabic ? (
          <>
            المستوى: {DIFF_AR_LABELS[difficulty] || diffCfg.label} · {diffCfg.dashDurationSec}ث سباق ·{' '}
            {diffCfg.detectiveLives} محاولات · {diffCfg.vaultRows} صفوف ·{' '}
            <bdi dir="ltr">{diffCfg.xpMultiplier}x XP</bdi>
            {teamContributionsCount > 0 ? ` · ${teamContributionsCount} سجل مباريات فريقية` : ''}
          </>
        ) : (
          <>
            {diffCfg.label} Preset · {diffCfg.dashDurationSec}s Blitz · {diffCfg.detectiveLives} Lives ·{' '}
            {diffCfg.vaultRows} Cipher Rows · {diffCfg.xpMultiplier}x XP
            {teamContributionsCount > 0 ? ` · ${teamContributionsCount} team match logs recorded` : ''}
          </>
        )}
      </span>

      <div className="grid-modes">
        {visibleCards.map((g) => {
          const cardDir = g.lang === 'AR' || isArabic ? 'rtl' : 'ltr';
          const showArText = g.lang === 'AR' || isArabic;
          const displayTitle = g.lang === 'AR' ? g.title : isArabic && g.titleAr ? g.titleAr : g.title;
          const displayDesc = g.lang === 'AR' ? g.desc : isArabic && g.descAr ? g.descAr : g.desc;
          const stats = modeStats[g.id];
          const isFeatured = Boolean(featuredModeId && g.id === featuredModeId);
          const starsEarned = stats?.stars || 0;
          return (
            <button
              key={g.id}
              type="button"
              className={`tactile-card arcade-mode-card ${isFeatured ? 'is-featured-card' : ''} ${showArText ? 'arabic-text' : ''}`}
              dir={cardDir}
              style={{ background: g.bg, color: g.ink }}
              onClick={() => onStartMode(g.id)}
              data-testid={`arcade-card-${g.id.toLowerCase()}`}
            >
              <div className="row-between" dir="ltr">
                <span style={{ fontSize: '1.9rem' }}>{g.icon}</span>
                <div className="row" style={{ gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                  {isFeatured ? (
                    <span className="arcade-card-2x mono" dir="ltr">
                      2×
                    </span>
                  ) : null}
                  {hostArcadeRoom ? (
                    <span className="badge-pill arcade-host-badge">
                      {isArabic ? '📡 غرفة مباشرة' : '📡 HOST ROOM'}
                    </span>
                  ) : null}
                  <span className="badge-pill arcade-lang-badge">
                    {g.lang === 'AR' ? (
                      <>
                        <SyriaLiberationFlag size="xs" /> عربي
                      </>
                    ) : g.lang === 'ROBLOX' ? (
                      isArabic ? '🧱 روبلوكس' : '🧱 ROBLOX'
                    ) : g.lang === 'TABLETOP' ? (
                      isArabic ? '♟️ كلاسيك' : '♟️ CLASSIC'
                    ) : (
                      isArabic ? '🇬🇧 EN' : '🇬🇧 EN'
                    )}
                  </span>
                </div>
              </div>
              <div className="stack-xs">
                <div className="card-title" style={{ margin: 0 }}>
                  {displayTitle}
                </div>
                <div className="xs" style={{ opacity: 0.9 }}>
                  {displayDesc}
                </div>
              </div>
              <div className="arcade-card-mastery" dir={cardDir}>
                <span className="arcade-card-stars" aria-label={`${starsEarned} of 3 stars`}>
                  {[0, 1, 2].map((i) => (
                    <span key={i} className={i < starsEarned ? 'is-lit' : 'is-dim'}>
                      ★
                    </span>
                  ))}
                </span>
                {stats && stats.plays > 0 ? (
                  <span className={`arcade-card-best mono ${isArabic ? 'arabic-text' : ''}`}>
                    {isArabic ? (
                      <>أفضل: <bdi dir="ltr">{stats.bestScore}</bdi></>
                    ) : (
                      <>Best: <bdi dir="ltr">{stats.bestScore}</bdi></>
                    )}
                  </span>
                ) : (
                  <span className={`arcade-card-new ${showArText ? 'arabic-text' : ''}`}>
                    {isArabic ? 'جديدة' : 'New'}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

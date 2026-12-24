import React, { useMemo, useState } from 'react';
import {
  FormedTeam,
  TeamMember,
  formTeams,
  formatTeamsShareText,
  generateRoundRobinSchedule,
  moveMemberBetweenTeams,
  parsePlayerNames,
  pickRandomCaptains,
} from '../../../utils/teamFormation';

interface TeamFormationGameProps {
  isArabic: boolean;
  roomPlayerNames?: string[];
  onSoundClick: () => void;
  onSoundSuccess: () => void;
  onToast: (msg: string, kind?: 'info' | 'error') => void;
}

export const TeamFormationGame: React.FC<TeamFormationGameProps> = ({
  isArabic,
  roomPlayerNames = [],
  onSoundClick,
  onSoundSuccess,
  onToast,
}) => {
  const tr = (en: string, ar: string) => (isArabic ? ar : en);

  const [rawInput, setRawInput] = useState(
    roomPlayerNames.length > 0 ? roomPlayerNames.join('\n') : ''
  );
  const [members, setMembers] = useState<TeamMember[]>(() =>
    roomPlayerNames.length > 0 ? parsePlayerNames(roomPlayerNames.join('\n')) : []
  );
  const [teamCount, setTeamCount] = useState(2);
  const [draftMode, setDraftMode] = useState<'RANDOM' | 'BALANCED'>('BALANCED');
  const [teams, setTeams] = useState<FormedTeam[]>([]);
  const [singleName, setSingleName] = useState('');

  const pairings = useMemo(() => generateRoundRobinSchedule(teams), [teams]);

  const handleLoadInput = () => {
    const parsed = parsePlayerNames(rawInput);
    if (parsed.length < 2) {
      onToast(
        tr('Add at least 2 player names to form teams.', 'أضف اسمين على الأقل لتشكيل الفرق.'),
        'error'
      );
      return;
    }
    setMembers(parsed);
    const created = formTeams(parsed, teamCount, draftMode);
    setTeams(created);
    onSoundSuccess();
  };

  const handleAddSingle = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = singleName.trim();
    if (!clean) return;
    if (members.some((m) => m.name.toLowerCase() === clean.toLowerCase())) {
      onToast(tr('That player is already in the list.', 'هذا اللاعب موجود بالفعل.'), 'error');
      return;
    }
    const next: TeamMember[] = [
      ...members,
      { id: `m-${Date.now()}-${Math.floor(Math.random() * 999)}`, name: clean, tier: 2 },
    ];
    setMembers(next);
    setSingleName('');
    onSoundClick();
  };

  const handleToggleTier = (id: string) => {
    setMembers((prev) =>
      prev.map((m) =>
        m.id === id ? { ...m, tier: ((m.tier % 3) + 1) as 1 | 2 | 3 } : m
      )
    );
    onSoundClick();
  };

  const handleGenerate = () => {
    if (members.length < 2) {
      if (rawInput.trim()) {
        handleLoadInput();
        return;
      }
      onToast(
        tr('Add at least 2 players first.', 'أضف لاعبين اثنين على الأقل أولاً.'),
        'error'
      );
      return;
    }
    setTeams(formTeams(members, teamCount, draftMode));
    onSoundSuccess();
  };

  const handleCopy = async () => {
    const text = formatTeamsShareText(teams, isArabic);
    try {
      await navigator.clipboard.writeText(text);
      onToast(tr('Teams copied to clipboard!', 'تم نسخ تشكيل الفرق!'), 'info');
      onSoundSuccess();
    } catch {
      onToast(tr('Could not copy automatically.', 'تعذّر النسخ التلقائي.'), 'error');
    }
  };

  const handleScoreDelta = (teamId: string, delta: number) => {
    setTeams((prev) =>
      prev.map((t) =>
        t.id === teamId ? { ...t, score: Math.max(0, t.score + delta) } : t
      )
    );
    onSoundClick();
  };

  const handleMoveMember = (memberId: string, fromId: string, toId: string) => {
    setTeams((prev) => moveMemberBetweenTeams(prev, memberId, fromId, toId));
    onSoundClick();
  };

  return (
    <div dir={isArabic ? 'rtl' : 'ltr'} className={`stack-md stage-enter ${isArabic ? 'arabic-text' : ''}`} data-testid="team-formation-game">
      {/* Player Roster Setup */}
      <div className="card stack-sm" style={{ padding: 14 }}>
        <div className="row-between row-wrap" style={{ gap: 8 }}>
          <h2 className="card-title" style={{ margin: 0 }}>
            {tr('👥 Build Player Roster', '👥 قائمة اللاعبين')}
          </h2>
          <div className="row-wrap" style={{ gap: 6 }}>
            {roomPlayerNames.length > 0 ? (
              <button
                type="button"
                className="btn btn-mint btn-sm"
                onClick={() => {
                  const joined = roomPlayerNames.join('\n');
                  setRawInput(joined);
                  const parsed = parsePlayerNames(joined);
                  setMembers(parsed);
                  setTeams(formTeams(parsed, teamCount, draftMode));
                  onSoundSuccess();
                }}
              >
                {tr(`Import Room (${roomPlayerNames.length})`, `استيراد الغرفة (${roomPlayerNames.length})`)}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setRawInput('');
                setMembers([]);
                setTeams([]);
                onSoundClick();
              }}
            >
              {tr('Clear', 'مسح')}
            </button>
          </div>
        </div>

        <form onSubmit={handleAddSingle} className="row" style={{ gap: 8 }}>
          <input
            type="text"
            dir="auto"
            className="field flex-1"
            value={singleName}
            onChange={(e) => setSingleName(e.target.value)}
            placeholder={tr('Add one player name...', 'أضف اسم لاعب...')}
          />
          <button type="submit" className="btn btn-primary btn-sm">
            {tr('+ Add', '+ إضافة')}
          </button>
        </form>

        <textarea
          className="field"
          rows={3}
          dir="auto"
          value={rawInput}
          onChange={(e) => setRawInput(e.target.value)}
          placeholder={tr(
            'Or paste multiple names (comma or new line separated)...',
            'أو الصق عدة أسماء (مفصولة بفاصلة أو سطر جديد)...'
          )}
        />

        <div className="row-between row-wrap" style={{ gap: 8 }}>
          <div className="row-wrap" style={{ gap: 6 }}>
            {[2, 3, 4, 5, 6].map((n) => (
              <button
                key={n}
                type="button"
                className={`chip ${teamCount === n ? 'selected' : ''}`}
                aria-pressed={teamCount === n}
                onClick={() => setTeamCount(n)}
              >
                {tr(`${n} Teams`, `${n} فرق`)}
              </button>
            ))}
          </div>
          <div className="row-wrap" style={{ gap: 6 }}>
            <button
              type="button"
              className={`chip ${draftMode === 'BALANCED' ? 'selected' : ''}`}
              aria-pressed={draftMode === 'BALANCED'}
              onClick={() => setDraftMode('BALANCED')}
            >
              {tr('⚖️ Balanced Draft', '⚖️ توزيع متوازن')}
            </button>
            <button
              type="button"
              className={`chip ${draftMode === 'RANDOM' ? 'selected' : ''}`}
              aria-pressed={draftMode === 'RANDOM'}
              onClick={() => setDraftMode('RANDOM')}
            >
              {tr('🎲 Random Mix', '🎲 خلط عشوائي')}
            </button>
          </div>
        </div>

        {/* Editable Member Chips with Skill Tiers */}
        {members.length > 0 ? (
          <div className="row-wrap" style={{ gap: 6 }}>
            {members.map((m) => (
              <div key={m.id} className="badge-pill" style={{ gap: 6 }}>
                <span>{m.name}</span>
                <button
                  type="button"
                  className="btn-ghost xs mono"
                  style={{ padding: '2px 5px', minHeight: 24, borderRadius: 6 }}
                  aria-label={tr(`Change tier for ${m.name}`, `تغيير مستوى ${m.name}`)}
                  onClick={() => handleToggleTier(m.id)}
                >
                  {'★'.repeat(m.tier)}
                </button>
                <button
                  type="button"
                  className="btn-ghost xs"
                  style={{ padding: '2px 4px', minHeight: 24 }}
                  aria-label={tr(`Remove ${m.name}`, `حذف ${m.name}`)}
                  onClick={() => setMembers((prev) => prev.filter((x) => x.id !== m.id))}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        ) : null}

        <div className="row-wrap" style={{ gap: 8 }}>
          <button
            type="button"
            className="btn btn-mint"
            onClick={members.length >= 2 ? handleGenerate : handleLoadInput}
          >
            {tr('⚡ Form Teams Now', '⚡ تشكيل الفرق الآن')}
          </button>
          {teams.length > 0 ? (
            <>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setTeams((prev) => pickRandomCaptains(prev));
                  onSoundClick();
                }}
              >
                {tr('👑 Pick Captains', '👑 اختيار القادة')}
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => void handleCopy()}
              >
                {tr('📋 Copy Teams', '📋 نسخ الفرق')}
              </button>
            </>
          ) : null}
        </div>
      </div>

      {/* Generated Teams Grid */}
      {teams.length > 0 ? (
        <div className="team-formation-grid stage-enter">
          {teams.map((t) => (
            <div
              key={t.id}
              className="card stack-sm"
              style={{ borderTop: `4px solid ${t.accent}`, padding: 14 }}
            >
              <div className="row-between row-wrap" style={{ gap: 6 }}>
                <strong style={{ fontSize: '1.05rem' }}>
                  {t.emoji} {isArabic ? t.nameAr : t.nameEn}
                </strong>
                <div className="row" dir="ltr" style={{ gap: 4 }}>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ minWidth: 36, minHeight: 36, padding: 0 }}
                    aria-label={tr('Subtract 1 point', 'إنقاص نقطة')}
                    onClick={() => handleScoreDelta(t.id, -1)}
                  >
                    −
                  </button>
                  <span className="badge-pill mono tabular-nums" style={{ fontWeight: 800 }}>
                    {t.score}
                  </span>
                  <button
                    type="button"
                    className="btn btn-mint btn-sm"
                    style={{ minWidth: 36, minHeight: 36, padding: 0 }}
                    aria-label={tr('Add 1 point', 'إضافة نقطة')}
                    onClick={() => handleScoreDelta(t.id, 1)}
                  >
                    +
                  </button>
                </div>
              </div>

              {t.members.length === 0 ? (
                <span className="xs muted">{tr('No players assigned', 'لا يوجد لاعبون')}</span>
              ) : (
                <div className="stack-xs">
                  {t.members.map((m) => (
                    <div key={m.id} className="row-between" style={{ gap: 6 }}>
                      <span className="small" style={{ fontWeight: 700 }}>
                        {t.captainId === m.id ? '👑 ' : ''}
                        {m.name} <span className="xs muted">{'★'.repeat(m.tier)}</span>
                      </span>
                      <select
                        className="field field-compact xs"
                        style={{ maxWidth: 118, minHeight: 32, padding: '2px 6px' }}
                        value={t.id}
                        aria-label={tr(`Move ${m.name} to another team`, `نقل ${m.name} إلى فريق آخر`)}
                        onChange={(e) => handleMoveMember(m.id, t.id, e.target.value)}
                      >
                        {teams.map((dest) => (
                          <option key={dest.id} value={dest.id}>
                            {dest.emoji} {isArabic ? dest.nameAr : dest.nameEn}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      ) : null}

      {/* Match Schedule */}
      {pairings.length > 0 ? (
        <div className="card stack-xs" style={{ padding: 14 }}>
          <strong className="small">{tr('🗓️ Match Schedule (Round-Robin)', '🗓️ جدول المواجهات')}</strong>
          <div className="row-wrap" style={{ gap: 8 }}>
            {pairings.map((p) => {
              const a = teams.find((t) => t.id === p.teamAId);
              const b = teams.find((t) => t.id === p.teamBId);
              if (!a || !b) return null;
              return (
                <span key={p.round} className="badge-pill">
                  <bdi dir="ltr" className="mono">#{p.round}</bdi>{' '}
                  {a.emoji} {isArabic ? a.nameAr : a.nameEn} vs {b.emoji} {isArabic ? b.nameAr : b.nameEn}
                </span>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
};

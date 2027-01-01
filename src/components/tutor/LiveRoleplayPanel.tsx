import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  RefreshCw,
  ScrollText,
  SkipForward,
  Sparkles,
  Theater,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  ClassroomPresenceUser,
  ClassroomRoleplayState,
} from '../../types/tutor';
import { getStudentRoleplayStatus } from '../../utils/tutorChamber';
import { getTutorCopy } from './tutorCopy';

export const LiveRoleplayPanel: React.FC<{
  state: ClassroomRoleplayState;
  presence: ClassroomPresenceUser[];
  currentUid: string;
  isManager: boolean;
  isArabic: boolean;
  sendWs: (payload: Record<string, unknown>) => void;
}> = ({ state, presence, currentUid, isManager, isArabic, sendWs }) => {
  const copy = getTutorCopy(isArabic);
  const [selectedAddUid, setSelectedAddUid] = useState('');
  const [selectedAddRoleId, setSelectedAddRoleId] = useState(state.roles[0]?.id || '');
  const [showFullScript, setShowFullScript] = useState(false);

  useEffect(() => {
    setSelectedAddRoleId((prev) =>
      state.roles.some((r) => r.id === prev) ? prev : state.roles[0]?.id || '',
    );
    setSelectedAddUid('');
  }, [state.roleplayId, state.roles]);

  const isArContent = state.language === 'AR' || isArabic;
  const memberNameByUid = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of presence) map[p.uid] = p.displayName;
    for (const q of state.turnQueue) map[q.uid] = q.displayName;
    return map;
  }, [presence, state.turnQueue]);

  const myStatus = useMemo(
    () => getStudentRoleplayStatus(state, currentUid),
    [state, currentUid],
  );
  const currentLine = state.lines[state.activeLineIndex] || null;
  const currentLineRole = currentLine
    ? state.roles.find((r) => r.id === currentLine.roleId) || null
    : null;
  const activeSpeakerName = state.activeTurnUid
    ? memberNameByUid[state.activeTurnUid] || (isArabic ? 'طالب' : 'Student')
    : '';
  const amInQueue = state.turnQueue.some((q) => q.uid === currentUid);
  const progressPct =
    state.lines.length > 0
      ? Math.min(100, Math.round(((state.activeLineIndex + 1) / state.lines.length) * 100))
      : 0;

  const assignableUsers = useMemo(() => presence, [presence]);

  const unqueuedUsers = useMemo(() => {
    const assignedSet = new Set(Object.values(state.assignments || {}));
    const queuedSet = new Set(state.turnQueue.map((q) => q.uid));
    return assignableUsers.filter((u) => !assignedSet.has(u.uid) && !queuedSet.has(u.uid));
  }, [assignableUsers, state.assignments, state.turnQueue]);

  return (
    <section
      className="card stack-sm rp-stage-panel tutor-live-panel tutor-live-panel--primary"
      dir={isArContent ? 'rtl' : 'ltr'}
      data-testid="live-roleplay-panel"
    >
      {/* Header */}
      <div className="tutor-live-panel-head">
        <div className="tutor-live-panel-identity">
          <Theater size={18} style={{ color: 'var(--primary)', flexShrink: 0 }} />
          <div className="stack-xs" style={{ gap: 1, minWidth: 0 }}>
            <strong className="small" dir="auto">{state.title}</strong>
            <span className="xs muted">
              {copy.langModes[state.language]} ·{' '}
              {state.status === 'ACTIVE'
                ? isArabic ? 'نشط' : 'Active'
                : state.status === 'PAUSED'
                ? isArabic ? 'متوقف مؤقتاً' : 'Paused'
                : isArabic ? 'تجهيز الأدوار' : 'Lobby'}
            </span>
          </div>
        </div>

        <div className="tutor-live-panel-actions">
          {!isManager ? (
            amInQueue ? (
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 38 }}
                onClick={() => sendWs({ type: 'roleplay:queue:remove', uid: currentUid })}
              >
                {copy.leaveQueue}
              </button>
            ) : !myStatus.assignedRole ? (
              <button
                type="button"
                className="btn btn-primary"
                style={{ minHeight: 38 }}
                data-testid="roleplay-join-queue-btn"
                onClick={() => sendWs({ type: 'roleplay:queue:join' })}
              >
                {copy.joinQueue}
              </button>
            ) : null
          ) : (
            <>
              <button
                type="button"
                className="btn btn-primary"
                style={{ minHeight: 38 }}
                data-testid="roleplay-next-turn-btn"
                onClick={() => sendWs({ type: 'roleplay:turn:next' })}
              >
                <Play size={14} />
                <span>{copy.nextTurn}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 38 }}
                onClick={() => sendWs({ type: 'roleplay:turn:skip' })}
              >
                <SkipForward size={14} />
                <span>{copy.skipTurn}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 38 }}
                disabled={state.turnQueue.length === 0}
                onClick={() => sendWs({ type: 'roleplay:rotate' })}
              >
                <RefreshCw size={14} />
                <span>{copy.rotateCast}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 38 }}
                onClick={() => sendWs({ type: 'roleplay:pause' })}
              >
                {state.status === 'PAUSED' ? <Play size={14} /> : <Pause size={14} />}
                <span>{state.status === 'PAUSED' ? copy.resumeRoleplay : copy.pauseRoleplay}</span>
              </button>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 38, color: 'var(--secondary)', borderColor: 'var(--secondary)' }}
                aria-label={copy.endRoleplay}
                title={copy.endRoleplay}
                data-testid="roleplay-end-return-btn"
                onClick={() => sendWs({ type: 'roleplay:end' })}
              >
                <X size={14} />
                <span>{isArabic ? 'إنهاء والعودة للسبورة' : 'Finish & Back to Board'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Scene progress bar */}
      {state.lines.length > 0 ? (
        <div className="stack-xs" style={{ gap: 4 }}>
          <div className="row-between" style={{ gap: 8 }}>
            <span className="xs muted">
              {copy.lineLabel(Math.min(state.activeLineIndex + 1, state.lines.length), state.lines.length)}
            </span>
            <span className="xs muted mono tabular-nums">
              <bdi dir="ltr">{progressPct}%</bdi>
            </span>
          </div>
          <div
            className="tutor-progress-track"
            role="progressbar"
            aria-valuenow={progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={copy.roundProgress}
          >
            <div className="tutor-progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
        </div>
      ) : null}

      {/* Personal Student Banner */}
      {myStatus.assignedRole || myStatus.queuePosition > 0 ? (
        <div
          className={`surface-soft row-between ${myStatus.isMyTurn ? 'rp-turn-banner-active' : ''}`}
          style={{
            padding: '10px 12px',
            borderRadius: 12,
            border: myStatus.isMyTurn ? '1.5px solid var(--accent)' : '1px solid var(--outline)',
            background: myStatus.isMyTurn ? 'var(--accent-soft)' : undefined,
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span className="small strong" dir="auto">
            {myStatus.assignedRole
              ? `${copy.yourAssignedRole} ${myStatus.assignedRole.name}`
              : copy.inQueuePosition(myStatus.queuePosition)}
          </span>
          {myStatus.isMyTurn ? (
            <span className="badge-pill" style={{ background: 'var(--accent)', color: '#fff' }}>
              {copy.yourTurnNow}
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Role Assignment Slots */}
      <div className="stack-xs">
        <span className="xs strong muted">{copy.roleAssignment}</span>
        <div className="grid-2" style={{ gap: 8 }}>
          {state.roles.map((role) => {
            const assignedUid = state.assignments[role.id] || '';
            const assignedName = assignedUid ? memberNameByUid[assignedUid] || assignedUid.slice(0, 8) : '';
            const isActiveRole = Boolean(state.activeTurnUid && assignedUid === state.activeTurnUid);
            return (
              <div
                key={role.id}
                className={`surface-soft stack-xs ${isActiveRole ? 'rp-role-slot-active' : ''}`}
                style={{
                  padding: '9px 11px',
                  borderRadius: 12,
                  gap: 4,
                  border: isActiveRole ? '1.5px solid var(--primary)' : '1px solid var(--outline)',
                }}
              >
                <div className="row-between" style={{ gap: 6 }}>
                  <strong className="small" dir="auto">{role.name}</strong>
                  {isActiveRole ? (
                    <span className="xs strong" style={{ color: 'var(--primary)' }}>
                      {isArabic ? 'يتحدث الآن' : 'Active turn'}
                    </span>
                  ) : null}
                </div>
                {role.description ? <span className="xs muted" dir="auto">{role.description}</span> : null}
                {isManager ? (
                  <select
                    className="field"
                    aria-label={`${copy.roleAssignment}: ${role.name}`}
                    data-testid={`roleplay-assign-${role.id}`}
                    style={{ minHeight: 38, fontSize: 13 }}
                    value={assignedUid}
                    onChange={(e) =>
                      sendWs({
                        type: 'roleplay:assign',
                        roleId: role.id,
                        studentUid: e.target.value,
                      })
                    }
                  >
                    <option value="">{copy.unassignedRole}</option>
                    {assignableUsers.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName}
                      </option>
                    ))}
                    {assignedUid && !assignableUsers.some((u) => u.uid === assignedUid) ? (
                      <option value={assignedUid}>{assignedName}</option>
                    ) : null}
                  </select>
                ) : (
                  <span className="xs" dir="auto">
                    {assignedName || copy.unassignedRole}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Active Script Line */}
      {currentLine ? (
        <div
          key={`line-${state.activeLineIndex}`}
          className="surface-soft stack-xs rp-line-card"
          style={{ padding: '12px 14px', borderRadius: 12, border: '1px solid var(--outline-soft)', gap: 5 }}
        >
          <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
            <span className="xs strong" style={{ color: 'var(--primary)' }} dir="auto">
              {currentLineRole?.name || 'Role'}
              {activeSpeakerName ? ` · ${activeSpeakerName}` : ''}
            </span>
            <div className="row" style={{ gap: 8, alignItems: 'center' }}>
              <bdi dir="ltr" className="xs muted mono tabular-nums">
                {state.activeLineIndex + 1} / {state.lines.length}
              </bdi>
              {state.lines.length > 1 ? (
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 32, padding: '2px 8px', fontSize: 11 }}
                  data-testid="roleplay-toggle-script-btn"
                  aria-expanded={showFullScript}
                  onClick={() => setShowFullScript((v) => !v)}
                >
                  <ScrollText size={12} />
                  <span>{showFullScript ? copy.hideFullScript : copy.viewFullScript}</span>
                  {showFullScript ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                </button>
              ) : null}
            </div>
          </div>
          <p className="small strong" style={{ margin: 0, lineHeight: 1.65, fontSize: '0.96rem' }} dir="auto">
            {currentLine.text}
          </p>
          {currentLine.hint ? (
            <span className="xs muted" dir="auto">💡 {currentLine.hint}</span>
          ) : null}
        </div>
      ) : state.goal ? (
        <p className="small muted" style={{ margin: 0 }} dir="auto">{state.goal}</p>
      ) : null}

      {/* Expandable Full Script Preview */}
      {showFullScript && state.lines.length > 1 ? (
        <div className="tutor-script-list" data-testid="roleplay-full-script">
          {state.lines.map((line, idx) => {
            const roleName = state.roles.find((r) => r.id === line.roleId)?.name || 'Role';
            const active = idx === state.activeLineIndex;
            return (
              <div key={`${line.roleId}-${idx}`} className={`tutor-script-row ${active ? 'is-active' : ''}`}>
                <div className="row-between" style={{ gap: 6, marginBottom: 2 }}>
                  <strong className="xs" style={{ color: active ? 'var(--primary)' : 'var(--muted)' }} dir="auto">
                    {roleName}
                  </strong>
                  <bdi dir="ltr" className="xs muted mono tabular-nums">#{idx + 1}</bdi>
                </div>
                <p className="xs" style={{ margin: 0, lineHeight: 1.5 }} dir="auto">{line.text}</p>
              </div>
            );
          })}
        </div>
      ) : null}

      {/* Active Plot Twist */}
      {state.activeTwist ? (
        <div
          key={`twist-${state.activeTwist}`}
          className="row-between rp-twist-banner"
          style={{
            padding: '10px 12px',
            borderRadius: 12,
            background: 'var(--accent-soft)',
            border: '1.5px solid var(--accent)',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <span className="small strong" dir="auto">
            <Sparkles size={14} style={{ display: 'inline', verticalAlign: '-2px', marginInlineEnd: 5 }} />
            {state.activeTwist}
          </span>
          {isManager ? (
            <button
              type="button"
              className="btn btn-outline"
              style={{ minHeight: 32, padding: '2px 10px', fontSize: 11 }}
              onClick={() => sendWs({ type: 'roleplay:twist', twist: '' })}
            >
              {copy.clearTwist}
            </button>
          ) : null}
        </div>
      ) : null}

      {isManager && state.plotTwists.length > 0 ? (
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="xs muted">{copy.plotTwist}:</span>
          {state.plotTwists.map((tw, idx) => (
            <button
              key={idx}
              type="button"
              className="btn btn-outline"
              style={{ minHeight: 34, padding: '2px 10px', fontSize: 11 }}
              onClick={() => sendWs({ type: 'roleplay:twist', twist: tw })}
            >
              <Sparkles size={11} />
              <span>{isArabic ? `مفاجأة ${idx + 1}` : `Twist ${idx + 1}`}</span>
            </button>
          ))}
        </div>
      ) : null}

      {/* Waiting / Turn Queue */}
      <div className="stack-xs" style={{ gap: 6 }}>
        <div className="row-between" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className="xs strong muted">
            {copy.turnQueue} (<bdi dir="ltr" className="mono tabular-nums">{state.turnQueue.length}</bdi>)
          </span>
          {isManager && unqueuedUsers.length > 0 ? (
            <div className="tutor-live-panel-add-row" style={{ flex: '1 1 240px', justifyContent: 'flex-end' }}>
              <select
                className="field"
                value={selectedAddUid}
                onChange={(e) => setSelectedAddUid(e.target.value)}
              >
                <option value="">{isArabic ? 'اختر طالباً...' : 'Pick student...'}</option>
                {unqueuedUsers.map((u) => (
                  <option key={u.uid} value={u.uid}>{u.displayName}</option>
                ))}
              </select>
              <select
                className="field"
                value={selectedAddRoleId}
                onChange={(e) => setSelectedAddRoleId(e.target.value)}
              >
                {state.roles.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-outline"
                style={{ minHeight: 34, minWidth: 36, padding: '2px 8px', fontSize: 12 }}
                aria-label={isArabic ? 'إضافة للقائمة' : 'Add to queue'}
                disabled={!selectedAddUid}
                onClick={() => {
                  const u = unqueuedUsers.find((p) => p.uid === selectedAddUid);
                  if (!u) return;
                  sendWs({
                    type: 'roleplay:queue:join',
                    uid: u.uid,
                    displayName: u.displayName,
                    roleId: state.roles.some((r) => r.id === selectedAddRoleId)
                      ? selectedAddRoleId
                      : state.roles[0]?.id,
                  });
                  setSelectedAddUid('');
                }}
              >
                <UserPlus size={14} />
              </button>
            </div>
          ) : null}
        </div>

        {state.turnQueue.length > 0 ? (
          <div className="stack-xs" style={{ gap: 4 }}>
            {state.turnQueue.map((entry, idx) => {
              const roleName = state.roles.find((r) => r.id === entry.roleId)?.name || '';
              return (
                <div
                  key={entry.id}
                  className="surface-soft row-between"
                  style={{ padding: '6px 10px', borderRadius: 10, gap: 6 }}
                >
                  <span className="xs strong" dir="auto" style={{ minWidth: 0, flex: 1, overflowWrap: 'anywhere' }}>
                    <bdi dir="ltr" className="mono tabular-nums">#{idx + 1}</bdi> {entry.displayName}
                    {roleName ? <span className="muted"> · {roleName}</span> : null}
                  </span>
                  {isManager ? (
                    <div className="row" style={{ gap: 2, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="btn-icon tutor-icon-action"
                        aria-label={isArabic ? 'نقل لأعلى' : 'Move up'}
                        disabled={idx === 0}
                        onClick={() => sendWs({ type: 'roleplay:queue:reorder', uid: entry.uid, direction: 'UP' })}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon tutor-icon-action"
                        aria-label={isArabic ? 'نقل لأسفل' : 'Move down'}
                        disabled={idx === state.turnQueue.length - 1}
                        onClick={() => sendWs({ type: 'roleplay:queue:reorder', uid: entry.uid, direction: 'DOWN' })}
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon tutor-icon-action"
                        style={{ color: 'var(--secondary)' }}
                        aria-label={copy.remove}
                        onClick={() => sendWs({ type: 'roleplay:queue:remove', uid: entry.uid })}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : (
          <span className="xs muted">
            {isArabic ? 'لا يوجد طلاب في قائمة الانتظار حالياً.' : 'No students waiting in the queue yet.'}
          </span>
        )}
      </div>
    </section>
  );
};

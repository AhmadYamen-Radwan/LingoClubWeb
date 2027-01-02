import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Pencil, Play, Plus, Save, Theater, Trash2, UserCheck, Users, X } from 'lucide-react';
import type {
  TutorEnrollment,
  TutorLanguageMode,
  TutorRoleplay,
  TutorRoleplayLine,
  TutorRoleplayRole,
  TutorStudentRecord,
} from '../../types/tutor';
import {
  BUILT_IN_ROLEPLAY_TEMPLATES,
  MAX_ROLEPLAY_LINES,
  MAX_ROLEPLAY_ROLES,
  MAX_ROLEPLAY_TWISTS,
  sanitizeRoleplayAssignments,
  sanitizeTutorRoleplayDraft,
} from '../../utils/tutorChamber';
import {
  deleteChamberRoleplay,
  saveChamberRoleplay,
  saveRoleplayAssignmentsAndSyncRecords,
} from '../../services/tutorChamberService';
import { getTutorCopy } from './tutorCopy';

type RoleplayTemplateItem = Omit<TutorRoleplay, 'chamberId' | 'authorUid' | 'status'>;

export const ChamberRoleplaysTab: React.FC<{
  chamberId: string;
  currentUid: string;
  languageMode: TutorLanguageMode;
  isManager: boolean;
  isArabic: boolean;
  roleplays: TutorRoleplay[];
  roster?: TutorEnrollment[];
  studentRecords?: TutorStudentRecord[];
  onStartLiveWithRoleplay?: (rp: RoleplayTemplateItem) => void;
  toast: (msg: string, kind?: 'info' | 'badge' | 'error') => void;
}> = ({
  chamberId,
  currentUid,
  languageMode,
  isManager,
  isArabic,
  roleplays,
  roster = [],
  studentRecords = [],
  onStartLiveWithRoleplay,
  toast,
}) => {
  const copy = getTutorCopy(isArabic);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [goal, setGoal] = useState('');
  const [rpLang, setRpLang] = useState<TutorLanguageMode>(languageMode);
  const [roles, setRoles] = useState<TutorRoleplayRole[]>([
    { id: 'role_1', name: isArabic ? 'الدور الأول' : 'Role 1', description: '' },
    { id: 'role_2', name: isArabic ? 'الدور الثاني' : 'Role 2', description: '' },
  ]);
  const [lines, setLines] = useState<TutorRoleplayLine[]>([
    { roleId: 'role_1', text: '', hint: '' },
    { roleId: 'role_2', text: '', hint: '' },
  ]);
  const [draftAssignments, setDraftAssignments] = useState<Record<string, string>>({});
  const [twistsText, setTwistsText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [previewItem, setPreviewItem] = useState<RoleplayTemplateItem | null>(null);
  const [inlineDrafts, setInlineDrafts] = useState<Record<string, Record<string, string>>>({});
  const [savingAssignRpId, setSavingAssignRpId] = useState<string | null>(null);

  const approvedStudents = useMemo(
    () =>
      roster
        .filter((m) => m.status === 'APPROVED' && m.role === 'STUDENT')
        .sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [roster],
  );

  const studentNameByUid = useMemo(
    () => new Map(approvedStudents.map((s) => [s.memberUid, s.displayName])),
    [approvedStudents],
  );

  const [enTemplates, setEnTemplates] = useState<RoleplayTemplateItem[]>([]);

  useEffect(() => {
    if (languageMode === 'AR') return;
    let active = true;
    void import('../../data/curatedContent').then((m) => {
      if (!active) return;
      const mapped: RoleplayTemplateItem[] = m.ROLEPLAY_SCENARIOS.slice(0, 6).map((sc) => {
        const roleA = { id: 'role_a', name: sc.roleAName || 'Role A' };
        const roleB = { id: 'role_b', name: sc.roleBName || 'Role B' };
        return {
          id: `sc_${sc.id}`,
          title: sc.title,
          goal: sc.goal,
          language: 'EN' as TutorLanguageMode,
          roles: [roleA, roleB],
          lines: sc.lines.slice(0, 12).map((l) => ({
            roleId: l.speakerRole === 'B' ? roleB.id : roleA.id,
            text: l.text,
            ...(l.keyHint || l.arabic ? { hint: l.keyHint || l.arabic } : {}),
          })),
          plotTwists: (sc.plotTwists || []).slice(0, 4),
        };
      });
      setEnTemplates(mapped);
    });
    return () => {
      active = false;
    };
  }, [languageMode]);

  const templates = useMemo(() => {
    if (languageMode === 'AR') {
      return [
        ...BUILT_IN_ROLEPLAY_TEMPLATES.filter((t) => t.language === 'AR'),
        ...BUILT_IN_ROLEPLAY_TEMPLATES.filter((t) => t.language !== 'AR'),
      ];
    }
    return [...BUILT_IN_ROLEPLAY_TEMPLATES, ...enTemplates];
  }, [languageMode, enTemplates]);

  const openNewEditor = (seed?: RoleplayTemplateItem, existingId?: string) => {
    setEditingId(existingId);
    setTitle(seed?.title || '');
    setGoal(seed?.goal || '');
    setRpLang(seed?.language || languageMode);
    setRoles(
      seed?.roles?.length
        ? seed.roles.map((r) => ({ ...r }))
        : [
            { id: 'role_1', name: isArabic ? 'المتحدث الأول' : 'Speaker 1', description: '' },
            { id: 'role_2', name: isArabic ? 'المتحدث الثاني' : 'Speaker 2', description: '' },
          ],
    );
    setLines(
      seed?.lines?.length
        ? seed.lines.map((l) => ({ ...l }))
        : [{ roleId: seed?.roles?.[0]?.id || 'role_1', text: '', hint: '' }],
    );
    setDraftAssignments(existingId && seed?.assignedStudents ? { ...seed.assignedStudents } : {});
    setTwistsText((seed?.plotTwists || []).join('\n'));
    setError('');
    setEditorOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const plotTwists = twistsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, MAX_ROLEPLAY_TWISTS);
    const checked = sanitizeTutorRoleplayDraft({
      id: editingId,
      title,
      goal,
      language: rpLang,
      roles,
      lines,
      plotTwists,
    });
    if (!checked.ok) {
      setError(checked.error);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const allowedUids = new Set(approvedStudents.map((s) => s.memberUid));
      const cleanAssigned = sanitizeRoleplayAssignments(
        checked.roleplay.roles,
        draftAssignments,
        approvedStudents.length > 0 ? allowedUids : undefined,
      );
      const savedId = await saveChamberRoleplay({
        chamberId,
        authorUid: currentUid,
        roleplayId: editingId,
        title: checked.roleplay.title,
        goal: checked.roleplay.goal,
        language: checked.roleplay.language,
        roles: checked.roleplay.roles,
        lines: checked.roleplay.lines,
        plotTwists: checked.roleplay.plotTwists,
        assignedStudents: cleanAssigned,
        status: 'PUBLISHED',
      });
      if (approvedStudents.length > 0 && Object.keys(cleanAssigned).length > 0) {
        const previousRp = roleplays.find((item) => item.id === savedId);
        await saveRoleplayAssignmentsAndSyncRecords({
          chamberId,
          tutorUid: currentUid,
          roleplay: {
            id: savedId,
            chamberId,
            authorUid: previousRp?.authorUid || currentUid,
            title: checked.roleplay.title,
            goal: checked.roleplay.goal,
            language: checked.roleplay.language,
            roles: checked.roleplay.roles,
            lines: checked.roleplay.lines,
            plotTwists: checked.roleplay.plotTwists,
            assignedStudents: previousRp?.assignedStudents || {},
            status: 'PUBLISHED',
          },
          assignedStudents: cleanAssigned,
          roster,
          existingRecords: studentRecords,
        });
      }
      setEditorOpen(false);
      toast(
        isArabic
          ? 'تم حفظ السيناريو وتحديث سجلات الطلاب!'
          : 'Roleplay saved and student records updated!',
        'badge',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isArabic
          ? 'تعذّر حفظ السيناريو. يمكنك تشغيل القوالب مباشرة في الجلسة.'
          : 'Could not save roleplay. You can still launch templates live.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSetDraftAssignment = (roleId: string, studentUid: string) => {
    setDraftAssignments((prev) => {
      const next: Record<string, string> = {};
      for (const [rk, rv] of Object.entries(prev)) {
        if (rk === roleId) continue;
        if (studentUid && rv === studentUid) continue;
        if (rv) next[rk] = rv;
      }
      if (studentUid) next[roleId] = studentUid;
      return next;
    });
  };

  const getCardAssignments = (rp: TutorRoleplay): Record<string, string> =>
    inlineDrafts[rp.id] ?? rp.assignedStudents ?? {};

  const handleInlineAssignChange = (rp: TutorRoleplay, roleId: string, studentUid: string) => {
    setInlineDrafts((prev) => {
      const current = prev[rp.id] ?? rp.assignedStudents ?? {};
      const next: Record<string, string> = {};
      for (const [rk, rv] of Object.entries(current)) {
        if (rk === roleId) continue;
        if (studentUid && rv === studentUid) continue;
        if (rv) next[rk] = rv;
      }
      if (studentUid) next[roleId] = studentUid;
      return { ...prev, [rp.id]: next };
    });
  };

  const handleSaveInlineAssignments = async (rp: TutorRoleplay) => {
    const draft = getCardAssignments(rp);
    setSavingAssignRpId(rp.id);
    try {
      await saveRoleplayAssignmentsAndSyncRecords({
        chamberId,
        tutorUid: currentUid,
        roleplay: rp,
        assignedStudents: draft,
        roster,
        existingRecords: studentRecords,
      });
      setInlineDrafts((prev) => {
        const next = { ...prev };
        delete next[rp.id];
        return next;
      });
      toast(
        isArabic
          ? 'تم حفظ توزيع الأدوار في سجلات الطلاب!'
          : 'Role assignments saved to student records!',
        'badge',
      );
    } catch {
      toast(isArabic ? 'تعذّر حفظ التوزيع.' : 'Could not save role assignments.', 'error');
    } finally {
      setSavingAssignRpId(null);
    }
  };

  const handleAddRole = () => {
    if (roles.length >= MAX_ROLEPLAY_ROLES) return;
    const nextIdx = roles.length + 1;
    setRoles((prev) => [...prev, { id: `role_${Date.now().toString(36)}_${nextIdx}`, name: '', description: '' }]);
  };

  const handleAddLine = () => {
    if (lines.length >= MAX_ROLEPLAY_LINES) return;
    const lastRoleId = lines[lines.length - 1]?.roleId;
    const altRole = roles.find((r) => r.id !== lastRoleId)?.id || roles[0]?.id || 'role_1';
    setLines((prev) => [...prev, { roleId: altRole, text: '', hint: '' }]);
  };

  return (
    <div className="stack-md" data-testid="chamber-roleplays-tab">
      <div className="card stack-xs tutor-section-head">
        <div className="row-between" style={{ flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 className="card-title" style={{ margin: 0 }}>{copy.tabs.roleplays}</h3>
            <span className="xs muted">
              {isArabic
                ? 'أنشئ سيناريوهات ووزّع الأدوار على الطلاب المسجّلين معك — تُحفظ الأدوار تلقائياً في سجل كل طالب.'
                : 'Create roleplays and assign roles to registered students — assignments save directly to each student record.'}
            </span>
          </div>
          {isManager ? (
            <button
              type="button"
              className="btn btn-primary"
              data-testid="new-roleplay-btn"
              onClick={() => openNewEditor()}
            >
              <Plus size={16} />
              <span>{copy.newRoleplay}</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* Saved chamber roleplays */}
      <section className="stack-sm">
        <strong className="small">{copy.savedRoleplaysHeading}</strong>
        {roleplays.length === 0 ? (
          <div className="card tutor-empty-card" style={{ padding: 26 }} data-testid="roleplays-empty-state">
            <Theater size={32} style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <div className="stack-xs" style={{ gap: 4, maxWidth: 420 }}>
              <strong className="small">{isArabic ? 'لا توجد مشاهد تمثيل أدوار بعد' : 'No saved roleplays yet'}</strong>
              <p className="xs muted" style={{ margin: 0, lineHeight: 1.6 }}>
                {isManager
                  ? (isArabic
                      ? 'أنشئ مشهد تمثيل أدوار لتوزيع الشخصيات على الطلاب أو إرفاقه مباشرة داخل قوائم الدروس التفاعلية.'
                      : 'Create a roleplay to assign speaking parts to students or attach it directly inside your lesson playlists.')
                  : copy.noRoleplays}
              </p>
            </div>
            {isManager ? (
              <button type="button" className="btn btn-primary" onClick={() => openNewEditor()}>
                <Plus size={15} />
                <span>{copy.newRoleplay}</span>
              </button>
            ) : null}
          </div>
        ) : (
          <div className="grid-2" style={{ gap: 12 }}>
            {roleplays.map((rp) => {
              const currentAssignments = getCardAssignments(rp);
              const isDirty = Boolean(inlineDrafts[rp.id]);
              const isSavingAssign = savingAssignRpId === rp.id;
              const myAssignedEntry = Object.entries(rp.assignedStudents || {}).find(
                ([, uid]) => uid === currentUid,
              );
              const myAssignedRole = myAssignedEntry
                ? rp.roles.find((r) => r.id === myAssignedEntry[0])
                : null;

              return (
                <div key={rp.id} className="card tutor-hub-card">
                  <div className="stack-xs" style={{ gap: 4 }}>
                    <div className="row-between" style={{ gap: 8, alignItems: 'flex-start' }}>
                      <strong dir="auto" style={{ overflowWrap: 'anywhere' }}>{rp.title}</strong>
                      <span className="badge-pill" style={{ flexShrink: 0 }}>{copy.langModes[rp.language]}</span>
                    </div>
                    {rp.goal ? (
                      <p className="xs muted" style={{ margin: 0, lineHeight: 1.5 }} dir="auto">{rp.goal}</p>
                    ) : null}
                  </div>

                  {!isManager && myAssignedRole ? (
                    <div
                      className="surface-soft row"
                      style={{
                        padding: '8px 12px',
                        borderRadius: 12,
                        gap: 8,
                        alignItems: 'center',
                        border: '1.5px solid var(--primary)',
                        background: 'var(--primary-soft)',
                      }}
                    >
                      <UserCheck size={16} style={{ color: 'var(--primary)', flexShrink: 0 }} />
                      <span className="xs" style={{ color: 'var(--on-primary-soft)' }}>
                        <strong>{copy.yourAssignedRole}</strong>{' '}
                        <bdi dir="auto">{myAssignedRole.name}</bdi>
                      </span>
                    </div>
                  ) : null}

                  {/* Role assignments per saved roleplay */}
                  {isManager ? (
                    <div className="stack-xs" style={{ gap: 6 }}>
                      <div className="row-between" style={{ gap: 6 }}>
                        <span className="xs muted strong">
                          {isArabic ? 'توزيع الأدوار على الطلاب المسجّلين' : 'Assign to Registered Students'}
                        </span>
                        {isDirty ? (
                          <button
                            type="button"
                            className="btn btn-mint"
                            style={{ minHeight: 32, padding: '4px 10px', fontSize: 12 }}
                            disabled={isSavingAssign}
                            onClick={() => void handleSaveInlineAssignments(rp)}
                          >
                            <Save size={13} />
                            <span>{isSavingAssign ? '...' : isArabic ? 'حفظ الأدوار' : 'Save Roles'}</span>
                          </button>
                        ) : null}
                      </div>

                      {approvedStudents.length === 0 ? (
                        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                          {rp.roles.map((r) => (
                            <span key={r.id} className="xs surface-soft" style={{ padding: '3px 8px', borderRadius: 999 }}>
                              <Users size={11} style={{ display: 'inline', verticalAlign: '-1px', marginInlineEnd: 3 }} />
                              <span dir="auto">{r.name}</span>
                            </span>
                          ))}
                          <span className="xs muted">
                            {isArabic ? 'اقبل الطلاب في التبويب المخصص لتعيين الأدوار.' : 'Approve students in Roster to assign roles.'}
                          </span>
                        </div>
                      ) : (
                        rp.roles.map((r) => {
                          const assignedUid = currentAssignments[r.id] || '';
                          return (
                            <div key={r.id} className="tutor-assign-row">
                              <span className="xs strong" dir="auto" style={{ flex: '1 1 90px' }}>
                                {r.name}
                              </span>
                              <select
                                className="field"
                                style={{ flex: '1.3 1 130px', minHeight: 36, paddingBlock: 4, paddingInlineStart: 10, paddingInlineEnd: 34, fontSize: 12 }}
                                value={assignedUid}
                                aria-label={`${r.name} ${isArabic ? 'طالب' : 'student'}`}
                                onChange={(e) => handleInlineAssignChange(rp, r.id, e.target.value)}
                              >
                                <option value="">{copy.unassignedRole}</option>
                                {approvedStudents.map((stu) => (
                                  <option key={stu.memberUid} value={stu.memberUid}>
                                    {stu.displayName}
                                  </option>
                                ))}
                              </select>
                            </div>
                          );
                        })
                      )}
                    </div>
                  ) : (
                    <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                      {rp.roles.map((r) => {
                        const uid = rp.assignedStudents?.[r.id] || '';
                        const isMine = uid === currentUid;
                        return (
                          <span
                            key={r.id}
                            className="xs surface-soft"
                            style={{
                              padding: '3px 9px',
                              borderRadius: 999,
                              fontWeight: isMine ? 800 : 500,
                              background: isMine ? 'var(--primary-soft)' : undefined,
                              color: isMine ? 'var(--primary)' : undefined,
                            }}
                          >
                            {isMine ? <Check size={11} style={{ display: 'inline', verticalAlign: '-1px', marginInlineEnd: 3 }} /> : null}
                            <span dir="auto">{r.name}</span>
                            {uid && studentNameByUid.get(uid) ? ` · ${studentNameByUid.get(uid)}` : ''}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  <div className="tutor-card-footer">
                    <button
                      type="button"
                      className="btn btn-outline"
                      style={{ minHeight: 38 }}
                      onClick={() => setPreviewItem(rp)}
                    >
                      <Theater size={14} />
                      <span>{isArabic ? 'معاينة' : 'Preview'}</span>
                    </button>
                    {isManager && onStartLiveWithRoleplay ? (
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ minHeight: 38 }}
                        onClick={() =>
                          onStartLiveWithRoleplay({
                            ...rp,
                            assignedStudents: currentAssignments,
                          })
                        }
                      >
                        <Play size={14} />
                        <span>{copy.startLiveRoleplay}</span>
                      </button>
                    ) : null}
                    {isManager ? (
                      <>
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label={copy.edit}
                          onClick={() => openNewEditor(rp, rp.id)}
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label={copy.delete}
                          style={{ color: 'var(--secondary)' }}
                          onClick={() => {
                            void deleteChamberRoleplay(chamberId, rp.id);
                            toast(isArabic ? 'تم حذف السيناريو.' : 'Roleplay deleted.', 'info');
                          }}
                        >
                          <Trash2 size={15} />
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Quick-start templates */}
      <section className="stack-sm">
        <strong className="small">{copy.templatesHeading}</strong>
        <div className="grid-2" style={{ gap: 12 }}>
          {templates.map((tpl) => (
            <div key={tpl.id} className="card tutor-hub-card">
              <div className="stack-xs" style={{ gap: 6 }}>
                <div className="row-between" style={{ gap: 8, alignItems: 'flex-start' }}>
                  <strong dir="auto" style={{ overflowWrap: 'anywhere' }}>{tpl.title}</strong>
                  <span className="badge-pill" style={{ flexShrink: 0 }}>{copy.langModes[tpl.language]}</span>
                </div>
                <p className="xs muted" style={{ margin: 0, lineHeight: 1.5 }} dir="auto">{tpl.goal}</p>
                <div className="tutor-meta-chips">
                  {tpl.roles.map((r) => (
                    <span key={r.id} className="tutor-meta-chip">
                      <span dir="auto">{r.name}</span>
                    </span>
                  ))}
                  <span className="xs muted">
                    · {tpl.lines.length} {isArabic ? 'سطر' : 'lines'}
                  </span>
                </div>
              </div>
              <div className="tutor-card-footer">
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ minHeight: 38 }}
                  onClick={() => setPreviewItem(tpl)}
                >
                  {isArabic ? 'معاينة' : 'Preview'}
                </button>
                {isManager ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ minHeight: 38 }}
                    onClick={() => openNewEditor(tpl)}
                  >
                    {isArabic ? 'نسخ وتعيين أدوار' : 'Clone & Assign'}
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Preview Modal */}
      {previewItem
        ? createPortal(
            <div className="modal-root" role="dialog" aria-modal="true" dir={isArabic ? 'rtl' : 'ltr'}>
              <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 560 }}>
                <div className="row-between">
                  <div className="stack-xs" style={{ gap: 2 }}>
                    <h2 className="card-title" style={{ margin: 0 }} dir="auto">{previewItem.title}</h2>
                    <span className="xs muted">{copy.langModes[previewItem.language]}</span>
                  </div>
                  <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={() => setPreviewItem(null)}>
                    <X size={18} />
                  </button>
                </div>
                {previewItem.goal ? <p className="small muted" style={{ margin: 0 }} dir="auto">{previewItem.goal}</p> : null}
                <div className="stack-xs">
                  <strong className="small">{copy.roleAssignment}</strong>
                  <div className="grid-2" style={{ gap: 8 }}>
                    {previewItem.roles.map((r) => {
                      const assignedUid = previewItem.assignedStudents?.[r.id];
                      const assignedName = assignedUid ? studentNameByUid.get(assignedUid) : undefined;
                      return (
                        <div key={r.id} className="surface-soft stack-xs" style={{ padding: 10, borderRadius: 10, gap: 2 }}>
                          <strong className="small" dir="auto">{r.name}</strong>
                          {r.description ? <span className="xs muted" dir="auto">{r.description}</span> : null}
                          {assignedName ? (
                            <span className="xs strong" style={{ color: 'var(--primary)' }}>
                              <UserCheck size={11} style={{ display: 'inline', verticalAlign: '-1px', marginInlineEnd: 3 }} />
                              {assignedName}
                            </span>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
                {previewItem.lines.length > 0 ? (
                  <div className="stack-xs">
                    <strong className="small">{isArabic ? 'الحوار المقترح' : 'Script Lines'}</strong>
                    {previewItem.lines.map((l, idx) => {
                      const roleName = previewItem.roles.find((r) => r.id === l.roleId)?.name || 'Role';
                      return (
                        <div key={`${l.roleId}_${idx}`} className="surface-soft stack-xs" style={{ padding: '8px 12px', borderRadius: 10, gap: 2 }}>
                          <span className="xs strong" style={{ color: 'var(--primary)' }} dir="auto">{roleName}</span>
                          <span className="small" dir="auto">{l.text}</span>
                          {l.hint ? <span className="xs muted" dir="auto">💡 {l.hint}</span> : null}
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}

      {/* Author / Edit Modal */}
      {editorOpen
        ? createPortal(
            <div className="modal-root" role="dialog" aria-modal="true" dir={isArabic ? 'rtl' : 'ltr'}>
              <div className="modal-card tutor-modal-card stack-md" style={{ maxWidth: 680 }}>
                <div className="row-between">
                  <h2 className="card-title" style={{ margin: 0 }}>
                    {editingId ? copy.edit : copy.newRoleplay}
                  </h2>
                  <button type="button" className="btn-icon" aria-label={copy.cancel} onClick={() => setEditorOpen(false)}>
                    <X size={18} />
                  </button>
                </div>

                <form onSubmit={handleSave} className="stack-sm">
                  <div className="grid-2" style={{ gap: 10 }}>
                    <label className="stack-xs">
                      <span className="small strong">{isArabic ? 'عنوان المشهد' : 'Scenario Title'}</span>
                      <input
                        type="text"
                        className="field"
                        dir="auto"
                        maxLength={90}
                        required
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder={isArabic ? 'مثال: في سوق الحميدية' : 'e.g. Booking a Hotel Room'}
                      />
                    </label>
                    <label className="stack-xs">
                      <span className="small strong">{isArabic ? 'اللغة' : 'Language'}</span>
                      <select
                        className="field"
                        value={rpLang}
                        onChange={(e) => setRpLang(e.target.value as TutorLanguageMode)}
                      >
                        <option value="AR">{copy.langModes.AR}</option>
                        <option value="EN">{copy.langModes.EN}</option>
                        <option value="BILINGUAL">{copy.langModes.BILINGUAL}</option>
                      </select>
                    </label>
                  </div>

                  <label className="stack-xs">
                    <span className="small strong">{isArabic ? 'الهدف من المشهد' : 'Goal'}</span>
                    <input
                      type="text"
                      className="field"
                      dir="auto"
                      maxLength={260}
                      value={goal}
                      onChange={(e) => setGoal(e.target.value)}
                      placeholder={isArabic ? 'ما الذي سيتدرب عليه الطلاب؟' : 'What should learners practice?'}
                    />
                  </label>

                  <div className="stack-xs">
                    <div className="row-between">
                      <span className="small strong">{isArabic ? 'الأدوار وتعيين الطلاب (2–6)' : 'Roles & Student Assignment (2–6)'}</span>
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ minHeight: 34, fontSize: 12 }}
                        disabled={roles.length >= MAX_ROLEPLAY_ROLES}
                        onClick={handleAddRole}
                      >
                        <Plus size={13} />
                        <span>{isArabic ? 'إضافة دور' : 'Add Role'}</span>
                      </button>
                    </div>
                    {roles.map((r, idx) => (
                      <div key={r.id} className="surface-soft stack-xs" style={{ padding: 10, borderRadius: 12, gap: 6 }}>
                        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                          <input
                            type="text"
                            className="field"
                            dir="auto"
                            style={{ flex: '1 1 140px' }}
                            placeholder={isArabic ? `اسم الدور ${idx + 1}` : `Role ${idx + 1} name`}
                            value={r.name}
                            onChange={(e) =>
                              setRoles((prev) =>
                                prev.map((item) => (item.id === r.id ? { ...item, name: e.target.value } : item)),
                              )
                            }
                          />
                          <input
                            type="text"
                            className="field"
                            dir="auto"
                            style={{ flex: '1.2 1 160px' }}
                            placeholder={isArabic ? 'وصف مختصر (اختياري)' : 'Short cue (optional)'}
                            value={r.description || ''}
                            onChange={(e) =>
                              setRoles((prev) =>
                                prev.map((item) => (item.id === r.id ? { ...item, description: e.target.value } : item)),
                              )
                            }
                          />
                          {roles.length > 2 ? (
                            <button
                              type="button"
                              className="btn-icon"
                              aria-label={copy.delete}
                              onClick={() => setRoles((prev) => prev.filter((item) => item.id !== r.id))}
                            >
                              <Trash2 size={15} />
                            </button>
                          ) : null}
                        </div>
                        {approvedStudents.length > 0 ? (
                          <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                            <span className="xs muted">{isArabic ? 'الطالب المعيّن:' : 'Assigned student:'}</span>
                            <select
                              className="field"
                              style={{ flex: 1, minHeight: 36, paddingBlock: 4, paddingInlineStart: 10, paddingInlineEnd: 34, fontSize: 13 }}
                              value={draftAssignments[r.id] || ''}
                              onChange={(e) => handleSetDraftAssignment(r.id, e.target.value)}
                            >
                              <option value="">{copy.unassignedRole}</option>
                              {approvedStudents.map((stu) => (
                                <option key={stu.memberUid} value={stu.memberUid}>
                                  {stu.displayName}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>

                  <div className="stack-xs">
                    <div className="row-between">
                      <span className="small strong">{isArabic ? 'أسطر الحوار (اختياري)' : 'Script Lines (optional)'}</span>
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ minHeight: 34, fontSize: 12 }}
                        disabled={lines.length >= MAX_ROLEPLAY_LINES}
                        onClick={handleAddLine}
                      >
                        <Plus size={13} />
                        <span>{isArabic ? 'إضافة سطر' : 'Add Line'}</span>
                      </button>
                    </div>
                    {lines.map((l, idx) => (
                      <div key={idx} className="row" style={{ gap: 6, alignItems: 'flex-start' }}>
                        <select
                          className="field"
                          style={{ width: 140, flexShrink: 0 }}
                          value={l.roleId}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, roleId: e.target.value } : item)),
                            )
                          }
                        >
                          {roles.map((r) => (
                            <option key={r.id} value={r.id}>{r.name || r.id}</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          className="field"
                          dir="auto"
                          style={{ flex: 1 }}
                          placeholder={isArabic ? 'الجملة التي يقولها الدور...' : 'Line to speak...'}
                          value={l.text}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, text: e.target.value } : item)),
                            )
                          }
                        />
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label={copy.delete}
                          onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    ))}
                  </div>

                  <label className="stack-xs">
                    <span className="small strong">{isArabic ? 'مفاجآت اختيارية (سطر لكل مفاجأة)' : 'Plot Twists (one per line, optional)'}</span>
                    <textarea
                      className="field"
                      rows={2}
                      dir="auto"
                      value={twistsText}
                      onChange={(e) => setTwistsText(e.target.value)}
                    />
                  </label>

                  {error ? (
                    <p className="small" style={{ color: 'var(--secondary)', margin: 0 }} role="alert">{error}</p>
                  ) : null}

                  <div className="tutor-modal-footer">
                    <button type="button" className="btn btn-outline" onClick={() => setEditorOpen(false)} disabled={saving}>
                      {copy.cancel}
                    </button>
                    <button type="submit" className="btn btn-primary" disabled={saving}>
                      {saving ? '...' : copy.save}
                    </button>
                  </div>
                </form>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
};

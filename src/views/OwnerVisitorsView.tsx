import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../context/AppContext';
import { VisitorDigestRecord, VisitorDigestTriggerMode, VisitorLogRecord } from '../types';
import {
  OWNER_DIGEST_EMAIL,
  formatVisitDateKey,
  isDailyDigestPending,
  summarizeVisitors,
} from '../utils/visitorTracking';
import { GmailAuthRequiredError } from '../services/gmailService';

function formatTimeUtc(ms?: number): string {
  if (!ms || !Number.isFinite(ms)) return '—';
  return new Date(ms).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

export const OwnerVisitorsView: React.FC = () => {
  const {
    authReady,
    user,
    isOfflineMode,
    isSiteOwner,
    gmailConnected,
    dailyDigestPending,
    isArabic,
    navigate,
    signInWithGoogle,
    signOut,
    connectGmailForOwner,
    fetchOwnerVisitorLogs,
    fetchOwnerDigestHistory,
    sendOwnerVisitorDigest,
    toast,
  } = useApp();

  const [selectedDate, setSelectedDate] = useState<string>(() => formatVisitDateKey());
  const [visitors, setVisitors] = useState<VisitorLogRecord[]>([]);
  const [digests, setDigests] = useState<VisitorDigestRecord[]>([]);
  const [loadingLogs, setLoadingLogs] = useState<boolean>(false);
  const [loadingAuth, setLoadingAuth] = useState<boolean>(false);
  const [authorizingGmail, setAuthorizingGmail] = useState<boolean>(false);
  const [sendingEmail, setSendingEmail] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [confirmMode, setConfirmMode] = useState<VisitorDigestTriggerMode | null>(null);

  const summary = useMemo(() => summarizeVisitors(visitors), [visitors]);
  const todayDateKey = formatVisitDateKey();
  const isTodaySelected = selectedDate === todayDateKey;
  const isSelectedDateDailyPending = useMemo(
    () => isDailyDigestPending(selectedDate, digests),
    [digests, selectedDate]
  );

  const copy = useMemo(
    () =>
      isArabic
        ? {
            backHome: 'رجوع للنادي',
            portalTag: 'بوابة المالك الخاصة',
            title: 'سجل زوار الموقع والتقارير البريدية',
            subtitle: `عرض زوار اليوم (إيميلات جوجل والأسماء المحلية بدون تسجيل) وإرسال التقرير إلى ${OWNER_DIGEST_EMAIL}.`,
            loadingAuth: 'جارٍ التحقق من صلاحية المالك...',
            lockedTitle: 'وصول محصور بمالك الموقع فقط',
            lockedSubtitle:
              'هذه الصفحة المخفية متاحة حصرياً لصاحب الموقع الموثق. سجل الدخول بحساب المالك للمتابعة.',
            wrongAccountNote: (email: string) =>
              `الحساب المسجل حالياً (${email || 'غير معروف'}) ليس حساب المالك المعتمد.`,
            signOutSwitch: 'تسجيل الخروج وتبديل الحساب',
            signInGoogle: 'تسجيل الدخول عبر Google',
            dateLabel: 'التاريخ (UTC)',
            refreshBtn: 'تحديث السجلات',
            refreshingBtn: 'جارٍ التحديث...',
            gmailSectionTitle: 'حالة الإرسال عبر Gmail والمهمة اليومية',
            recipientLabel: 'المستلم',
            gmailReady: 'Gmail متصل وجاهز للإرسال',
            gmailNeeded: 'مطلوب تفويض Gmail للإرسال',
            authorizeGmailBtn: 'تفعيل إذن Gmail الآن',
            authorizingBtn: 'جاري التفويض...',
            dailyPendingBadge: 'المهمة اليومية بانتظار الإرسال',
            dailySentBadge: 'تم إرسال الملخص اليومي',
            runDailyBtn: 'إرسال الملخص اليومي',
            manualAnytimeBtn: 'إرسال تقرير فوري الآن (أي وقت)',
            statTotal: 'إجمالي الزوار',
            statGoogle: 'مسجلين عبر Google',
            statLocal: 'محلي بدون تسجيل',
            statVisits: 'مجموع الزيارات',
            googleTableTitle: 'زوار Google (البريد الإلكتروني)',
            localTableTitle: 'اللاعبون بدون تسجيل دخول (الأسماء المكتوبة)',
            digestTableTitle: 'سجل التقارير المرسلة مؤخراً',
            emptyGoogle: 'لا يوجد زوار عبر Google في هذا التاريخ.',
            emptyLocal: 'لا يوجد زوار محليين في هذا التاريخ.',
            emptyDigests: 'لم يتم إرسال تقارير بريدية بعد.',
            colEmailName: 'البريد والاسم',
            colLocalName: 'الاسم المحلي والمعرّف',
            colCefr: 'المستوى',
            colRoute: 'آخر صفحة',
            colVisits: 'الزيارات',
            colLastSeen: 'آخر ظهور',
            colDigestDate: 'التاريخ',
            colDigestMode: 'نوع التشغيل',
            colDigestSummary: 'الزوار',
            colDigestSentAt: 'وقت الإرسال',
            colDigestStatus: 'الحالة',
            confirmTitle: 'تأكيد إرسال التقرير عبر البريد الإلكتروني',
            confirmDesc:
              'سيتم إرسال تقرير الزوار المفصل الآن عبر Gmail API إلى بريدك المعتمد.',
            confirmModeDaily: 'المهمة اليومية (DAILY)',
            confirmModeManual: 'تشغيل يدوي فوري عبر المسار المخفي (MANUAL_HIDDEN)',
            confirmBreakdown: (t: number, g: number, l: number, v: number) =>
              `${t} زائر (${g} Google Auth · ${l} محلي بدون تسجيل · ${v} زيارة)`,
            confirmNeedAuthHint:
              'ملاحظة: عند الضغط على تأكيد الإرسال، قد تظهر نافذة Google للموافقة على إذن إرسال البريد.',
            confirmBtn: 'تأكيد وإرسال البريد',
            sendingBtn: 'جارٍ إرسال البريد...',
            cancelBtn: 'إلغاء',
          }
        : {
            backHome: 'Back to Club',
            portalTag: 'PRIVATE OWNER PORTAL',
            title: 'Website Visitor Logs & Email Digest',
            subtitle: `Inspect daily Google Auth emails and local non-signed-in explorer names, and dispatch summaries to ${OWNER_DIGEST_EMAIL}.`,
            loadingAuth: 'Verifying owner access...',
            lockedTitle: 'Site Owner Verification Required',
            lockedSubtitle:
              'This hidden diagnostic route is restricted exclusively to the verified website owner account.',
            wrongAccountNote: (email: string) =>
              `Currently signed in as ${email || 'another account'}, which does not have owner access.`,
            signOutSwitch: 'Sign Out & Switch Account',
            signInGoogle: 'Sign in with Google',
            dateLabel: 'UTC Date',
            refreshBtn: 'Refresh Logs',
            refreshingBtn: 'Refreshing...',
            gmailSectionTitle: 'Gmail Dispatch & Daily Task Controls',
            recipientLabel: 'Recipient',
            gmailReady: 'Gmail Send Authorized',
            gmailNeeded: 'Gmail Authorization Needed',
            authorizeGmailBtn: 'Authorize Gmail Send',
            authorizingBtn: 'Authorizing...',
            dailyPendingBadge: 'Daily Summary Pending',
            dailySentBadge: 'Daily Summary Sent',
            runDailyBtn: 'Run Daily Task Now',
            manualAnytimeBtn: 'Trigger Report Anytime (Hidden Path)',
            statTotal: 'Unique Visitors',
            statGoogle: 'Google Auth (Email)',
            statLocal: 'Local (No Sign-In)',
            statVisits: 'Total Check-Ins',
            googleTableTitle: 'Signed-In Google Visitors (Email)',
            localTableTitle: 'Signed-Out Players (Written Display Names)',
            digestTableTitle: 'Recent Dispatched Digests',
            emptyGoogle: 'No signed-in Google visitors recorded for this date.',
            emptyLocal: 'No local non-signed-in visitors recorded for this date.',
            emptyDigests: 'No visitor email digests have been recorded yet.',
            colEmailName: 'Email & Name',
            colLocalName: 'Display Name & Guest ID',
            colCefr: 'CEFR',
            colRoute: 'Last Route',
            colVisits: 'Visits',
            colLastSeen: 'Last Seen (UTC)',
            colDigestDate: 'Target Date',
            colDigestMode: 'Trigger Mode',
            colDigestSummary: 'Breakdown',
            colDigestSentAt: 'Sent At (UTC)',
            colDigestStatus: 'Status',
            confirmTitle: 'Confirm Email Report Dispatch',
            confirmDesc:
              'This will compose and send the visitor report directly through your Gmail account.',
            confirmModeDaily: 'Daily Summary Task (DAILY)',
            confirmModeManual: 'Anytime Hidden Trigger (MANUAL_HIDDEN)',
            confirmBreakdown: (t: number, g: number, l: number, v: number) =>
              `${t} visitors (${g} Google Auth · ${l} Local without sign-in · ${v} total check-ins)`,
            confirmNeedAuthHint:
              'Confirming will ask Google once for Gmail send permission if your browser session does not hold an active token.',
            confirmBtn: 'Confirm & Send Email',
            sendingBtn: 'Sending Email...',
            cancelBtn: 'Cancel',
          },
    [isArabic]
  );

  const loadOwnerData = useCallback(
    async (dateToLoad: string) => {
      if (!isSiteOwner) return;
      setLoadingLogs(true);
      setErrorMsg('');
      try {
        const [logRows, digestRows] = await Promise.all([
          fetchOwnerVisitorLogs(dateToLoad),
          fetchOwnerDigestHistory(),
        ]);
        setVisitors(logRows);
        setDigests(digestRows);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not load visitor logs.');
      } finally {
        setLoadingLogs(false);
      }
    },
    [fetchOwnerDigestHistory, fetchOwnerVisitorLogs, isSiteOwner]
  );

  useEffect(() => {
    if (!authReady || !isSiteOwner) {
      setVisitors([]);
      setDigests([]);
      return;
    }
    void loadOwnerData(selectedDate);
  }, [authReady, isSiteOwner, loadOwnerData, selectedDate]);

  const handleOwnerSignIn = async () => {
    setLoadingAuth(true);
    setErrorMsg('');
    try {
      await signInWithGoogle(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setLoadingAuth(false);
    }
  };

  const handleAuthorizeGmail = async () => {
    setAuthorizingGmail(true);
    setErrorMsg('');
    try {
      await connectGmailForOwner();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gmail authorization failed.');
    } finally {
      setAuthorizingGmail(false);
    }
  };

  const handleConfirmSend = async () => {
    if (!confirmMode) return;
    setSendingEmail(true);
    setErrorMsg('');
    try {
      if (!gmailConnected) {
        await connectGmailForOwner();
      }
      const savedDigest = await sendOwnerVisitorDigest({
        dateKey: selectedDate,
        visitors,
        triggerMode: confirmMode,
      });
      setDigests((prev) => [savedDigest, ...prev.filter((d) => d.id !== savedDigest.id)]);
      setConfirmMode(null);
      toast(
        isArabic
          ? `تم إرسال تقرير الزوار إلى ${OWNER_DIGEST_EMAIL}`
          : `Visitor report emailed to ${OWNER_DIGEST_EMAIL}.`,
        'badge'
      );
    } catch (err) {
      if (err instanceof GmailAuthRequiredError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to send visitor report email.');
      }
    } finally {
      setSendingEmail(false);
    }
  };

  if (!authReady) {
    return (
      <div
        className="card stack-md"
        data-testid="owner-portal-loading"
        dir={isArabic ? 'rtl' : 'ltr'}
      >
        <div className="row" style={{ gap: 10 }}>
          <span aria-hidden="true">⏳</span>
          <strong className={isArabic ? 'arabic-text' : ''}>{copy.loadingAuth}</strong>
        </div>
      </div>
    );
  }

  if (!isSiteOwner) {
    const signedInOtherEmail = user && !isOfflineMode ? user.email || '' : '';
    return (
      <div
        className="stack-lg"
        data-testid="owner-gate-locked"
        dir={isArabic ? 'rtl' : 'ltr'}
      >
        <div className="row-between row-wrap">
          <span className="badge-pill card-soft-primary mono">{copy.portalTag}</span>
          <button
            type="button"
            className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
            onClick={() => navigate('home')}
          >
            {copy.backHome}
          </button>
        </div>

        <section className="card stack-md" style={{ maxWidth: 560, margin: '0 auto', width: '100%' }}>
          <div className="stack-xs">
            <h1 className={`section-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {copy.lockedTitle}
            </h1>
            <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {copy.lockedSubtitle}
            </p>
          </div>

          {signedInOtherEmail ? (
            <div className="card card-soft-amber stack-sm" data-testid="owner-wrong-account">
              <p className={`small ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0, fontWeight: 700 }}>
                {copy.wrongAccountNote(signedInOtherEmail)}
              </p>
              <div className="row-wrap" style={{ gap: 8 }}>
                <button
                  type="button"
                  className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => void signOut(true)}
                >
                  {copy.signOutSwitch}
                </button>
                <button
                  type="button"
                  className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                  onClick={() => navigate('home')}
                >
                  {copy.backHome}
                </button>
              </div>
            </div>
          ) : (
            <div className="stack-sm">
              <button
                type="button"
                className="gsi-material-button"
                data-testid="owner-google-signin-btn"
                disabled={loadingAuth}
                onClick={() => void handleOwnerSignIn()}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                  padding: '10px 18px',
                  borderRadius: 12,
                  border: '1px solid var(--outline-soft)',
                  background: '#ffffff',
                  color: '#1f1f1f',
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  cursor: 'pointer',
                  width: 'fit-content',
                }}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 48 48"
                  width="20"
                  height="20"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>{loadingAuth ? '...' : copy.signInGoogle}</span>
              </button>
            </div>
          )}

          {errorMsg ? (
            <div className="card card-soft-secondary small" role="alert">
              {errorMsg}
            </div>
          ) : null}
        </section>
      </div>
    );
  }

  return (
    <div
      className="stack-lg"
      data-testid="owner-visitors-dashboard"
      dir={isArabic ? 'rtl' : 'ltr'}
    >
      {/* Top Bar */}
      <section className="card stack-md">
        <div className="row-between row-wrap" style={{ gap: 12 }}>
          <div className="stack-xs" style={{ gap: 4 }}>
            <span className="badge-pill card-soft-primary mono" style={{ width: 'fit-content' }}>
              {copy.portalTag}
            </span>
            <h1 className={`section-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {copy.title}
            </h1>
            <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {copy.subtitle}
            </p>
          </div>

          <div className="row-wrap" style={{ gap: 8, alignItems: 'flex-end' }}>
            <div className="stack-xs" style={{ gap: 4 }}>
              <label htmlFor="owner-visitor-date" className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>
                {copy.dateLabel}
              </label>
              <input
                id="owner-visitor-date"
                type="date"
                dir="ltr"
                className="field field-compact"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value || todayDateKey)}
              />
            </div>

            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              disabled={loadingLogs}
              onClick={() => void loadOwnerData(selectedDate)}
            >
              {loadingLogs ? copy.refreshingBtn : copy.refreshBtn}
            </button>

            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              onClick={() => navigate('home')}
            >
              {copy.backHome}
            </button>
          </div>
        </div>

        {errorMsg ? (
          <div className="card card-soft-secondary small" role="alert">
            {errorMsg}
          </div>
        ) : null}
      </section>

      {/* Gmail Dispatch & Anytime Hidden Trigger Controls */}
      <section className="card card-soft-primary stack-md">
        <div className="row-between row-wrap" style={{ gap: 10 }}>
          <div className="stack-xs" style={{ gap: 4 }}>
            <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {copy.gmailSectionTitle}
            </h2>
            <div className="row-wrap" style={{ gap: 8 }}>
              <span className="badge-pill" style={{ background: 'var(--surface)' }}>
                {copy.recipientLabel}:{' '}
                <bdi dir="ltr" className="mono">{OWNER_DIGEST_EMAIL}</bdi>
              </span>
              <span
                className={`badge-pill ${gmailConnected ? 'card-soft-mint' : 'card-soft-amber'} ${isArabic ? 'arabic-text' : ''}`}
                data-testid="owner-gmail-status"
              >
                {gmailConnected ? copy.gmailReady : copy.gmailNeeded}
              </span>
              <span
                className={`badge-pill ${isSelectedDateDailyPending ? 'card-soft-amber' : 'card-soft-mint'} ${isArabic ? 'arabic-text' : ''}`}
              >
                {isSelectedDateDailyPending ? copy.dailyPendingBadge : copy.dailySentBadge}
              </span>
            </div>
          </div>

          <div className="row-wrap" style={{ gap: 8 }}>
            <button
              type="button"
              className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
              disabled={authorizingGmail}
              onClick={() => void handleAuthorizeGmail()}
            >
              {authorizingGmail ? copy.authorizingBtn : copy.authorizeGmailBtn}
            </button>

            {(isTodaySelected ? dailyDigestPending : isSelectedDateDailyPending) ? (
              <button
                type="button"
                className={`btn btn-mint btn-sm ${isArabic ? 'arabic-text' : ''}`}
                data-testid="trigger-daily-digest-btn"
                disabled={sendingEmail || loadingLogs}
                onClick={() => setConfirmMode('DAILY')}
              >
                {copy.runDailyBtn}
              </button>
            ) : null}

            <button
              type="button"
              className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
              data-testid="trigger-manual-digest-btn"
              disabled={sendingEmail || loadingLogs}
              onClick={() => setConfirmMode('MANUAL_HIDDEN')}
            >
              {copy.manualAnytimeBtn}
            </button>
          </div>
        </div>
      </section>

      {/* Summary KPI Grid */}
      <section className="grid-stats">
        <div className="card stack-xs">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>{copy.statTotal}</span>
          <strong className="display-title">{summary.totalVisitors}</strong>
        </div>
        <div className="card card-soft-mint stack-xs">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>{copy.statGoogle}</span>
          <strong className="display-title">{summary.googleCount}</strong>
        </div>
        <div className="card card-soft-amber stack-xs">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>{copy.statLocal}</span>
          <strong className="display-title">{summary.localCount}</strong>
        </div>
        <div className="card stack-xs">
          <span className={`xs muted ${isArabic ? 'arabic-text' : ''}`}>{copy.statVisits}</span>
          <strong className="display-title">{summary.totalVisits}</strong>
        </div>
      </section>

      {/* Google Signed-In Visitors Table */}
      <section className="card stack-md">
        <div className="row-between">
          <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {copy.googleTableTitle} ({summary.googleCount})
          </h2>
        </div>

        {summary.googleVisitors.length === 0 ? (
          <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {copy.emptyGoogle}
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'start' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--outline-soft)', fontSize: '0.8rem' }}>
                  <th style={{ padding: '8px 10px' }}>{copy.colEmailName}</th>
                  <th style={{ padding: '8px 10px' }}>{copy.colCefr}</th>
                  <th style={{ padding: '8px 10px' }}>{copy.colRoute}</th>
                  <th style={{ padding: '8px 10px' }}>{copy.colVisits}</th>
                  <th style={{ padding: '8px 10px' }}>{copy.colLastSeen}</th>
                </tr>
              </thead>
              <tbody>
                {summary.googleVisitors.map((row) => (
                  <tr key={row.id || row.visitorId} style={{ borderBottom: '1px solid var(--outline-soft)' }}>
                    <td style={{ padding: '10px' }}>
                      <strong className="small"><bdi dir="ltr">{row.email || 'Google user'}</bdi></strong>
                      <div className="xs muted"><bdi>{row.displayName}</bdi></div>
                    </td>
                    <td style={{ padding: '10px' }}>
                      <span dir="ltr" className="badge-pill card-soft-primary mono">{row.cefrLevel}</span>
                    </td>
                    <td style={{ padding: '10px' }} className="small mono">
                      <bdi dir="ltr">{row.lastRoute}</bdi>
                    </td>
                    <td style={{ padding: '10px' }} className="small tabular-nums">
                      <bdi dir="ltr">{row.visitCount}</bdi>
                    </td>
                    <td style={{ padding: '10px' }} className="xs muted mono">
                      <bdi dir="ltr">{formatTimeUtc(row.lastSeenAtMs)}</bdi>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Local Non-Signed-In Visitors Table */}
      <section className="card stack-md">
        <div className="row-between">
          <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {copy.localTableTitle} ({summary.localCount})
          </h2>
        </div>

        {summary.localVisitors.length === 0 ? (
          <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {copy.emptyLocal}
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'start' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--outline-soft)', fontSize: '0.8rem' }}>
                  <th style={{ padding: '8px 10px' }}>{copy.colLocalName}</th>
                  <th style={{ padding: '8px 10px' }}>{copy.colCefr}</th>
                  <th style={{ padding: '8px 10px' }}>{copy.colRoute}</th>
                  <th style={{ padding: '8px 10px' }}>{copy.colVisits}</th>
                  <th style={{ padding: '8px 10px' }}>{copy.colLastSeen}</th>
                </tr>
              </thead>
              <tbody>
                {summary.localVisitors.map((row) => (
                  <tr key={row.id || row.visitorId} style={{ borderBottom: '1px solid var(--outline-soft)' }}>
                    <td style={{ padding: '10px' }}>
                      <strong className="small"><bdi>{row.displayName}</bdi></strong>
                      <div className="xs muted mono"><bdi dir="ltr">{row.visitorId}</bdi></div>
                    </td>
                    <td style={{ padding: '10px' }}>
                      <span dir="ltr" className="badge-pill card-soft-amber mono">{row.cefrLevel}</span>
                    </td>
                    <td style={{ padding: '10px' }} className="small mono">
                      <bdi dir="ltr">{row.lastRoute}</bdi>
                    </td>
                    <td style={{ padding: '10px' }} className="small tabular-nums">
                      <bdi dir="ltr">{row.visitCount}</bdi>
                    </td>
                    <td style={{ padding: '10px' }} className="xs muted mono">
                      <bdi dir="ltr">{formatTimeUtc(row.lastSeenAtMs)}</bdi>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Sent Digests Audit History */}
      <section className="card stack-md">
        <h2 className={`card-title ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
          {copy.digestTableTitle}
        </h2>
        {digests.length === 0 ? (
          <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
            {copy.emptyDigests}
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'start' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--outline-soft)', fontSize: '0.8rem' }}>
                  <th style={{ padding: '8px 10px' }}>{copy.colDigestDate}</th>
                  <th style={{ padding: '8px 10px' }}>{copy.colDigestMode}</th>
                  <th style={{ padding: '8px 10px' }}>{copy.colDigestSummary}</th>
                  <th style={{ padding: '8px 10px' }}>{copy.colDigestSentAt}</th>
                  <th style={{ padding: '8px 10px' }}>{copy.colDigestStatus}</th>
                </tr>
              </thead>
              <tbody>
                {digests.map((d) => (
                  <tr key={d.id || `${d.dateKey}_${d.sentAtMs}`} style={{ borderBottom: '1px solid var(--outline-soft)' }}>
                    <td style={{ padding: '10px' }} className="small mono">
                      <bdi dir="ltr">{d.dateKey}</bdi>
                    </td>
                    <td style={{ padding: '10px' }}>
                      <span dir="ltr" className="badge-pill card-soft-primary mono">{d.triggerMode}</span>
                    </td>
                    <td style={{ padding: '10px' }} className="small tabular-nums">
                      <bdi dir="ltr">{d.totalVisitors} ({d.googleCount} Google / {d.localCount} Local)</bdi>
                    </td>
                    <td style={{ padding: '10px' }} className="xs muted mono">
                      <bdi dir="ltr">{formatTimeUtc(d.sentAtMs)}</bdi>
                    </td>
                    <td style={{ padding: '10px' }}>
                      <span dir="ltr" className="badge-pill card-soft-mint mono">{d.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Mandatory Confirmation Modal before sending email via Gmail */}
      {confirmMode
        ? (() => {
            const modalNode = (
              <div
                className="modal-root"
          role="dialog"
          aria-modal="true"
          aria-labelledby="owner-email-confirm-title"
          data-testid="owner-email-confirm-modal"
          onClick={() => !sendingEmail && setConfirmMode(null)}
        >
          <div className="modal-card stack-md" onClick={(e) => e.stopPropagation()}>
            <h2
              id="owner-email-confirm-title"
              className={`card-title ${isArabic ? 'arabic-text' : ''}`}
              style={{ margin: 0 }}
            >
              {copy.confirmTitle}
            </h2>
            <p className={`small muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
              {copy.confirmDesc}
            </p>

            <div className="card card-soft-primary stack-xs" style={{ gap: 6 }}>
              <div className="small">
                <strong>{copy.recipientLabel}:</strong>{' '}
                <span className="mono">{OWNER_DIGEST_EMAIL}</span>
              </div>
              <div className="small">
                <strong>{copy.dateLabel}:</strong>{' '}
                <span className="mono">{selectedDate}</span>
              </div>
              <div className="small">
                <strong>{copy.colDigestMode}:</strong>{' '}
                <span>{confirmMode === 'DAILY' ? copy.confirmModeDaily : copy.confirmModeManual}</span>
              </div>
              <div className="small">
                <strong>{copy.colDigestSummary}:</strong>{' '}
                <span>
                  {copy.confirmBreakdown(
                    summary.totalVisitors,
                    summary.googleCount,
                    summary.localCount,
                    summary.totalVisits
                  )}
                </span>
              </div>
            </div>

            {!gmailConnected ? (
              <p className={`xs muted ${isArabic ? 'arabic-text' : ''}`} style={{ margin: 0 }}>
                {copy.confirmNeedAuthHint}
              </p>
            ) : null}

            <div className="row-wrap" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className={`btn btn-outline btn-sm ${isArabic ? 'arabic-text' : ''}`}
                disabled={sendingEmail}
                onClick={() => setConfirmMode(null)}
              >
                {copy.cancelBtn}
              </button>
              <button
                type="button"
                className={`btn btn-primary btn-sm ${isArabic ? 'arabic-text' : ''}`}
                data-testid="owner-email-confirm-send-btn"
                disabled={sendingEmail}
                onClick={() => void handleConfirmSend()}
              >
                {sendingEmail ? copy.sendingBtn : copy.confirmBtn}
              </button>
            </div>
                </div>
              </div>
            );
            return typeof document === 'undefined'
              ? modalNode
              : createPortal(modalNode, document.body);
          })()
        : null}
    </div>
  );
};

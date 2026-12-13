import {
  CefrLevel,
  VisitorAuthMode,
  VisitorDigestRecord,
  VisitorDigestTriggerMode,
  VisitorLogRecord,
} from '../types';

export const OWNER_DIGEST_EMAIL = 'radwana423@gmail.com';
export const HIDDEN_OWNER_PATHS = ['/_owner/visitors', '/__visitors'] as const;
export const OWNER_ROUTE_ID = 'owner_visits' as const;

const VALID_CEFR_SET = new Set<string>([
  CefrLevel.A1,
  CefrLevel.A2,
  CefrLevel.B1,
  CefrLevel.B2,
]);

const GENERIC_VISITOR_NAMES = new Set<string>([
  'offline explorer',
  'local explorer',
  'explorer',
  'guest',
  'friend',
  'speaker',
  'player',
  'lingo member',
  'google learner',
  'متصفّح محلي',
  'متصفح محلي',
  'مستكشف محلي',
]);

export function isGenericVisitorName(name?: string | null): boolean {
  const clean = String(name || '').trim().toLowerCase();
  if (!clean) return true;
  return GENERIC_VISITOR_NAMES.has(clean);
}

export function pickPreferredVisitorDisplayName(
  incoming?: string | null,
  existing?: string | null,
  fallbackName = 'Local Explorer'
): string {
  const cleanIncoming = String(incoming || '').trim().slice(0, 50);
  const cleanExisting = String(existing || '').trim().slice(0, 50);
  if (cleanIncoming && !isGenericVisitorName(cleanIncoming)) {
    return cleanIncoming;
  }
  if (cleanExisting && !isGenericVisitorName(cleanExisting)) {
    return cleanExisting;
  }
  return cleanIncoming || cleanExisting || String(fallbackName || 'Local Explorer').trim().slice(0, 50);
}

export function formatVisitDateKey(nowMs: number = Date.now()): string {
  const safeMs = Number.isFinite(nowMs) && nowMs > 0 ? nowMs : Date.now();
  return new Date(safeMs).toISOString().slice(0, 10);
}

export function sanitizeVisitorId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, 110);
  return cleaned || 'guest_anonymous01';
}

export function buildVisitorDocId(dateKey: string, visitorId: string): string {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || '').trim())
    ? String(dateKey).trim()
    : formatVisitDateKey();
  const safeId = sanitizeVisitorId(visitorId).slice(0, 110);
  return `${safeDate}__${safeId}`;
}

export function isAuthorizedVisitorOwner(
  user: { email?: string | null; emailVerified?: boolean | null } | null | undefined
): boolean {
  if (!user || user.emailVerified !== true) return false;
  return String(user.email || '').trim().toLowerCase() === OWNER_DIGEST_EMAIL;
}

export function isHiddenOwnerPath(pathname: string = '', search: string = ''): boolean {
  const normalizedPath = String(pathname || '')
    .trim()
    .toLowerCase()
    .replace(/\/+$/, '');
  if (HIDDEN_OWNER_PATHS.some((p) => normalizedPath === p)) {
    return true;
  }
  const params = new URLSearchParams(String(search || ''));
  return params.get('view') === OWNER_ROUTE_ID;
}

export function sanitizeVisitorCheckInInput(input: {
  dateKey?: string;
  visitorId: string;
  authMode: VisitorAuthMode;
  email?: string | null;
  displayName?: string | null;
  cefrLevel?: string | null;
  lastRoute?: string | null;
  nowMs?: number;
}): {
  docId: string;
  dateKey: string;
  visitorId: string;
  authMode: VisitorAuthMode;
  email: string;
  displayName: string;
  cefrLevel: string;
  lastRoute: string;
  nowMs: number;
} {
  const nowMs =
    typeof input.nowMs === 'number' && Number.isFinite(input.nowMs) && input.nowMs >= 0
      ? Math.round(input.nowMs)
      : Date.now();
  const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(String(input.dateKey || '').trim())
    ? String(input.dateKey).trim()
    : formatVisitDateKey(nowMs);
  const visitorId = sanitizeVisitorId(input.visitorId);
  const authMode: VisitorAuthMode = input.authMode === 'GOOGLE' ? 'GOOGLE' : 'LOCAL';
  const email =
    authMode === 'GOOGLE'
      ? String(input.email || '')
          .trim()
          .slice(0, 120)
      : '';
  const fallbackName =
    authMode === 'GOOGLE'
      ? (email.split('@')[0] || 'Google Learner').slice(0, 50)
      : 'Local Explorer';
  const displayName = String(input.displayName || '').trim().slice(0, 50) || fallbackName;
  const rawCefr = String(input.cefrLevel || '').trim().toUpperCase();
  const cefrLevel = VALID_CEFR_SET.has(rawCefr) ? rawCefr : CefrLevel.B1;
  const rawRoute = String(input.lastRoute || '').trim().toLowerCase().slice(0, 30);
  const lastRoute = rawRoute && rawRoute !== OWNER_ROUTE_ID ? rawRoute : 'home';

  return {
    docId: buildVisitorDocId(dateKey, visitorId),
    dateKey,
    visitorId,
    authMode,
    email,
    displayName,
    cefrLevel,
    lastRoute,
    nowMs,
  };
}

export interface VisitorSummaryStats {
  totalVisitors: number;
  googleCount: number;
  localCount: number;
  totalVisits: number;
  googleVisitors: VisitorLogRecord[];
  localVisitors: VisitorLogRecord[];
}

export function summarizeVisitors(logs: readonly VisitorLogRecord[]): VisitorSummaryStats {
  const sorted = [...(logs || [])].sort(
    (a, b) => Number(b.lastSeenAtMs || 0) - Number(a.lastSeenAtMs || 0)
  );
  const googleVisitors = sorted.filter((l) => l.authMode === 'GOOGLE');
  const localVisitors = sorted.filter((l) => l.authMode !== 'GOOGLE');
  const totalVisits = sorted.reduce(
    (sum, item) => sum + Math.max(1, Number(item.visitCount || 1)),
    0
  );
  return {
    totalVisitors: sorted.length,
    googleCount: googleVisitors.length,
    localCount: localVisitors.length,
    totalVisits,
    googleVisitors,
    localVisitors,
  };
}

export function isDailyDigestPending(
  dateKey: string,
  digests: readonly VisitorDigestRecord[]
): boolean {
  const targetDate = String(dateKey || '').trim();
  if (!targetDate) return false;
  return !(digests || []).some(
    (d) => d.dateKey === targetDate && d.status === 'SENT' && d.triggerMode === 'DAILY'
  );
}

export function upsertLocalVisitorLogRecord(
  existing: readonly VisitorLogRecord[],
  sanitized: ReturnType<typeof sanitizeVisitorCheckInInput>,
  maxRows = 300
): VisitorLogRecord[] {
  const list = Array.isArray(existing) ? [...existing] : [];
  const idx = list.findIndex(
    (item) =>
      (item.id && item.id === sanitized.docId) ||
      (item.dateKey === sanitized.dateKey && item.visitorId === sanitized.visitorId)
  );
  if (idx >= 0) {
    const prev = list[idx];
    list[idx] = {
      ...prev,
      id: sanitized.docId,
      dateKey: sanitized.dateKey,
      visitorId: sanitized.visitorId,
      authMode: sanitized.authMode,
      email: sanitized.authMode === 'GOOGLE' ? sanitized.email || prev.email || '' : '',
      displayName: pickPreferredVisitorDisplayName(
        sanitized.displayName,
        prev.displayName,
        sanitized.displayName
      ),
      cefrLevel: sanitized.cefrLevel || prev.cefrLevel,
      lastRoute: sanitized.lastRoute || prev.lastRoute,
      firstSeenAtMs: Number(prev.firstSeenAtMs || sanitized.nowMs),
      lastSeenAtMs: Math.max(Number(prev.lastSeenAtMs || 0), sanitized.nowMs),
      visitCount: Math.max(1, Number(prev.visitCount || 1)) + 1,
      updatedAtMs: sanitized.nowMs,
    };
  } else {
    list.push({
      id: sanitized.docId,
      dateKey: sanitized.dateKey,
      visitorId: sanitized.visitorId,
      authMode: sanitized.authMode,
      email: sanitized.email,
      displayName: sanitized.displayName,
      cefrLevel: sanitized.cefrLevel,
      lastRoute: sanitized.lastRoute,
      firstSeenAtMs: sanitized.nowMs,
      lastSeenAtMs: sanitized.nowMs,
      visitCount: 1,
      createdAtMs: sanitized.nowMs,
      updatedAtMs: sanitized.nowMs,
    });
  }
  return list
    .sort((a, b) => Number(b.lastSeenAtMs || 0) - Number(a.lastSeenAtMs || 0))
    .slice(0, Math.max(20, maxRows));
}

export function mergeVisitorLogs(
  primary: readonly VisitorLogRecord[],
  secondary: readonly VisitorLogRecord[]
): VisitorLogRecord[] {
  const byKey = new Map<string, VisitorLogRecord>();
  const addRow = (row: VisitorLogRecord) => {
    const key = row.id || buildVisitorDocId(row.dateKey, row.visitorId);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, row);
      return;
    }
    const existingVisits = Math.max(1, Number(existing.visitCount || 1));
    const incomingVisits = Math.max(1, Number(row.visitCount || 1));
    const useIncoming =
      Number(row.lastSeenAtMs || 0) > Number(existing.lastSeenAtMs || 0) ||
      incomingVisits > existingVisits;
    const base = useIncoming ? row : existing;
    const other = useIncoming ? existing : row;
    byKey.set(key, {
      ...base,
      displayName: pickPreferredVisitorDisplayName(
        base.displayName,
        other.displayName,
        base.displayName
      ),
      email: base.authMode === 'GOOGLE' ? base.email || other.email || '' : '',
      firstSeenAtMs: Math.min(
        Number(existing.firstSeenAtMs || base.firstSeenAtMs || 0) || Number(base.lastSeenAtMs || 0),
        Number(row.firstSeenAtMs || other.firstSeenAtMs || 0) || Number(row.lastSeenAtMs || 0)
      ),
      lastSeenAtMs: Math.max(Number(existing.lastSeenAtMs || 0), Number(row.lastSeenAtMs || 0)),
      visitCount: Math.max(existingVisits, incomingVisits),
    });
  };
  (primary || []).forEach(addRow);
  (secondary || []).forEach(addRow);
  return Array.from(byKey.values()).sort(
    (a, b) => Number(b.lastSeenAtMs || 0) - Number(a.lastSeenAtMs || 0)
  );
}

export function mergeVisitorDigests(
  primary: readonly VisitorDigestRecord[],
  secondary: readonly VisitorDigestRecord[],
  maxRows = 50
): VisitorDigestRecord[] {
  const byKey = new Map<string, VisitorDigestRecord>();
  for (const item of [...(primary || []), ...(secondary || [])]) {
    const key = item.id || `${item.dateKey}__${item.triggerMode}__${item.sentAtMs}`;
    if (!byKey.has(key)) {
      byKey.set(key, item);
    }
  }
  return Array.from(byKey.values())
    .sort((a, b) => Number(b.sentAtMs || 0) - Number(a.sentAtMs || 0))
    .slice(0, Math.max(1, maxRows));
}

export function encodeBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(String(input || ''));
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  const base64 = btoa(binary);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function encodeMimeHeaderUtf8(value: string): string {
  const clean = String(value || '').replace(/[\r\n]+/g, ' ').trim();
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  const bytes = new TextEncoder().encode(clean);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return `=?UTF-8?B?${btoa(binary)}?=`;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatUtcTimestamp(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return 'N/A';
  return new Date(ms).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

export function buildVisitorDigestEmailRaw(params: {
  dateKey: string;
  visitors: readonly VisitorLogRecord[];
  triggerMode: VisitorDigestTriggerMode;
  triggeredByEmail?: string;
  siteUrl?: string;
}): {
  raw: string;
  subject: string;
  textBody: string;
  summary: VisitorSummaryStats;
} {
  const dateKey = String(params.dateKey || formatVisitDateKey()).replace(/[\r\n]+/g, '');
  const summary = summarizeVisitors(params.visitors);
  const triggerLabel =
    params.triggerMode === 'DAILY' ? 'Daily Summary Task' : 'Manual Hidden-Path Trigger';
  const subject = `LingoClub Visitors (${dateKey}) — ${summary.totalVisitors} total (${summary.googleCount} Google, ${summary.localCount} Local)`;
  const safeSiteUrl = String(params.siteUrl || 'https://lingoclub.app').replace(/[\r\n]+/g, '');
  const safeTriggeredBy = String(params.triggeredByEmail || OWNER_DIGEST_EMAIL).replace(/[\r\n]+/g, '');

  const formatTextRow = (v: VisitorLogRecord, idx: number): string => {
    const identity =
      v.authMode === 'GOOGLE'
        ? `${v.email || '(no email)'} [Name: ${v.displayName}]`
        : `${v.displayName} (Local without sign-in · ID: ${v.visitorId})`;
    return `${idx + 1}. ${identity} | Visits: ${v.visitCount} | Level: ${v.cefrLevel} | Route: ${v.lastRoute} | First: ${formatUtcTimestamp(v.firstSeenAtMs)} | Last: ${formatUtcTimestamp(v.lastSeenAtMs)}`;
  };

  const textLines: string[] = [
    `LingoClub Studio — Website Visitor Report (${dateKey})`,
    `Dispatch Mode: ${triggerLabel}`,
    `Triggered By: ${safeTriggeredBy}`,
    `Site: ${safeSiteUrl}`,
    '',
    `Summary: ${summary.totalVisitors} unique visitors · ${summary.googleCount} Google Auth · ${summary.localCount} Local (no sign-in) · ${summary.totalVisits} total check-ins`,
    '',
    '=== Google Auth Visitors (Email) ===',
    ...(summary.googleVisitors.length > 0
      ? summary.googleVisitors.map((v, idx) => formatTextRow(v, idx))
      : ['(None recorded for this date)']),
    '',
    '=== Local Explorers Without Sign-In (Display Name) ===',
    ...(summary.localVisitors.length > 0
      ? summary.localVisitors.map((v, idx) => formatTextRow(v, idx))
      : ['(None recorded for this date)']),
  ];
  const textBody = textLines.join('\r\n');

  const renderHtmlRows = (rows: readonly VisitorLogRecord[], isGoogle: boolean): string => {
    if (rows.length === 0) {
      return `<tr><td colspan="5" style="padding:12px;color:#64748b;font-size:13px;">None recorded for this date.</td></tr>`;
    }
    return rows
      .map((v) => {
        const primary = isGoogle
          ? `<strong>${escapeHtml(v.email || 'Google user')}</strong><div style="color:#64748b;font-size:12px;">${escapeHtml(v.displayName)}</div>`
          : `<strong>${escapeHtml(v.displayName)}</strong><div style="color:#64748b;font-size:12px;">Local ID: ${escapeHtml(v.visitorId)}</div>`;
        return `<tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;">${primary}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;">${escapeHtml(v.cefrLevel)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;">${escapeHtml(v.lastRoute)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:13px;">${Math.max(1, Number(v.visitCount || 1))}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;font-size:12px;color:#475569;">${escapeHtml(formatUtcTimestamp(v.lastSeenAtMs))}</td>
        </tr>`;
      })
      .join('');
  };

  const htmlBody = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
    <div style="max-width:720px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;">
      <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #eef2ff;padding-bottom:14px;margin-bottom:18px;">
        <div>
          <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;color:#4f46e5;text-transform:uppercase;">LingoClub Visitor Digest</div>
          <h1 style="margin:4px 0 0;font-size:20px;">Website Visitors for ${escapeHtml(dateKey)}</h1>
        </div>
        <div style="font-size:12px;color:#475569;text-align:right;">
          <div>${escapeHtml(triggerLabel)}</div>
          <div>${escapeHtml(safeSiteUrl)}</div>
        </div>
      </div>

      <table role="presentation" style="width:100%;border-collapse:collapse;margin-bottom:20px;">
        <tr>
          <td style="padding:12px;background:#eef2ff;border-radius:10px;text-align:center;">
            <div style="font-size:20px;font-weight:800;color:#3730a3;">${summary.totalVisitors}</div>
            <div style="font-size:12px;color:#4f46e5;">Unique Visitors</div>
          </td>
          <td style="width:10px;"></td>
          <td style="padding:12px;background:#ecfdf5;border-radius:10px;text-align:center;">
            <div style="font-size:20px;font-weight:800;color:#065f46;">${summary.googleCount}</div>
            <div style="font-size:12px;color:#059669;">Google Auth</div>
          </td>
          <td style="width:10px;"></td>
          <td style="padding:12px;background:#fff7ed;border-radius:10px;text-align:center;">
            <div style="font-size:20px;font-weight:800;color:#9a3412;">${summary.localCount}</div>
            <div style="font-size:12px;color:#d97706;">Local (No Sign-In)</div>
          </td>
          <td style="width:10px;"></td>
          <td style="padding:12px;background:#f1f5f9;border-radius:10px;text-align:center;">
            <div style="font-size:20px;font-weight:800;color:#1e293b;">${summary.totalVisits}</div>
            <div style="font-size:12px;color:#475569;">Total Check-ins</div>
          </td>
        </tr>
      </table>

      <h2 style="font-size:15px;margin:18px 0 8px;">Signed-In Google Visitors (${summary.googleCount})</h2>
      <table style="width:100%;border-collapse:collapse;margin-bottom:20px;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
        <thead>
          <tr style="background:#f8fafc;text-align:left;font-size:12px;color:#475569;">
            <th style="padding:10px 12px;border-bottom:1px solid #e2e8f0;">Email & Name</th>
            <th style="padding:10px 12px;border-bottom:1px solid #e2e8f0;">CEFR</th>
            <th style="padding:10px 12px;border-bottom:1px solid #e2e8f0;">Route</th>
            <th style="padding:10px 12px;border-bottom:1px solid #e2e8f0;">Visits</th>
            <th style="padding:10px 12px;border-bottom:1px solid #e2e8f0;">Last Seen</th>
          </tr>
        </thead>
        <tbody>${renderHtmlRows(summary.googleVisitors, true)}</tbody>
      </table>

      <h2 style="font-size:15px;margin:18px 0 8px;">Local Visitors Without Sign-In (${summary.localCount})</h2>
      <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
        <thead>
          <tr style="background:#f8fafc;text-align:left;font-size:12px;color:#475569;">
            <th style="padding:10px 12px;border-bottom:1px solid #e2e8f0;">Display Name & Local ID</th>
            <th style="padding:10px 12px;border-bottom:1px solid #e2e8f0;">CEFR</th>
            <th style="padding:10px 12px;border-bottom:1px solid #e2e8f0;">Route</th>
            <th style="padding:10px 12px;border-bottom:1px solid #e2e8f0;">Visits</th>
            <th style="padding:10px 12px;border-bottom:1px solid #e2e8f0;">Last Seen</th>
          </tr>
        </thead>
        <tbody>${renderHtmlRows(summary.localVisitors, false)}</tbody>
      </table>
    </div>
  </body>
</html>`;

  const boundary = `lingoclub_${dateKey.replace(/-/g, '')}_digest_boundary`;
  const mimeParts = [
    `To: ${OWNER_DIGEST_EMAIL}`,
    `Subject: ${encodeMimeHeaderUtf8(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    btoa(
      Array.from(new TextEncoder().encode(textBody))
        .map((b) => String.fromCharCode(b))
        .join('')
    ),
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    btoa(
      Array.from(new TextEncoder().encode(htmlBody))
        .map((b) => String.fromCharCode(b))
        .join('')
    ),
    '',
    `--${boundary}--`,
  ];

  const rawMime = mimeParts.join('\r\n');
  return {
    raw: encodeBase64UrlUtf8(rawMime),
    subject,
    textBody,
    summary,
  };
}

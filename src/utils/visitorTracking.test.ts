import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OWNER_DIGEST_EMAIL,
  buildVisitorDigestEmailRaw,
  buildVisitorDocId,
  encodeBase64UrlUtf8,
  formatVisitDateKey,
  isAuthorizedVisitorOwner,
  isDailyDigestPending,
  isGenericVisitorName,
  isHiddenOwnerPath,
  mergeVisitorDigests,
  mergeVisitorLogs,
  pickPreferredVisitorDisplayName,
  sanitizeVisitorCheckInInput,
  summarizeVisitors,
  upsertLocalVisitorLogRecord,
} from './visitorTracking';
import { isIosUserAgent } from './iosCompat';
import { resolveInitialRouteFromSearch } from './gameLogic';

function decodeBase64UrlUtf8(b64u: string): string {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const binary = atob(b64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

test('formatVisitDateKey and buildVisitorDocId produce deterministic Firestore-safe keys', () => {
  const dateKey = formatVisitDateKey(Date.UTC(2026, 11, 12, 14, 30, 0));
  assert.equal(dateKey, '2026-12-12');

  const docId = buildVisitorDocId(dateKey, 'guest_abc123456789');
  assert.equal(docId, '2026-12-12__guest_abc123456789');
  assert.ok(docId.length <= 128);
  assert.match(docId, /^[a-zA-Z0-9_-]+$/);

  const longId = buildVisitorDocId(dateKey, 'uid_' + 'x'.repeat(200));
  assert.ok(longId.length <= 128);
});

test('isAuthorizedVisitorOwner enforces verified radwana423@gmail.com only', () => {
  assert.equal(isAuthorizedVisitorOwner(null), false);
  assert.equal(
    isAuthorizedVisitorOwner({ email: OWNER_DIGEST_EMAIL, emailVerified: false }),
    false
  );
  assert.equal(
    isAuthorizedVisitorOwner({ email: 'other@gmail.com', emailVerified: true }),
    false
  );
  assert.equal(
    isAuthorizedVisitorOwner({ email: '  RadwanA423@gmail.com ', emailVerified: true }),
    true
  );
});

test('hidden owner paths and ?view=owner_visits resolve to owner_visits cleanly', () => {
  assert.equal(isHiddenOwnerPath('/_owner/visitors', ''), true);
  assert.equal(isHiddenOwnerPath('/_owner/visitors/', ''), true);
  assert.equal(isHiddenOwnerPath('/__visitors', ''), true);
  assert.equal(isHiddenOwnerPath('/', '?view=owner_visits'), true);
  assert.equal(isHiddenOwnerPath('/', '?view=home'), false);

  assert.deepEqual(resolveInitialRouteFromSearch('', '/_owner/visitors'), {
    route: 'owner_visits',
    autostart: false,
  });
  assert.deepEqual(resolveInitialRouteFromSearch('', '/_owner/visitors/'), {
    route: 'owner_visits',
    autostart: false,
  });
  assert.deepEqual(resolveInitialRouteFromSearch('', '/', '#/_owner/visitors'), {
    route: 'owner_visits',
    autostart: false,
  });
  assert.deepEqual(resolveInitialRouteFromSearch('?view=_owner/visitors', '/'), {
    route: 'owner_visits',
    autostart: false,
  });
  assert.deepEqual(resolveInitialRouteFromSearch('?view=owner_visits', '/'), {
    route: 'owner_visits',
    autostart: false,
  });
  assert.deepEqual(resolveInitialRouteFromSearch('?view=quiz', '/'), {
    route: 'quiz',
    autostart: false,
  });
  assert.deepEqual(resolveInitialRouteFromSearch('', '/', '', 'owner_visits'), {
    route: 'owner_visits',
    autostart: false,
  });
  assert.deepEqual(resolveInitialRouteFromSearch('?view=home', '/', '', 'owner_visits'), {
    route: 'home',
    autostart: false,
  });
});

test('upsertLocalVisitorLogRecord, mergeVisitorLogs, and mergeVisitorDigests keep local fallback accurate', () => {
  const first = sanitizeVisitorCheckInInput({
    dateKey: '2026-12-12',
    visitorId: 'guest_local_1',
    authMode: 'LOCAL',
    displayName: 'Zayd',
    cefrLevel: 'B1',
    lastRoute: 'home',
    nowMs: 1000,
  });
  const second = sanitizeVisitorCheckInInput({
    dateKey: '2026-12-12',
    visitorId: 'guest_local_1',
    authMode: 'LOCAL',
    displayName: 'Zayd Updated',
    cefrLevel: 'B2',
    lastRoute: 'quiz',
    nowMs: 2500,
  });

  let rows = upsertLocalVisitorLogRecord([], first);
  rows = upsertLocalVisitorLogRecord(rows, second);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].visitCount, 2);
  assert.equal(rows[0].displayName, 'Zayd Updated');
  assert.equal(rows[0].firstSeenAtMs, 1000);
  assert.equal(rows[0].lastSeenAtMs, 2500);

  const mergedLogs = mergeVisitorLogs(rows, [
    {
      ...rows[0],
      visitCount: 4,
      lastSeenAtMs: 4000,
    },
  ]);
  assert.equal(mergedLogs.length, 1);
  assert.equal(mergedLogs[0].visitCount, 4);

  const mergedDigests = mergeVisitorDigests(
    [
      {
        id: '2026-12-12',
        dateKey: '2026-12-12',
        recipientEmail: OWNER_DIGEST_EMAIL,
        triggeredByEmail: OWNER_DIGEST_EMAIL,
        triggerMode: 'DAILY',
        totalVisitors: 1,
        googleCount: 0,
        localCount: 1,
        totalVisits: 4,
        status: 'SENT',
        sentAtMs: 5000,
      },
    ],
    [
      {
        id: '2026-12-12',
        dateKey: '2026-12-12',
        recipientEmail: OWNER_DIGEST_EMAIL,
        triggeredByEmail: OWNER_DIGEST_EMAIL,
        triggerMode: 'DAILY',
        totalVisitors: 1,
        googleCount: 0,
        localCount: 1,
        totalVisits: 4,
        status: 'SENT',
        sentAtMs: 5000,
      },
    ]
  );
  assert.equal(mergedDigests.length, 1);
});

test('sanitizeVisitorCheckInInput strips spoofed email for LOCAL visitors and prevents owner_visits leakage', () => {
  const localSanitized = sanitizeVisitorCheckInInput({
    dateKey: '2026-12-12',
    visitorId: 'guest_9876543210abcd',
    authMode: 'LOCAL',
    email: 'attacker@gmail.com',
    displayName: '  ليث الدمشقي  ',
    cefrLevel: 'invalid',
    lastRoute: 'owner_visits',
    nowMs: 1_700_000_000_000,
  });

  assert.equal(localSanitized.authMode, 'LOCAL');
  assert.equal(localSanitized.email, '');
  assert.equal(localSanitized.displayName, 'ليث الدمشقي');
  assert.equal(localSanitized.cefrLevel, 'B1');
  assert.equal(localSanitized.lastRoute, 'home');
  assert.equal(localSanitized.docId, '2026-12-12__guest_9876543210abcd');

  const googleSanitized = sanitizeVisitorCheckInInput({
    dateKey: '2026-12-12',
    visitorId: 'googleUid12345',
    authMode: 'GOOGLE',
    email: 'Student@Example.com',
    displayName: 'Student Name',
    cefrLevel: 'b2',
    lastRoute: 'arcade',
    nowMs: 1_700_000_000_500,
  });
  assert.equal(googleSanitized.email, 'Student@Example.com');
  assert.equal(googleSanitized.cefrLevel, 'B2');
  assert.equal(googleSanitized.lastRoute, 'arcade');
});

test('summarizeVisitors and isDailyDigestPending separate Google vs Local visitors and track daily task state', () => {
  const logs = [
    {
      dateKey: '2026-12-12',
      visitorId: 'u1',
      authMode: 'GOOGLE' as const,
      email: 'maya@example.com',
      displayName: 'Maya',
      cefrLevel: 'B1',
      lastRoute: 'quiz',
      firstSeenAtMs: 1000,
      lastSeenAtMs: 2000,
      visitCount: 3,
    },
    {
      dateKey: '2026-12-12',
      visitorId: 'guest_111111111111',
      authMode: 'LOCAL' as const,
      email: '',
      displayName: 'Omar Local',
      cefrLevel: 'A2',
      lastRoute: 'home',
      firstSeenAtMs: 1500,
      lastSeenAtMs: 3000,
      visitCount: 2,
    },
  ];
  const stats = summarizeVisitors(logs);
  assert.equal(stats.totalVisitors, 2);
  assert.equal(stats.googleCount, 1);
  assert.equal(stats.localCount, 1);
  assert.equal(stats.totalVisits, 5);
  assert.equal(stats.localVisitors[0].displayName, 'Omar Local');

  assert.equal(isDailyDigestPending('2026-12-12', []), true);
  assert.equal(
    isDailyDigestPending('2026-12-12', [
      {
        dateKey: '2026-12-12',
        recipientEmail: OWNER_DIGEST_EMAIL,
        triggeredByEmail: OWNER_DIGEST_EMAIL,
        triggerMode: 'MANUAL_HIDDEN',
        totalVisitors: 2,
        googleCount: 1,
        localCount: 1,
        totalVisits: 5,
        status: 'SENT',
        sentAtMs: 4000,
      },
    ]),
    true,
    'Manual hidden trigger should not mark daily task completed unless DAILY mode sent'
  );
  assert.equal(
    isDailyDigestPending('2026-12-12', [
      {
        dateKey: '2026-12-12',
        recipientEmail: OWNER_DIGEST_EMAIL,
        triggeredByEmail: OWNER_DIGEST_EMAIL,
        triggerMode: 'DAILY',
        totalVisitors: 2,
        googleCount: 1,
        localCount: 1,
        totalVisits: 5,
        status: 'SENT',
        sentAtMs: 5000,
      },
    ]),
    false
  );
});

test('buildVisitorDigestEmailRaw builds base64url UTF-8 RFC 2822 email locked to radwana423@gmail.com and escapes HTML', () => {
  const { raw, textBody, summary } = buildVisitorDigestEmailRaw({
    dateKey: '2026-12-12',
    triggerMode: 'MANUAL_HIDDEN',
    triggeredByEmail: OWNER_DIGEST_EMAIL,
    siteUrl: 'https://lingoclub.example',
    visitors: [
      {
        dateKey: '2026-12-12',
        visitorId: 'u_google_1',
        authMode: 'GOOGLE',
        email: 'learner@gmail.com',
        displayName: 'سارة الشامية',
        cefrLevel: 'B2',
        lastRoute: 'speaking',
        firstSeenAtMs: Date.UTC(2026, 11, 12, 8, 0, 0),
        lastSeenAtMs: Date.UTC(2026, 11, 12, 9, 30, 0),
        visitCount: 2,
      },
      {
        dateKey: '2026-12-12',
        visitorId: 'guest_xss_123456',
        authMode: 'LOCAL',
        email: '',
        displayName: '<script>alert(1)</script>',
        cefrLevel: 'A1',
        lastRoute: 'home',
        firstSeenAtMs: Date.UTC(2026, 11, 12, 10, 0, 0),
        lastSeenAtMs: Date.UTC(2026, 11, 12, 10, 15, 0),
        visitCount: 1,
      },
    ],
  });

  assert.equal(summary.totalVisitors, 2);
  assert.ok(!raw.includes('+') && !raw.includes('/') && !raw.includes('='));

  const decodedMime = decodeBase64UrlUtf8(raw);
  assert.ok(decodedMime.startsWith(`To: ${OWNER_DIGEST_EMAIL}\r\n`));
  assert.match(textBody, /learner@gmail\.com/);
  assert.match(textBody, /سارة الشامية/);

  // Verify HTML section escapes script tag cleanly
  const htmlMatch = decodedMime.match(
    /Content-Type: text\/html; charset="UTF-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n([A-Za-z0-9+/=]+)/
  );
  assert.ok(htmlMatch, 'HTML base64 MIME part should be present');
  const htmlBytes = Buffer.from(htmlMatch[1], 'base64').toString('utf8');
  assert.ok(htmlBytes.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!htmlBytes.includes('<script>alert(1)</script>'));
  assert.ok(htmlBytes.includes('سارة الشامية'));

  // Confirm base64url helper preserves Arabic UTF-8 directly
  const rt = decodeBase64UrlUtf8(encodeBase64UrlUtf8('أهلاً سارة'));
  assert.equal(rt, 'أهلاً سارة');
});

test('Visitor tracking preserves written player names instead of overwriting with Offline Explorer', () => {
  assert.equal(isGenericVisitorName('Offline Explorer'), true);
  assert.equal(isGenericVisitorName('متصفّح محلي'), true);
  assert.equal(isGenericVisitorName('Sara'), false);
  assert.equal(
    pickPreferredVisitorDisplayName('Offline Explorer', 'Sara', 'Local Explorer'),
    'Sara'
  );
  assert.equal(
    pickPreferredVisitorDisplayName('عمر', 'Offline Explorer', 'Local Explorer'),
    'عمر'
  );

  const initialWritten = sanitizeVisitorCheckInInput({
    dateKey: '2026-12-13',
    visitorId: 'guest_player_abc',
    authMode: 'LOCAL',
    displayName: 'Youssef',
    cefrLevel: 'B1',
    lastRoute: 'quiz',
    nowMs: 1000,
  });
  const laterGeneric = sanitizeVisitorCheckInInput({
    dateKey: '2026-12-13',
    visitorId: 'guest_player_abc',
    authMode: 'LOCAL',
    displayName: 'Offline Explorer',
    cefrLevel: 'B1',
    lastRoute: 'home',
    nowMs: 2000,
  });

  let rows = upsertLocalVisitorLogRecord([], initialWritten);
  rows = upsertLocalVisitorLogRecord(rows, laterGeneric);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].displayName, 'Youssef');

  const merged = mergeVisitorLogs(rows, [
    {
      ...rows[0],
      displayName: 'Offline Explorer',
      lastSeenAtMs: 5000,
      visitCount: 3,
    },
  ]);
  assert.equal(merged[0].displayName, 'Youssef');
  assert.equal(merged[0].visitCount, 3);
});

test('isIosUserAgent identifies iPhone, iPad, iPod, and touch-enabled iPadOS cleanly', () => {
  assert.equal(
    isIosUserAgent(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
      'iPhone',
      5
    ),
    true
  );
  assert.equal(isIosUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5), true);
  assert.equal(isIosUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0), false);
  assert.equal(isIosUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8)', 'Linux armv8l', 5), false);
});


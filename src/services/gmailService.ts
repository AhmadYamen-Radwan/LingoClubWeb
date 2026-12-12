import { VisitorDigestTriggerMode, VisitorLogRecord } from '../types';
import { OWNER_DIGEST_EMAIL, buildVisitorDigestEmailRaw } from '../utils/visitorTracking';

export class GmailAuthRequiredError extends Error {
  public readonly status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = 'GmailAuthRequiredError';
    this.status = status;
  }
}

export async function sendVisitorDigestViaGmail(params: {
  accessToken: string;
  dateKey: string;
  visitors: readonly VisitorLogRecord[];
  triggerMode: VisitorDigestTriggerMode;
  triggeredByEmail?: string;
  siteUrl?: string;
}): Promise<{ id: string; threadId?: string; recipientEmail: string; subject: string }> {
  const token = String(params.accessToken || '').trim();
  if (!token) {
    throw new GmailAuthRequiredError('Gmail authorization is required before sending this report.', 401);
  }

  const built = buildVisitorDigestEmailRaw({
    dateKey: params.dateKey,
    visitors: params.visitors,
    triggerMode: params.triggerMode,
    triggeredByEmail: params.triggeredByEmail || OWNER_DIGEST_EMAIL,
    siteUrl: params.siteUrl,
  });

  const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: built.raw }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    if (response.status === 401 || response.status === 403) {
      throw new GmailAuthRequiredError(
        'Your Gmail authorization expired or lacks send permission. Reconnect Gmail and confirm again.',
        response.status
      );
    }
    throw new Error(
      `Gmail delivery failed (${response.status}): ${errText.slice(0, 180) || response.statusText}`
    );
  }

  const data = (await response.json().catch(() => ({}))) as { id?: string; threadId?: string };
  return {
    id: String(data.id || `gmail_${Date.now()}`),
    threadId: data.threadId,
    recipientEmail: OWNER_DIGEST_EMAIL,
    subject: built.subject,
  };
}

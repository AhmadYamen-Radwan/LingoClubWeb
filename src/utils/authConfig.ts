export interface FirebaseAppletConfigShape {
  projectId?: string;
  appId?: string;
  apiKey?: string;
  authDomain?: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  measurementId?: string;
  oAuthClientId?: string;
  recaptchaSiteKey?: string;
}

export function extractGoogleOAuthClientId(config: FirebaseAppletConfigShape | null | undefined): string {
  const raw = String(config?.oAuthClientId || '').trim();
  if (!raw || !raw.includes('.apps.googleusercontent.com')) return raw;
  return raw;
}

export function buildGoogleOAuthCustomParams(clientId?: string): Record<string, string> {
  const cleanClientId = String(clientId || '').trim();
  const params: Record<string, string> = {
    prompt: 'select_account',
  };
  if (cleanClientId) {
    params.client_id = cleanClientId;
  }
  return params;
}

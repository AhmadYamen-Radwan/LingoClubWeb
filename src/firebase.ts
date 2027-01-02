import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
} from 'firebase/auth';
import {
  disableNetwork,
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { buildGoogleOAuthCustomParams, extractGoogleOAuthClientId } from './utils/authConfig';
import { isIosDevice } from './utils/iosCompat';

export const hasConfiguredFirestoreDatabase = Boolean(
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId?.trim()
);

const app = initializeApp(firebaseConfig);

function createFirestoreDb() {
  const databaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;
  try {
    const tabManager = isIosDevice()
      ? persistentSingleTabManager({ forceOwnership: true })
      : persistentMultipleTabManager();
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
        localCache: persistentLocalCache({ tabManager }),
      },
      databaseId
    );
  } catch {
    return databaseId ? getFirestore(app, databaseId) : getFirestore(app);
  }
}

function createFirebaseAuth() {
  try {
    return initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
      ],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
}

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.send',
] as const;

export const db = createFirestoreDb();
export const auth = createFirebaseAuth();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters(
  buildGoogleOAuthCustomParams(extractGoogleOAuthClientId(firebaseConfig))
);

export function createGmailConsentProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    ...buildGoogleOAuthCustomParams(extractGoogleOAuthClientId(firebaseConfig)),
    prompt: 'consent select_account',
  });
  return provider;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

let inFlightConnectionCheck: Promise<boolean> | null = null;
let firestoreDatabaseUnavailable = false;

export function isFirestoreAvailable(): boolean {
  return !firestoreDatabaseUnavailable;
}

export async function testConnection(): Promise<boolean> {
  if (firestoreDatabaseUnavailable) return false;
  if (inFlightConnectionCheck) return inFlightConnectionCheck;

  inFlightConnectionCheck = (async () => {
    try {
      if (!hasConfiguredFirestoreDatabase && typeof fetch === 'function') {
        try {
          const statusRes = await fetch('/api/firestore-status', {
            method: 'GET',
            cache: 'no-store',
          });
          if (statusRes.ok) {
            const payload = (await statusRes.json().catch(() => null)) as {
              available?: boolean;
              reason?: string;
            } | null;
            if (payload && payload.available === false) {
              if (payload.reason === 'database_not_found' || payload.reason === 'missing_config') {
                firestoreDatabaseUnavailable = true;
                await disableNetwork(db).catch(() => {});
              }
              return false;
            }
          } else {
            await disableNetwork(db).catch(() => {});
            return false;
          }
        } catch {
          await disableNetwork(db).catch(() => {});
          return false;
        }
      }

      const uid = auth.currentUser?.uid;
      const probeRef = uid ? doc(db, 'users', uid) : doc(db, 'test', 'connection');
      await getDocFromServer(probeRef);
      return true;
    } catch (error) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: unknown }).code || '')
          : '';
      const msg = error instanceof Error ? error.message : String(error || '');
      if (
        code === 'permission-denied' ||
        /permission-denied|insufficient permissions/i.test(msg)
      ) {
        // Server explicitly evaluated security rules and responded -> network & Firestore are reachable
        return true;
      }
      if (/client is offline|unavailable|network/i.test(`${code} ${msg}`)) {
        return false;
      }
      return false;
    } finally {
      inFlightConnectionCheck = null;
    }
  })();

  return inFlightConnectionCheck;
}

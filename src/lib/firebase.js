import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
} from 'firebase/firestore';

const rawEnv =
  (typeof import.meta !== 'undefined' && import.meta.env) ||
  (typeof process !== 'undefined' && process.env) ||
  {};

const readEnvValue = (envVal, fallbackVal = '') => {
  const cleanedEnv = String(envVal || '').trim();
  if (cleanedEnv) return cleanedEnv;
  return String(fallbackVal || '').trim();
};

export const firebaseConfig = {
  apiKey: readEnvValue(rawEnv.VITE_FIREBASE_API_KEY),
  authDomain: readEnvValue(rawEnv.VITE_FIREBASE_AUTH_DOMAIN),
  projectId: readEnvValue(rawEnv.VITE_FIREBASE_PROJECT_ID),
  storageBucket: readEnvValue(rawEnv.VITE_FIREBASE_STORAGE_BUCKET),
  messagingSenderId: readEnvValue(rawEnv.VITE_FIREBASE_MESSAGING_SENDER_ID),
  appId: readEnvValue(rawEnv.VITE_FIREBASE_APP_ID),
  measurementId: readEnvValue(rawEnv.VITE_FIREBASE_MEASUREMENT_ID),
  firestoreDatabaseId: readEnvValue(rawEnv.VITE_FIREBASE_FIRESTORE_DATABASE_ID, '(default)'),
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId
);

let app = null;
let authInstance = null;
let dbInstance = null;

if (isFirebaseConfigured) {
  try {
    app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
    authInstance = getAuth(app);
    try {
      dbInstance = firebaseConfig.firestoreDatabaseId
        ? initializeFirestore(
            app,
            { ignoreUndefinedProperties: true, experimentalAutoDetectLongPolling: true },
            firebaseConfig.firestoreDatabaseId
          )
        : initializeFirestore(app, {
            ignoreUndefinedProperties: true,
            experimentalAutoDetectLongPolling: true,
          });
    } catch {
      dbInstance = firebaseConfig.firestoreDatabaseId
        ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
        : getFirestore(app);
    }
  } catch (err) {
    console.warn('Firebase initialization skipped, continuing in local mode:', err);
  }
}

export const auth = authInstance;
export const db = dbInstance;

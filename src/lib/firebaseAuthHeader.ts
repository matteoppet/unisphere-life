import { auth } from "./firebase.js";

/**
 * Returns an Authorization Bearer header with the current user's Firebase ID token
 * when signed in, or an empty object in local dev mode.
 */
export async function getFirebaseAuthHeaders(): Promise<Record<string, string>> {
  const currentUser = (auth as { currentUser?: { getIdToken?: () => Promise<string> } | null } | null)?.currentUser;
  if (!currentUser || typeof currentUser.getIdToken !== "function") {
    return {};
  }
  try {
    const token = await currentUser.getIdToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

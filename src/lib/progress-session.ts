interface ProgressSession {
  expires_at?: number;
}

interface ProgressAuth {
  getSession(): Promise<{ data: { session: ProgressSession | null }; error: unknown }>;
  refreshSession(): Promise<{ data: { session: ProgressSession | null }; error: unknown }>;
}

// Renew at the 45-minute mark of an hour-long token, including after the
// native player has kept the WebView suspended beyond its expiry.
const RENEW_BEFORE_SECONDS = 15 * 60;

export function createProgressSessionGuard(auth: ProgressAuth, now = Date.now) {
  let renewing: Promise<void> | null = null;
  return async (force = false): Promise<void> => {
    if (renewing) return renewing;
    const { data, error } = await auth.getSession();
    if (error) throw error;
    if (!data.session) throw new Error("No session available to save progress");
    if (!force && (data.session.expires_at ?? 0) > now() / 1000 + RENEW_BEFORE_SECONDS) return;
    if (!renewing) {
      renewing = (async () => {
        const result = await auth.refreshSession();
        if (result.error) throw result.error;
        if (!result.data.session) throw new Error("Sign-in renewal did not return a session");
      })().finally(() => { renewing = null; });
    }
    return renewing;
  };
}

function isUnauthorized(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  if (("status" in error && error.status === 401) || ("statusCode" in error && error.statusCode === 401)) return true;
  return "message" in error && typeof error.message === "string" && /unauthorized|jwt expired|token.*expired/i.test(error.message);
}

/** Keep the original stop point while refreshing, including one rejected-token retry. */
export async function saveWithProgressSession<T>(
  input: T,
  save: (input: T) => Promise<unknown>,
  ensureSession: (force?: boolean) => Promise<void>,
): Promise<void> {
  await ensureSession();
  try {
    await save(input);
  } catch (error) {
    if (!isUnauthorized(error)) throw error;
    await ensureSession(true);
    await save(input);
  }
}
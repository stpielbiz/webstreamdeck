// Server-only Stripe REST client (fetch-based, works on the Workers runtime).
const API = "https://api.stripe.com/v1";
const VERSION = "2024-06-20";

type Params = { [key: string]: string | number | boolean | null | undefined | Params };

function flatten(params: Params, prefix = "", out: [string, string][] = []) {
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue;
    const name = prefix ? `${prefix}[${key}]` : key;
    if (typeof value === "object") flatten(value, name, out);
    else out.push([name, String(value)]);
  }
  return out;
}

export function stripeConfigured(): boolean {
  return !!process.env["STRIPE_SECRET_KEY"];
}

export class StripeError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function stripe<T>(method: "GET" | "POST" | "DELETE", path: string, params?: Params): Promise<T> {
  const key = process.env["STRIPE_SECRET_KEY"];
  if (!key) throw new StripeError("Card payments are not connected yet", 503);
  const body = params && method !== "GET" ? new URLSearchParams(flatten(params)).toString() : undefined;
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      "Stripe-Version": VERSION,
      ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    ...(body ? { body } : {}),
  });
  const json = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
  if (!response.ok || !json) {
    console.error("Stripe request failed", method, path, response.status, json?.error?.message);
    throw new StripeError(json?.error?.message ?? "Stripe request failed", response.status);
  }
  return json as T;
}

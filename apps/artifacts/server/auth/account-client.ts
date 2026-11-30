/** An account as the account service describes it to this service. */
export interface AccountProfile { id: string; name: string; email: string; avatarUrl?: string; createdAt: number | null; plan: "free" | "paid" }

export class AccountServiceError extends Error {}

/** The account service's internal artifacts routes, called with `Authorization: Bearer $DUSK_ARTIFACTS_INTERNAL_SECRET`. */
export interface AccountClient {
  /** a one-time handoff code for the account it was minted for; null when the code is unknown, used or expired */
  redeem(code: string): Promise<AccountProfile | null>;
  /** null when the account no longer exists */
  account(id: string): Promise<AccountProfile | null>;
}

export function parseProfile(value: unknown): AccountProfile | null {
  const account = (value as { account?: Record<string, unknown> } | null)?.account;
  if (!account || typeof account.id !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(account.id) || typeof account.email !== "string" || !account.email.includes("@")) return null;
  const created = typeof account.createdAt === "number" ? account.createdAt : typeof account.createdAt === "string" ? Date.parse(account.createdAt) : NaN;
  return {
    id: account.id, email: account.email.trim().toLowerCase().slice(0, 320),
    name: typeof account.name === "string" && account.name.trim() ? account.name.trim().slice(0, 120) : account.email.split("@")[0]!.slice(0, 120),
    ...(typeof account.avatarUrl === "string" && account.avatarUrl.startsWith("https://") ? { avatarUrl: account.avatarUrl.slice(0, 2048) } : {}),
    createdAt: Number.isFinite(created) ? created : null,
    plan: account.plan === "paid" || account.paid === true ? "paid" : "free",
  };
}

export function createAccountClient(options: { accountUrl: string; secret: string; fetch?: typeof fetch; timeoutMs?: number }): AccountClient {
  const http = options.fetch ?? fetch;
  async function call(path: string, init: { method: string; body?: unknown }) {
    let res: Response;
    try {
      res = await http(`${options.accountUrl}${path}`, { method: init.method, headers: { authorization: `Bearer ${options.secret}`, ...(init.body ? { "content-type": "application/json" } : {}) },
        body: init.body ? JSON.stringify(init.body) : undefined, signal: AbortSignal.timeout(options.timeoutMs ?? 8_000), redirect: "error" });
    } catch (error) { throw new AccountServiceError(`account service unreachable (${(error as Error).name})`); }
    if (res.status === 404 || res.status === 400 || res.status === 410) return null;
    if (!res.ok) throw new AccountServiceError(`account service answered ${res.status}`);
    const profile = parseProfile(await res.json().catch(() => null));
    if (!profile) throw new AccountServiceError("account service answered an unreadable account");
    return profile;
  }
  return {
    redeem: code => call("/v1/internal/artifacts/redeem", { method: "POST", body: { code } }),
    account: id => call(`/v1/internal/artifacts/accounts/${encodeURIComponent(id)}`, { method: "GET" }),
  };
}

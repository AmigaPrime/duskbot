import { createHmac, timingSafeEqual } from "node:crypto";
import { ARTIFACT_ID, type Role } from "../../../../shared/artifacts.ts";

export const LIVE_TOKEN_PREFIX = "dusk_lt_";
export const LIVE_TOKEN_TTL_MS = 5 * 60_000;

/** What a live connection may do: held by the trusted parent page only, never by a frame. */
export interface LiveGrant { artifactId: string; accountId: string | null; role: Exclude<Role, "none">; exp: number }

const ROLES = new Set(["viewer", "commenter", "editor", "owner"]);

export function createLiveTokens(secret: string, now: () => number = Date.now) {
  const mac = (body: string) => createHmac("sha256", secret).update(`live:${body}`).digest("base64url");
  return {
    mint(grant: Omit<LiveGrant, "exp">): { token: string; expiresAt: number } {
      const exp = now() + LIVE_TOKEN_TTL_MS;
      const body = Buffer.from(JSON.stringify({ a: grant.artifactId, u: grant.accountId, r: grant.role, exp })).toString("base64url");
      return { token: `${LIVE_TOKEN_PREFIX}${body}.${mac(body)}`, expiresAt: exp };
    },
    /** the grant a token carries, or null when it is forged, expired or for another artifact */
    verify(token: unknown, artifactId?: string): LiveGrant | null {
      if (typeof token !== "string" || token.length > 1024 || !token.startsWith(LIVE_TOKEN_PREFIX)) return null;
      const [body, sig] = token.slice(LIVE_TOKEN_PREFIX.length).split(".");
      if (!body || !sig) return null;
      const expected = mac(body);
      if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
      let data: { a?: unknown; u?: unknown; r?: unknown; exp?: unknown };
      try { data = JSON.parse(Buffer.from(body, "base64url").toString("utf8")); } catch { return null; }
      if (typeof data.a !== "string" || !ARTIFACT_ID.test(data.a) || (data.u !== null && typeof data.u !== "string") || typeof data.r !== "string" || !ROLES.has(data.r)
        || typeof data.exp !== "number" || data.exp <= now()) return null;
      if (artifactId !== undefined && data.a !== artifactId) return null;
      return { artifactId: data.a, accountId: data.u as string | null, role: data.r as LiveGrant["role"], exp: data.exp };
    },
  };
}
export type LiveTokens = ReturnType<typeof createLiveTokens>;

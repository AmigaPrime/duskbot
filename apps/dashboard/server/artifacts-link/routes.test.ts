import { createPublicKey, verify } from "node:crypto";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { artifactsHomeHeaders } from "../../../../server/artifacts/access.ts";
import { ARTIFACT_TOKEN } from "../../../../shared/artifacts.ts";
import { generateEntitlementSigner, parseEntitlementSigner } from "../../../../shared/entitlement.ts";
import type { StoredCloud } from "../clouds/types.ts";
import { verifyBotToken } from "../../../artifacts/server/auth/tokens.ts";
import { createArtifactsLinkRoutes } from "./routes.ts";
import { artifactsLinkFromEnv, createArtifactsLink } from "./service.ts";

const SECRET = "i".repeat(40), HOME_SECRET = "h".repeat(43), ART = "https://artifacts.test", ID = `a${"b".repeat(21)}`;
const signerEnv = generateEntitlementSigner("art-test").env;
const signer = parseEntitlementSigner(signerEnv);
const cloud = (over: Partial<StoredCloud> = {}) => ({ id: "cl_1", accountId: "acct-home", status: "ready", ended: false, suspended: null, destroyAt: null, bootstrapSecret: `plain.${HOME_SECRET}`, ...over }) as unknown as StoredCloud;

let server: Server | null = null;
afterEach(async () => { await new Promise<void>((resolve) => server ? server.close(() => resolve()) : resolve()); server = null; });

async function setup(options: { off?: boolean; clouds?: Record<string, StoredCloud>; fetch?: typeof fetch; now?: () => number } = {}) {
  let clock = Date.now();
  const now = options.now ?? (() => clock);
  const link = options.off ? null : createArtifactsLink({ url: ART, internalSecret: SECRET, signer, clouds: { get: (id) => (options.clouds ?? { cl_1: cloud() })[id] ?? null },
    unseal: (v) => v.slice(6), account: (id) => id === "acct-1" ? { id, email: "sid@example.test", name: "Sid", avatarUrl: null, createdAt: 1_700_000_000_000 } : null, plan: () => "paid", now,
    ...(options.fetch ? { fetch: options.fetch } : {}), wait: async () => {}, log: () => {} });
  const routes = createArtifactsLinkRoutes(link, { pageBase: "/dashboard", pagesUrl: "https://dusk.test/dashboard",
    fromBearer: (req: IncomingMessage) => req.headers.authorization === `Bearer omc_${"o".repeat(43)}` ? { id: "acct-1" } as never : null,
    fromCookie: (req: IncomingMessage) => req.headers.cookie === "signed=in" ? { id: "acct-1" } as never : null });
  server = createServer(async (req, res) => { if (!(await routes.handle(req, res, new URL(req.url!, "http://x")))) { res.writeHead(418); res.end(); } });
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
  const go = (path: string, init: RequestInit = {}) => fetch(`${base}${path}`, { redirect: "manual", ...init });
  return { go, link: link!, tick: (ms: number) => { clock += ms; } };
}

const payloadOf = (token: string) => JSON.parse(Buffer.from(token.slice(8, token.indexOf(".")), "base64url").toString("utf8"));
const verifies = (token: string) => verify(null, Buffer.from(token.slice(8, token.indexOf("."))), createPublicKey(signer.privateKey), Buffer.from(token.slice(token.indexOf(".") + 1), "base64url"));

describe("artifacts link: bot tokens", () => {
  it("is off (404) without the three env names", async () => {
    expect(artifactsLinkFromEnv({ DUSK_ARTIFACTS_URL: ART, DUSK_ARTIFACTS_INTERNAL_SECRET: SECRET }, {} as never)).toBeNull();
    const f = await setup({ off: true });
    expect((await f.go("/api/cloud/desktop/services/artifacts", { method: "POST" })).status).toBe(404);
    expect((await f.go("/api/elsewhere")).status).toBe(418);
  });

  it("refuses a loose secret and a non-https address", () => {
    expect(() => artifactsLinkFromEnv({ DUSK_ARTIFACTS_URL: ART, DUSK_ARTIFACTS_INTERNAL_SECRET: "short", DUSK_ARTIFACTS_SIGNING_KEY: signerEnv }, {} as never)).toThrow();
    expect(artifactsLinkFromEnv({ DUSK_ARTIFACTS_URL: "http://artifacts.example", DUSK_ARTIFACTS_INTERNAL_SECRET: SECRET, DUSK_ARTIFACTS_SIGNING_KEY: signerEnv }, {} as never)).toBeNull();
  });

  it("gives a signed-in app a one-hour token for its own account, signed with the artifacts key", async () => {
    const f = await setup();
    const res = await f.go("/api/cloud/desktop/services/artifacts", { method: "POST", headers: { authorization: `Bearer omc_${"o".repeat(43)}` } });
    expect(res.status).toBe(200);
    const body = await res.json() as { cloudContractVersion: number; url: string; token: string; expiresAt: number };
    expect(body).toMatchObject({ cloudContractVersion: 1, url: ART });
    expect(body.token).toMatch(ARTIFACT_TOKEN);
    expect(verifies(body.token)).toBe(true);
    expect(verifyBotToken(body.token, [{ kid: "art-test", key: createPublicKey(signer.privateKey) }])).toMatchObject({ ok: true, payload: { sub: "acct-1" } });
    expect(verifyBotToken(body.token, [{ kid: "other", key: createPublicKey(signer.privateKey) }])).toEqual({ ok: false, reason: "unknown_kid" });
    const payload = payloadOf(body.token);
    expect(payload).toMatchObject({ v: 1, kid: "art-test", sub: "acct-1", aud: "artifacts", scope: ["bot:write"], src: "desktop" });
    expect(payload.exp - payload.iat).toBe(3600);
    expect(body.expiresAt).toBe(payload.exp * 1000);
    expect((await f.go("/api/cloud/desktop/services/artifacts", { method: "POST", headers: { authorization: "Bearer omc_nope" } })).status).toBe(401);
  });

  it("gives a Cloud home a token for its account only with a fresh signed request, never twice for one nonce", async () => {
    const f = await setup();
    const headers = artifactsHomeHeaders({ machineId: "cl_1", secret: HOME_SECRET }, "{}");
    const first = await f.go("/api/cloud/artifacts/token", { method: "POST", headers, body: "{}" });
    expect(first.status).toBe(200);
    expect(payloadOf((await first.json() as { token: string }).token)).toMatchObject({ sub: "acct-home", src: "cloud:cl_1" });
    expect((await f.go("/api/cloud/artifacts/token", { method: "POST", headers, body: "{}" })).status).toBe(401);
    const forged = artifactsHomeHeaders({ machineId: "cl_1", secret: "x".repeat(43) }, "{}");
    expect((await f.go("/api/cloud/artifacts/token", { method: "POST", headers: forged, body: "{}" })).status).toBe(401);
    const otherBody = artifactsHomeHeaders({ machineId: "cl_1", secret: HOME_SECRET }, "{}");
    expect((await f.go("/api/cloud/artifacts/token", { method: "POST", headers: otherBody, body: "{\"x\":1}" })).status).toBe(401);
  });

  it("refuses a suspended Cloud", async () => {
    const f = await setup({ clouds: { cl_1: cloud({ status: "suspended" as never }) } });
    const res = await f.go("/api/cloud/artifacts/token", { method: "POST", headers: artifactsHomeHeaders({ machineId: "cl_1", secret: HOME_SECRET }, "{}"), body: "{}" });
    expect(res.status).toBe(401);
  });
});

describe("artifacts link: web sign-in handoff", () => {
  const state = "s".repeat(24);

  it("sends a signed-out browser to sign in, coming back to the artifact", async () => {
    const f = await setup();
    const res = await f.go(`/v1/artifacts/handoff?state=${state}&next=/a/${ID}`);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(`https://dusk.test/dashboard/sign-in?next=${encodeURIComponent(`/artifacts?artifact=${ID}`)}`);
  });

  it("refuses a next that isn't an artifacts path, and a missing state", async () => {
    const f = await setup();
    expect((await f.go(`/v1/artifacts/handoff?state=${state}&next=//evil.test`)).status).toBe(400);
    expect((await f.go(`/v1/artifacts/handoff?state=${state}&next=https://evil.test`)).status).toBe(400);
    expect((await f.go(`/v1/artifacts/handoff?next=/`)).status).toBe(400);
  });

  it("gives a signed-in browser a single-use code bound to its state, redeemed only with the internal secret", async () => {
    const f = await setup();
    const res = await f.go(`/v1/artifacts/handoff?state=${state}&next=/`, { headers: { cookie: "signed=in" } });
    expect(res.status).toBe(302);
    const to = new URL(res.headers.get("location")!);
    expect(to.origin + to.pathname).toBe(`${ART}/auth/callback`);
    expect(to.searchParams.get("state")).toBe(state);
    const code = to.searchParams.get("code")!;
    const redeem = (secret: string, body: unknown) => f.go("/v1/internal/artifacts/redeem", { method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" }, body: JSON.stringify(body) });
    expect((await redeem("wrong", { code, state })).status).toBe(401);
    expect((await redeem(SECRET, { code, state: "t".repeat(24) })).status).toBe(410);
  });

  it("redeems a code once, and not after a minute", async () => {
    const f = await setup();
    const fresh = () => f.link.mintCode("acct-1", state)!;
    const redeem = (code: string) => f.go("/v1/internal/artifacts/redeem", { method: "POST", headers: { authorization: `Bearer ${SECRET}` }, body: JSON.stringify({ code, state }) });
    const code = fresh();
    const ok = await redeem(code);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ account: { id: "acct-1", email: "sid@example.test", name: "Sid", createdAt: 1_700_000_000_000, plan: "paid" } });
    expect((await redeem(code)).status).toBe(410);
    const late = fresh();
    f.tick(61_000);
    expect((await redeem(late)).status).toBe(410);
  });

  it("lands an app's handoff on the artifacts sign-in for the artifact", async () => {
    const f = await setup();
    const res = await f.go(`/dashboard/artifacts?artifact=${ID}`);
    expect(res.headers.get("location")).toBe(`${ART}/auth/sign-in?next=${encodeURIComponent(`/a/${ID}`)}`);
    expect((await f.go("/dashboard/artifacts?artifact=../x")).headers.get("location")).toBe(`${ART}/auth/sign-in?next=%2F`);
  });

  it("answers an account re-check with the secret only", async () => {
    const f = await setup();
    expect((await f.go("/v1/internal/artifacts/accounts/acct-1", { headers: { authorization: `Bearer ${SECRET}` } })).status).toBe(200);
    expect((await f.go("/v1/internal/artifacts/accounts/acct-2", { headers: { authorization: `Bearer ${SECRET}` } })).status).toBe(404);
    expect((await f.go("/v1/internal/artifacts/accounts/acct-1")).status).toBe(401);
  });
});

describe("artifacts link: account deletion", () => {
  it("tells the artifacts service with the secret, retrying a failure", async () => {
    const calls: Array<{ url: string; auth: string | null }> = [];
    let answers = [503, 200];
    const f = await setup({ fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, auth: new Headers(init.headers).get("authorization") });
      return new Response("{}", { status: answers.shift() ?? 200 });
    }) as never });
    expect(await f.link.accountDeleted("acct-1")).toBe(true);
    expect(calls).toEqual([{ url: `${ART}/v1/internal/accounts/acct-1/deleted`, auth: `Bearer ${SECRET}` }, { url: `${ART}/v1/internal/accounts/acct-1/deleted`, auth: `Bearer ${SECRET}` }]);
    answers = [400];
    expect(await f.link.accountDeleted("acct-1")).toBe(false);
  });
});

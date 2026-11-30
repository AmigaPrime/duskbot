import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { createErrorReporter, reportProcessErrors } from "../../../electron/error-report.mjs";
import { createFsObjectStore, createS3ObjectStore } from "../../dashboard/server/pages/object-store.ts";
import { mailerFromEnv } from "../../dashboard/server/auth/mail.ts";
import { gracefulStop, listenWhenFree } from "../../dashboard/server/serve.ts";
import { createArtifactsApp, type ArtifactsApp } from "./app.ts";
import type { ArtifactService } from "./artifacts/service.ts";
import { createAccountClient } from "./auth/account-client.ts";
import { configFromEnv } from "./config.ts";
import { createMemoryRepo } from "./db/memory.ts";
import { openMongoRepo } from "./db/mongo.ts";
import { createMemoryDocStore } from "./doc-store.ts";
import type { CreateLive, CreateUsercontentHandler, LiveModule } from "./mounts.ts";

const config = configFromEnv(process.env, { staticDir: decodeURIComponent(new URL("../web/dist", import.meta.url).pathname) });
const version = (JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")) as { version: string }).version;
const environment = process.env.DUSK_ENVIRONMENT ?? (config.dev ? "development" : "production");
const reporter = createErrorReporter({ dsn: process.env.DUSK_ERROR_DSN, component: "server", release: version, environment });
reportProcessErrors(reporter);
const log = (line: string) => console.warn(line);

if (!config.mongo && !config.dev) throw new Error("MONGODB_URI is required off loopback (docs/mongodb.md).");
const repo = config.mongo ? await openMongoRepo(config.mongo) : createMemoryRepo();
console.log(`artifacts: store ${config.mongo ? `mongodb (${config.mongo.db})` : "memory (development)"}`);
const objects = config.store.kind === "s3" ? createS3ObjectStore(config.store) : createFsObjectStore(config.store.dir);
console.log(`artifacts: objects ${config.store.kind}`);
const accounts = config.accountUrl && config.internalSecret ? createAccountClient({ accountUrl: config.accountUrl, secret: config.internalSecret }) : null;
if (!accounts) console.log("artifacts: no account service; sign-in is off");
// preview sends no mail: without a provider and a moderation inbox, reports and takedown notices are logged only
const mail = process.env.DUSK_MAIL_PROVIDER || config.reportEmails.length ? mailerFromEnv(process.env, { dev: config.dev }) : null;

let app: ArtifactsApp | null = null;
const here = (name: string) => new URL(name, import.meta.url);
let live: LiveModule | null = null;
if (existsSync(here("./live/index.ts"))) {
  const { createLive } = await import(here("./live/index.ts").href) as { createLive: CreateLive };
  live = await createLive({ config, repo, log, verifyLiveToken: (token, artifactId) => app!.verifyLiveToken(token, artifactId), service: (): ArtifactService => app!.service });
  console.log("artifacts: live documents mounted at /v1/live");
} else console.log("artifacts: live documents not present; docs are kept in memory");
let usercontent = null;
if (config.dev && existsSync(here("./usercontent.ts"))) {
  const { createUsercontentHandler } = await import(here("./usercontent.ts").href) as { createUsercontentHandler?: CreateUsercontentHandler };
  usercontent = createUsercontentHandler?.({ env: process.env, origin: config.usercontentOrigin, mode: config.usercontentMode }) ?? null;
}

app = createArtifactsApp({ config, repo, objects, docs: live?.docStore ?? createMemoryDocStore(), accounts, mail, live: live ?? undefined, usercontent, version, log,
  onError: error => reporter.capture(error) });
const server = createServer((req, res) => app!.handle(req, res));
server.on("upgrade", (req, socket, head) => app!.upgrade(req, socket, head));
const sweep = setInterval(() => void app!.sweep().catch(error => log(`sweep failed: ${(error as Error).message}`)), 60 * 60_000);
sweep.unref();

let stopping = false;
async function stop(why: string) {
  if (stopping) return;
  stopping = true;
  console.log(`artifacts service stopping (${why})`);
  clearInterval(sweep);
  const how = await gracefulStop({ server, closeApp: () => void live?.close(), closeDatabase: () => repo.close(), hardMs: 4_500, log });
  process.exit(how === "clean" ? 0 : 1);
}
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => void stop(signal));
await listenWhenFree(server, { port: config.port, host: config.host, log });
console.log(`artifacts service listening on http://${config.host}:${config.port} for ${config.publicUrl}`);

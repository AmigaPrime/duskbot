import type { IncomingMessage, ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import type { ArtifactService } from "./artifacts/service.ts";
import type { LiveGrant } from "./auth/live-token.ts";
import type { ArtifactsConfig } from "./config.ts";
import type { ArtifactsRepo } from "./db/types.ts";
import type { DocStore } from "./doc-store.ts";

/**
 * What `server/live/index.ts` exports when live documents are present: `createLive(deps)`. main.ts mounts it at
 * `/v1/live` and hands its DocStore to the service; without it docs are kept in memory.
 */
export interface LiveDeps {
  config: ArtifactsConfig;
  repo: ArtifactsRepo;
  /** the grant a live token carries, or null; pass the document's artifact id to bind it */
  verifyLiveToken(token: unknown, artifactId?: string): LiveGrant | null;
  /** read lazily: the service is built after the live module, since it needs the live DocStore */
  service(): ArtifactService;
  log(line: string): void;
}
export interface LiveModule {
  docStore: DocStore;
  upgrade(req: IncomingMessage, socket: Duplex, head: Buffer): void;
  /** drops every open connection to `doc:<id>` and `room:<id>` so clients reconnect and are checked again */
  closeArtifact(id: string): void;
  close(): Promise<void>;
}
export type CreateLive = (deps: LiveDeps) => Promise<LiveModule> | LiveModule;

/** What `server/usercontent.ts` exports for local runs, where one port answers both hosts: `createUsercontentHandler`. */
export type CreateUsercontentHandler = (options: { env: NodeJS.ProcessEnv; origin: string; mode: "site" | "opaque" }) => (req: IncomingMessage, res: ServerResponse) => void;

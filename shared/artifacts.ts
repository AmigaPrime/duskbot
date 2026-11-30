// dusk Artifacts: the wire contract between the artifacts service, its web app, the harness and the chat card.
// An artifact is an `app` (one HTML file or one JSX component) or a `doc` (a rich document edited live by several people).

export const ARTIFACT_ID = /^a[a-z0-9]{21}$/;
export type ArtifactKind = "app" | "doc";
export type ArtifactFormat = "html" | "jsx" | "pm";
export type ShareLevel = "private" | "invited" | "link" | "public";
export type Role = "none" | "viewer" | "commenter" | "editor" | "owner";
export type ArtifactState = "active" | "trashed" | "under_review" | "taken_down";

/** Every limit the service enforces. */
export const ARTIFACT_LIMITS = {
  appSourceBytes: 2 * 1024 * 1024,
  docStateBytes: 10 * 1024 * 1024,
  titleChars: 120,
  versionsKept: 100,
  perAccountFree: 100,
  perAccountPaid: 2000,
  invitesPerDay: 50,
  membersPerArtifact: 200,
  roomPeers: 50,
  trashDays: 30,
} as const;

export interface ArtifactMeta {
  id: string;
  title: string;
  kind: ArtifactKind;
  format: ArtifactFormat;
  state: ArtifactState;
  head: number;
  share: { level: ShareLevel; linkRole: "view" | "comment"; pinnedVersion: number | null };
  /** The viewer's role on this artifact. */
  role: Role;
  /** null when the viewer may not see who made it (anonymous and public viewers). */
  owner: { name: string; avatarUrl?: string } | null;
  createdBy: { kind: "person" | "bot"; botName?: string };
  createdAt: number;
  updatedAt: number;
  viewCount: number;
  url: string;
}

export interface ArtifactVersionMeta {
  n: number;
  via: "bot" | "editor" | "restore" | "snapshot";
  author: { name: string; bot?: string };
  note?: string;
  name?: string;
  bytes: number;
  createdAt: number;
}

/** What a chat message carries when a bot made or changed an artifact. */
export interface ChatArtifactCard {
  id: string;
  title: string;
  kind: ArtifactKind;
  format: ArtifactFormat;
  version: number;
  url: string;
  change: "created" | "updated";
  lines?: string[];
  share: ShareLevel;
  updatedAt: number;
}

export const ARTIFACT_ROUTES = {
  me: "/v1/me",
  list: "/v1/artifacts",
  one: "/v1/artifacts/:id",
  versions: "/v1/artifacts/:id/versions",
  version: "/v1/artifacts/:id/versions/:n",
  restore: "/v1/artifacts/:id/versions/:n/restore",
  snapshot: "/v1/artifacts/:id/snapshots",
  share: "/v1/artifacts/:id/share",
  members: "/v1/artifacts/:id/members",
  member: "/v1/artifacts/:id/members/:memberId",
  liveToken: "/v1/artifacts/:id/live-token",
  live: "/v1/live",
  exportFile: "/v1/artifacts/:id/export",
  report: "/v1/artifacts/:id/report",
  view: "/v1/artifacts/:id/view",
  botCreate: "/v1/bot/artifacts",
  botOne: "/v1/bot/artifacts/:id",
  internalDeleted: "/v1/internal/accounts/:id/deleted",
  takedown: "/v1/admin/artifacts/:id/takedown",
} as const;

export const ARTIFACT_TOKEN = /^dusk_ar_[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{86}$/;

/**
 * The role a viewer has on an artifact. The owner keeps owner when the artifact is trashed or taken down (the UI shows
 * a notice); everyone else gets none then. Under review, only members keep their role. Otherwise a member gets their
 * role, and a link or public share gives viewer, or commenter when the link role is comment and the viewer is signed in.
 */
export function accessRole(
  a: { ownerId: string; state: ArtifactState; share: ArtifactMeta["share"] },
  viewer: { accountId: string | null; memberRole?: Exclude<Role, "none" | "owner"> },
): Role {
  if (viewer.accountId !== null && viewer.accountId === a.ownerId) return "owner";
  if (a.state === "taken_down" || a.state === "trashed") return "none";
  if (viewer.accountId !== null && viewer.memberRole) return viewer.memberRole;
  if (a.state === "under_review") return "none";
  if (a.share.level === "link" || a.share.level === "public") {
    return a.share.linkRole === "comment" && viewer.accountId !== null ? "commenter" : "viewer";
  }
  return "none";
}

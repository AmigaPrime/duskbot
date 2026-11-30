// The web app's view of the artifacts contract. Types and routes match shared/artifacts.ts as frozen in the plan;
// the step 0 commit that adds that file had not landed when this was written, so the shapes live here until then.

export const ARTIFACT_ID = /^a[a-z0-9]{21}$/;
export type ArtifactKind = "app" | "doc";
export type ArtifactFormat = "html" | "jsx" | "pm";
export type ShareLevel = "private" | "invited" | "link" | "public";
export type Role = "none" | "viewer" | "commenter" | "editor" | "owner";
export type MemberRole = Exclude<Role, "none" | "owner">;
export type ArtifactState = "active" | "trashed" | "under_review" | "taken_down";
export type LinkRole = "view" | "comment";

export const ARTIFACT_LIMITS = { appSourceBytes: 2 * 1024 * 1024, docStateBytes: 10 * 1024 * 1024, titleChars: 120, versionsKept: 100,
  perAccountFree: 100, perAccountPaid: 2000, invitesPerDay: 50, membersPerArtifact: 200, roomPeers: 50, trashDays: 30 } as const;

export interface ArtifactShare { level: ShareLevel; linkRole: LinkRole; pinnedVersion: number | null }

export interface ArtifactMeta { id: string; title: string; kind: ArtifactKind; format: ArtifactFormat; state: ArtifactState; head: number;
  share: ArtifactShare; role: Role;
  owner: { name: string; avatarUrl?: string } | null; createdBy: { kind: "person" | "bot"; botName?: string };
  createdAt: number; updatedAt: number; viewCount: number; url: string }

export interface ArtifactVersionMeta { n: number; via: "bot" | "editor" | "restore" | "snapshot"; author: { name: string; bot?: string };
  note?: string; name?: string; bytes: number; createdAt: number }

export const ARTIFACT_ROUTES = { me: "/v1/me", list: "/v1/artifacts", one: "/v1/artifacts/:id", versions: "/v1/artifacts/:id/versions",
  version: "/v1/artifacts/:id/versions/:n", restore: "/v1/artifacts/:id/versions/:n/restore", snapshot: "/v1/artifacts/:id/snapshots",
  share: "/v1/artifacts/:id/share", members: "/v1/artifacts/:id/members", member: "/v1/artifacts/:id/members/:memberId",
  liveToken: "/v1/artifacts/:id/live-token", live: "/v1/live", exportFile: "/v1/artifacts/:id/export", report: "/v1/artifacts/:id/report",
  view: "/v1/artifacts/:id/view", botCreate: "/v1/bot/artifacts", botOne: "/v1/bot/artifacts/:id",
  internalDeleted: "/v1/internal/accounts/:id/deleted", takedown: "/v1/admin/artifacts/:id/takedown" } as const;

export type ReportReason = "phishing" | "malware" | "scam" | "sexual" | "violence" | "hate" | "harassment" | "copyright" | "privacy" | "other";

/** What the list needs beyond ArtifactMeta: who touched it last and, for a doc, its first lines. */
export interface ArtifactListItem extends ArtifactMeta {
  lastEditedBy?: { name: string; bot?: string };
  lines?: string[];
}

export interface Member { id: string; email: string; name?: string; avatarUrl?: string; role: MemberRole; accepted: boolean }

export interface Account { id: string; name: string; email: string; avatarUrl?: string }

/** GET /v1/me. `csrf` is the value every cookie-authenticated mutation sends back as `x-dusk-art-csrf`. */
export interface MeResponse { account: Account | null; csrf?: string; shareGate?: { until: number } | null }

export type ListTab = "all" | "mine" | "shared" | "bots";

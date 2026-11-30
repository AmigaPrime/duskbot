import type { ChatArtifactCard, ShareLevel } from "../../../shared/artifacts";
import type { CloudWebHandoffResult } from "../../../electron/cloud-account.mjs";
import { openExternalLink } from "@/lib/app-links";
import { t } from "@/lib/i18n";
import { threadUpdatedLabel } from "../SidebarThreadRow";

export type { ChatArtifactCard, ShareLevel };

const SHARE_KEY = {
  private: "artifacts.share.private", invited: "artifacts.share.invited", link: "artifacts.share.link", public: "artifacts.share.public",
} as const satisfies Record<ShareLevel, string>;

export const shareLabel = (level: ShareLevel) => t(SHARE_KEY[level] ?? SHARE_KEY.private);

/** The meta line's parts; `spare` is the one a narrow card drops ("Version 3" already says it was updated). */
export function artifactMetaParts(card: Pick<ChatArtifactCard, "change" | "version" | "updatedAt">, now = Date.now()): Array<{ text: string; spare?: true }> {
  const head = card.change === "updated" ? [{ text: t("artifacts.version", { n: card.version }) }, { text: t("documents.updated"), spare: true as const }] : [{ text: t("artifacts.created") }];
  const age = threadUpdatedLabel(card.updatedAt, now);
  return [...head, ...(age ? [{ text: age }] : [])];
}

/** "Version 3 · Updated · 2 min ago", "Created · Just now". */
export function artifactMetaLine(card: Pick<ChatArtifactCard, "change" | "version" | "updatedAt">, now = Date.now()): string {
  return artifactMetaParts(card, now).map(part => part.text).join(" · ");
}

/** The card's link, only when it is a web page: https anywhere, http only on this computer for development. */
export function safeArtifactUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:") return parsed.href;
    if (parsed.protocol === "http:" && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1" || parsed.hostname.endsWith(".localhost"))) return parsed.href;
  } catch {}
  return null;
}

function desktopOpener(desktop: Window["duskDesktop"]): ((page: "artifacts", artifactId: string) => Promise<CloudWebHandoffResult>) | null {
  if (!desktop || desktop.remoteClient?.active) return null;
  return desktop.cloudAccount?.openPage ?? null;
}

/** The desktop app opens the artifact signed in through main; anywhere else, or when that does not open it, its link. */
export async function openArtifact(
  card: Pick<ChatArtifactCard, "id" | "url">,
  desktop: Window["duskDesktop"] = window.duskDesktop,
  openLink: (url: string) => Promise<void> = openExternalLink,
): Promise<void> {
  const open = desktopOpener(desktop);
  if (open) {
    const result = await open("artifacts", card.id).catch(() => null);
    if (result && "opened" in result && result.opened) return;
  }
  const url = safeArtifactUrl(card.url);
  if (url) await openLink(url).catch(() => {});
}

import { useId, useState, type ComponentType } from "react";
import {
  Bot, Camera, ChevronRight, Circle, FilePen, FileText, FileUp, Folder, Globe, Lightbulb, Link, ListChecks,
  MousePointerClick, Search, SquareTerminal, Trash2, Wrench, X,
} from "../../icons";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import type { AdvancedLayout } from "@/lib/advanced-layout";
import { formatDuration, type CallKind, type CallView } from "@/lib/tool-call-view";
import { placeLabelKey, type Place } from "@/lib/place";
import type { MessageAttachmentContext } from "../AttachmentPreview";
import { PlaceIcon } from "../PlaceIcon";
import { ToolCallBody, useFullOutput } from "./ToolCallBody";
import "./advanced.css";

type IconComponent = ComponentType<{ size?: number; className?: string; "aria-hidden"?: boolean | "true" }>;

const KIND_ICON: Record<CallKind, IconComponent> = {
  command: SquareTerminal, read: FileText, edit: FilePen, write: FileUp, delete: Trash2, search: Search, list: Folder, web: Globe,
  fetch: Link, browser: MousePointerClick, screen: Camera, plan: ListChecks, agent: Bot, think: Lightbulb, tool: Wrench,
};

export function KindIcon({ view, size = 14 }: { view: CallView; size?: number }) {
  const Glyph = KIND_ICON[view.kind];
  return <Glyph size={size} aria-hidden="true" className="adv-kind" />;
}

/** The status a row's words do not already say: running and failed are in the verb, a call with no result says so. */
function StatusWord({ view }: { view: CallView }) {
  if (view.state === "unknown") return <span className="adv-meta">{t("advanced.noResult")}</span>;
  if (view.state === "running") return <span className="sr-only">{t("toolDetail.running")}</span>;
  if (view.state === "failed") return <span className="adv-meta adv-failed-text">{t("advanced.failed")}</span>;
  return null;
}

export function CallLine({ view, layout, offset, place }: { view: CallView; layout: AdvancedLayout; offset?: string; place?: Place | null }) {
  const duration = formatDuration(view.ms);
  return (
    <>
      {layout === "timeline" && <span className="adv-offset" aria-hidden="true">{offset ?? ""}</span>}
      {layout === "timeline" && <span className="adv-node" data-state={view.state} aria-hidden="true" />}
      {layout === "ledger" && (view.state === "failed" ? <X size={14} aria-hidden="true" className="adv-kind adv-failed-mark" /> : <KindIcon view={view} />)}
      {place && <PlaceIcon place={place} size={13} className="shrink-0 opacity-70" role="img" aria-label={t(placeLabelKey(place))} data-testid="tool-place" />}
      <span className={cn("adv-verb", view.state === "running" && "adv-shimmer")} data-text={view.verb}>{view.verb}</span>
      {view.target && <span dir="auto" className={cn("adv-target", view.code && "adv-target-code")}>{view.target}</span>}
      {(view.added || view.removed) ? (
        <span className="adv-stats" aria-label={t("advanced.lineStats", { added: view.added ?? 0, removed: view.removed ?? 0 })}>
          {view.added ? <span className="adv-add">+{view.added}</span> : null}
          {view.removed ? <span className="adv-del">−{view.removed}</span> : null}
        </span>
      ) : null}
      <StatusWord view={view} />
      <span className="adv-fill" />
      {layout === "ledger" && view.state === "running" && <Circle size={8} aria-hidden="true" className="adv-live-dot" />}
      {duration && <span className="adv-duration">{duration}</span>}
      <ChevronRight size={13} aria-hidden="true" className="adv-chevron rtl:-scale-x-100" />
    </>
  );
}

/** One tool call: a single line (verb, what it worked on, line counts, duration) that opens to what went in and came out. */
export function ToolCallRow({ view, layout, source, clipped, place, offset, liveTail }: {
  view: CallView;
  layout: AdvancedLayout;
  source?: MessageAttachmentContext;
  clipped?: boolean;
  place?: Place | null;
  /** The timeline's "+0:04": when the call started, from the turn's start. */
  offset?: string;
  /** A running command's newest output lines: the row opens to them until the person folds it. */
  liveTail?: readonly string[];
}) {
  const [picked, setPicked] = useState<boolean | null>(null);
  const open = picked ?? Boolean(liveTail?.length);
  const full = useFullOutput(open && clipped ? source : undefined, view.output);
  const id = useId();
  return (
    <div className="adv-call" data-layout={layout} data-state={view.state} data-kind={view.kind} data-testid="tool-activity">
      <button
        type="button"
        className="adv-row"
        aria-expanded={open}
        aria-controls={id}
        aria-label={t("toolDetail.label", { name: [view.verb, view.target].filter(Boolean).join(" "), status: t(view.state === "running" ? "toolDetail.running" : view.state === "failed" ? "toolDetail.failed" : view.state === "unknown" ? "toolDetail.unverified" : "toolDetail.completed") })}
        onClick={() => setPicked(!open)}
      >
        <CallLine view={view} layout={layout} offset={offset} place={place} />
      </button>
      <div id={id} hidden={!open}>{open && <ToolCallBody view={view} full={full} liveTail={liveTail} />}</div>
    </div>
  );
}

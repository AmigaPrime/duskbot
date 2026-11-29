import { use, useEffect, useId, useMemo, useState } from "react";
import { ChevronRight } from "../../icons";
import type { Message } from "@/state/store";
import { useTurnLive } from "@/state/turn-status";
import { useThreadContext } from "@/state/thread-context";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import { advancedLayout, type AdvancedLayout } from "@/lib/advanced-layout";
import { formatElapsed } from "@/lib/working-time";
import { exploreParts, failedCount, formatDuration, formatTokens, groupCalls, stepCount, tallyCalls, type CallView, type StepGroup } from "@/lib/tool-call-view";
import { LiveToolsContext } from "@/hooks/use-live-tool-ids";
import { ChatBusyContext } from "../MessageActions";
import { ToolCallRow } from "./ToolCallRow";
import "./advanced.css";

/** Elapsed time that counts up once a second while `on`. */
function useElapsed(since: number, on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, [on]);
  return Math.max(0, now - since);
}

const offsetOf = (at: number, since: number) => {
  const seconds = Math.max(0, Math.round((at - since) / 1_000));
  return `+${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

/** A turn's tool calls behind one line: "Working for 42s" and what it is doing while it runs, "Worked for 2m 13s" and
 * what it came to once it ends. Open while it runs, folded once it ends unless the person opened it. */
export function AdvancedTurn({ messages, label, startedAt, unended = false, threadId, forceOpen = false, layout = advancedLayout() }: {
  messages: Message[];
  label: string;
  startedAt: number;
  unended?: boolean;
  threadId: string;
  forceOpen?: boolean;
  layout?: AdvancedLayout;
}) {
  const liveIds = use(LiveToolsContext);
  const busy = use(ChatBusyContext);
  const live = unended && busy;
  const [picked, setPicked] = useState<boolean | null>(forceOpen ? true : null);
  useEffect(() => { if (forceOpen) setPicked(true); }, [forceOpen]);
  const open = picked ?? live;
  const id = useId();
  const groups = useMemo(() => groupCalls(messages, liveIds), [messages, liveIds]);
  const tally = useMemo(() => tallyCalls(messages, liveIds), [messages, liveIds]);
  const elapsed = useElapsed(startedAt, live);
  const status = useTurnLive(live ? threadId : null);
  const context = useThreadContext(live ? threadId : null);
  const title = live ? t("advanced.workingFor", { elapsed: formatElapsed(elapsed) }) : label;
  const now = live ? status.label : undefined;
  const tail = status.status?.activity === "command" && "tail" in status.status ? status.status.tail : undefined;
  return (
    <section className="adv-turn" data-layout={layout} data-live={live ? "" : undefined} data-advanced-turn="">
      <button type="button" className="adv-turn-head" aria-expanded={open} aria-controls={id} onClick={() => setPicked(!open)}>
        <span className={cn("adv-turn-title", live && "adv-shimmer")} data-text={title}>{title}</span>
        {now && <span dir="auto" className="adv-turn-now">{now}</span>}
        <span className="adv-meta">{stepCount(tally.steps)}</span>
        {(tally.added || tally.removed) ? (
          <span className="adv-stats" aria-label={t("advanced.lineStats", { added: tally.added, removed: tally.removed })}>
            {tally.added ? <span className="adv-add">+{tally.added}</span> : null}
            {tally.removed ? <span className="adv-del">−{tally.removed}</span> : null}
          </span>
        ) : null}
        {tally.failed > 0 && <span className="adv-meta adv-failed-text">{failedCount(tally.failed)}</span>}
        {live && context && (
          <span className="adv-meta adv-context">{context.window
            ? t("advanced.contextOf", { tokens: formatTokens(context.tokens), window: formatTokens(context.window) })
            : t("advanced.context", { tokens: formatTokens(context.tokens) })}</span>
        )}
        <ChevronRight size={13} aria-hidden="true" className="adv-chevron rtl:-scale-x-100" />
      </button>
      {layout === "ledger" && <StepStrip messages={messages} liveIds={liveIds} />}
      <div id={id} hidden={!open} className="adv-steps">
        {open && (layout === "ledger" ? groups.flatMap((group) => group.kind === "explore" ? group.items.map((item) => ({ kind: "call" as const, ...item })) : [group]) : groups).map((group) => (
          <StepGroupRow key={group.kind === "explore" ? group.id : group.message.id} group={group} layout={layout} threadId={threadId} startedAt={startedAt}
            liveTail={group.kind === "call" && group.view.kind === "command" && group.view.state === "running" ? tail : undefined} />
        ))}
      </div>
    </section>
  );
}

function StepGroupRow({ group, layout, threadId, startedAt, liveTail }: { group: StepGroup; layout: AdvancedLayout; threadId: string; startedAt: number; liveTail?: readonly string[] }) {
  if (group.kind === "note") return <p dir="auto" data-mid={group.message.id} className="adv-note">{group.message.text}</p>;
  if (group.kind === "call") {
    return (
      <div data-mid={group.message.id} className="contents">
        <ToolCallRow view={group.view} layout={layout} source={{ threadId, messageId: group.message.id }} clipped={group.message.tool?.clipped}
          offset={offsetOf(group.message.at, startedAt)} liveTail={liveTail} />
      </div>
    );
  }
  return <ExploreGroup items={group.items} layout={layout} threadId={threadId} startedAt={startedAt} />;
}

/** A run of reads, searches and fetches as one line, "Explored 4 files, 2 searches", that opens to each call. */
function ExploreGroup({ items, layout, threadId, startedAt }: { items: Array<{ message: Message; view: CallView }>; layout: AdvancedLayout; threadId: string; startedAt: number }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const running = items.some((item) => item.view.state === "running");
  const verb = t(running ? "advanced.group.exploring" : "advanced.group.explored");
  const total = items.reduce((sum, item) => sum + (item.view.ms ?? 0), 0);
  const duration = items.some((item) => item.view.ms !== undefined) ? formatDuration(total) : undefined;
  return (
    <div className="adv-call adv-explore" data-layout={layout} data-state={running ? "running" : "done"}>
      <button type="button" className="adv-row" aria-expanded={open} aria-controls={id} onClick={() => setOpen((value) => !value)}>
        {layout === "timeline" && <span className="adv-offset" aria-hidden="true">{offsetOf(items[0]!.message.at, startedAt)}</span>}
        {layout === "timeline" && <span className="adv-node" data-state={running ? "running" : "done"} aria-hidden="true" />}
        <span className={cn("adv-verb", running && "adv-shimmer")} data-text={verb}>{verb}</span>
        <span className="adv-target">{exploreParts(items.map((item) => item.view))}</span>
        <span className="adv-fill" />
        {duration && <span className="adv-duration">{duration}</span>}
        <ChevronRight size={13} aria-hidden="true" className="adv-chevron rtl:-scale-x-100" />
      </button>
      <div id={id} hidden={!open} className="adv-nested">
        {open && items.map((item) => (
          <div key={item.message.id} data-mid={item.message.id} className="contents">
            <ToolCallRow view={item.view} layout={layout} source={{ threadId, messageId: item.message.id }} clipped={item.message.tool?.clipped}
              offset={offsetOf(item.message.at, startedAt)} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** The ledger's run at a glance: one tick a call, in order, a failed one marked. */
function StepStrip({ messages, liveIds }: { messages: Message[]; liveIds: ReadonlySet<string> }) {
  const views = useMemo(() => groupCalls(messages, liveIds).flatMap((group) => group.kind === "explore" ? group.items.map((item) => item.view) : group.kind === "call" ? [group.view] : []), [messages, liveIds]);
  return (
    <div className="adv-strip" aria-hidden="true">
      {views.map((view, index) => <span key={index} data-state={view.state} data-kind={view.kind} />)}
    </div>
  );
}

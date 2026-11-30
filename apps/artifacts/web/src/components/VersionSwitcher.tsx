import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";

import type { ArtifactVersionMeta } from "../lib/contract";
import { ago, agoShort } from "../lib/format";
import { Popover, cn } from "./ui";

const VIA: Record<ArtifactVersionMeta["via"], string> = { bot: "by bot", editor: "edited", restore: "restored", snapshot: "autosaved" };

export function authorLabel(v: ArtifactVersionMeta): string {
  return v.author.bot ? v.author.bot : v.author.name;
}

export interface VersionSwitcherProps {
  /** Newest first. */
  versions: ArtifactVersionMeta[];
  head: number;
  viewing: number;
  onView: (n: number) => void;
  onRestore?: (n: number) => void;
  /** Bumped by "Version history" elsewhere to open the list. */
  openSignal?: number;
  compact?: boolean;
}

export function VersionSwitcher({ versions, head, viewing, onView, onRestore, openSignal = 0, compact }: VersionSwitcherProps) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (openSignal) setOpen(true); }, [openSignal]);
  const ns = versions.map((v) => v.n);
  const at = ns.indexOf(viewing);
  const current = versions[at] ?? versions[0];
  const older = at >= 0 && at < ns.length - 1 ? ns[at + 1] : null;
  const newer = at > 0 ? ns[at - 1] : null;
  if (!current) return null;

  return (
    <div data-version-switcher className="relative inline-flex h-8 items-center rounded-full bg-ink/[0.05]">
      <button type="button" aria-label="Older version" disabled={older === null} onClick={() => older !== null && onView(older)}
        className="inline-flex size-8 items-center justify-center rounded-full text-ink-secondary transition-colors duration-(--dur-quick) hover:text-ink disabled:opacity-30">
        <ChevronLeft size={15} aria-hidden="true" />
      </button>
      <button
        ref={anchor}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Version ${current.n} of ${head}, by ${authorLabel(current)}, ${ago(current.createdAt)}. Show all versions`}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-8 items-center gap-1.5 px-1 text-[13px] tabular-nums text-ink-secondary transition-colors duration-(--dur-quick) hover:text-ink"
      >
        <span className={cn("font-medium", current.n === head ? "text-ink" : "text-accent-text")}>v{current.n}</span>
        {!compact && <><span aria-hidden="true">·</span><span className="max-w-[96px] truncate">{authorLabel(current)}</span><span aria-hidden="true">·</span><span>{agoShort(current.createdAt)}</span></>}
      </button>
      <button type="button" aria-label="Newer version" disabled={newer === null} onClick={() => newer !== null && onView(newer)}
        className="inline-flex size-8 items-center justify-center rounded-full text-ink-secondary transition-colors duration-(--dur-quick) hover:text-ink disabled:opacity-30">
        <ChevronRight size={15} aria-hidden="true" />
      </button>
      <Popover open={open} onClose={() => setOpen(false)} anchor={anchor} align="end" width={340}>
        <VersionList versions={versions} head={head} viewing={viewing} onView={(n) => { onView(n); }} onRestore={onRestore ? (n) => { setOpen(false); onRestore(n); } : undefined} />
      </Popover>
    </div>
  );
}

export function VersionList({ versions, head, viewing, onView, onRestore }: Omit<VersionSwitcherProps, "openSignal" | "compact">) {
  return (
    <div role="dialog" aria-label="Versions" className="flex max-h-[min(440px,70dvh)] flex-col">
      <div className="flex items-baseline justify-between px-4 pb-1 pt-3">
        <h2 className="text-[13px] font-medium">Versions</h2>
        <span className="text-[12px] tabular-nums text-ink-tertiary">{versions.length === 1 ? "1 version" : `${versions.length} versions`}</span>
      </div>
      <ol className="overflow-y-auto px-1 pb-1">
        {versions.map((v, i) => {
          const selected = v.n === viewing;
          return (
            <li key={v.n} className="group relative">
              <span aria-hidden="true" className={cn("absolute start-[22px] w-px bg-edge", i === 0 ? "top-1/2" : "top-0", i === versions.length - 1 ? "bottom-1/2" : "bottom-0")} />
              <div className={cn("relative flex items-start gap-3 rounded-[10px] py-2 pe-2 ps-3 transition-colors duration-(--dur-quick)", selected ? "bg-ink/[0.06]" : "hover:bg-ink/[0.04]")}>
                <span aria-hidden="true" className={cn("relative z-10 mt-[5px] size-[9px] shrink-0 rounded-full", selected ? "bg-ink" : "bg-app shadow-[inset_0_0_0_1.5px_var(--color-hairline)]")} style={{ marginInlineStart: 6 }} />
                <button
                  type="button"
                  aria-current={selected ? "true" : undefined}
                  data-version={v.n}
                  onClick={() => onView(v.n)}
                  className="min-w-0 flex-1 text-start outline-none after:absolute after:inset-0 after:rounded-[10px] focus-visible:after:outline-2 focus-visible:after:outline-focus"
                >
                  <span className="flex items-baseline gap-1.5 text-[13.5px] leading-5">
                    <span className="font-medium tabular-nums">v{v.n}</span>
                    {v.n === head && <span className="text-[12px] text-ink-tertiary">Latest</span>}
                    {v.name && <span className="truncate text-[12px] text-ink-secondary">{v.name}</span>}
                    <span className="ms-auto shrink-0 text-[12px] tabular-nums text-ink-tertiary">{ago(v.createdAt)}</span>
                  </span>
                  <span className="block truncate text-[12.5px] leading-[18px] text-ink-secondary">
                    {authorLabel(v)}{v.author.bot ? " (bot)" : ""} · {VIA[v.via]}
                  </span>
                  {v.note && <span className="mt-0.5 block truncate text-[12.5px] leading-[18px] text-ink-tertiary">{v.note}</span>}
                </button>
                {onRestore && v.n !== head && (
                  <button
                    type="button"
                    onClick={() => onRestore(v.n)}
                    aria-label={`Restore version ${v.n}`}
                    className="absolute end-2 top-1/2 z-10 inline-flex h-7 -translate-y-1/2 items-center gap-1 rounded-full bg-sheet px-2.5 text-[12px] font-medium text-ink opacity-0 shadow-[0_0_0_1px_var(--color-edge)] transition-opacity duration-(--dur-quick) focus-visible:opacity-100 group-hover:opacity-100 touch:opacity-100 dark:bg-raised-hover"
                    data-selected={selected || undefined}
                    style={selected ? { opacity: 1 } : undefined}
                  >
                    <RotateCcw size={12} aria-hidden="true" />Restore
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

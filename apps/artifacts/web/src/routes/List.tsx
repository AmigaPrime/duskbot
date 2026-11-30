import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { AppWindow, Atom, FileText, Moon, Plus, Search, Sun, X } from "lucide-react";

import { PeerStack } from "../components/Presence";
import { ShareBadge } from "../components/ShareBadge";
import { SheetThumb } from "../components/SheetThumb";
import { Button, Dialog, DuskMark, IconButton, Kbd, Menu, cn } from "../components/ui";
import { api } from "../lib/client";
import type { ArtifactListItem, ListTab } from "../lib/contract";
import { ago } from "../lib/format";
import { navigate } from "../lib/router";
import { BLANKS, STARTERS, type Starter } from "../lib/templates";
import { setThemeChoice, useTheme } from "../lib/theme";
import { toast } from "../lib/toast";
import { usePresence } from "../seams";

const TABS: Array<{ value: ListTab; label: string }> = [
  { value: "all", label: "All" },
  { value: "mine", label: "Mine" },
  { value: "shared", label: "Shared with me" },
  { value: "bots", label: "From bots" },
];

const EMPTY_TAB: Record<ListTab, string> = {
  all: "",
  mine: "Nothing you made yet. Artifacts your bots make for you show up here too.",
  shared: "Nothing shared with you yet. When someone invites you, it shows up here.",
  bots: "No bot has made an artifact yet. Ask one in chat for a page, a doc or a small app.",
};

export function editedLine(a: ArtifactListItem): string {
  const by = a.lastEditedBy ? ` by ${a.lastEditedBy.name}${a.lastEditedBy.bot ? " (bot)" : ""}` : "";
  return `${a.head === 1 ? "Created" : "Edited"} ${ago(a.updatedAt)}${by}`;
}

function ArtifactCard({ a, index }: { a: ArtifactListItem; index: number }) {
  const peers = usePresence(a.id).filter((p) => !p.self);
  return (
    <a
      href={a.url}
      data-card={index}
      data-artifact={a.id}
      onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); navigate(a.url); }}
      className="art-card group block rounded-[16px] outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
    >
      <SheetThumb kind={a.kind} format={a.format} lines={a.lines} head={a.head} className="group-hover:bg-raised dark:group-hover:bg-raised-hover" />
      <div className="mt-2.5 px-0.5">
        <div className="flex items-center gap-2">
          <h3 className="min-w-0 flex-1 truncate text-[14px] font-medium leading-5">{a.title}</h3>
          <PeerStack peers={peers} size={20} />
        </div>
        <div className="mt-0.5 flex items-center gap-2 text-[12.5px] leading-[18px] text-ink-tertiary">
          <span className="min-w-0 flex-1 truncate">{editedLine(a)}</span>
          <ShareBadge level={a.share.level} />
        </div>
      </div>
    </a>
  );
}

function SkeletonCard() {
  return (
    <div aria-hidden="true">
      <div className="aspect-[16/10] rounded-[14px] bg-thumb" />
      <div className="mt-3.5 h-3 w-2/3 rounded-full bg-ink/[0.06]" />
      <div className="mt-2 h-2.5 w-1/2 rounded-full bg-ink/[0.045]" />
    </div>
  );
}

function StarterCard({ s, onPick, busy }: { s: Starter; onPick: () => void; busy: boolean }) {
  return (
    <button type="button" onClick={onPick} disabled={busy} className="art-card group block w-full rounded-[16px] text-start outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus disabled:opacity-60">
      <SheetThumb kind={s.kind} format={s.format} lines={s.lines} head={1} className="group-hover:bg-raised dark:group-hover:bg-raised-hover" />
      <div className="mt-2.5 px-0.5">
        <h3 className="truncate text-[14px] font-medium leading-5">{s.title}</h3>
        <p className="mt-0.5 truncate text-[12.5px] leading-[18px] text-ink-tertiary">{s.blurb}</p>
      </div>
    </button>
  );
}

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

export function List() {
  const { theme } = useTheme();
  const [tab, setTab] = useState<ListTab>("all");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<ArtifactListItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [trashing, setTrashing] = useState<ArtifactListItem | null>(null);
  const search = useRef<HTMLInputElement>(null);
  const grid = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    setFailed(false);
    let live = true;
    api.list(tab, query.trim()).then((r) => { if (live) setItems(r.artifacts); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [tab, query]);
  useEffect(() => {
    const t = setTimeout(load, query ? 160 : 0);
    return () => clearTimeout(t);
  }, [load, query]);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); search.current?.focus(); search.current?.select(); }
      else if (e.key === "/" && !typing(e.target)) { e.preventDefault(); search.current?.focus(); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const create = async (input: { title: string; kind: Starter["kind"]; format: Starter["format"]; content: string }) => {
    setCreating(true);
    try {
      const { artifact } = await api.create(input);
      navigate(artifact.url);
    } catch {
      toast("Couldn't make it. Try again.");
      setCreating(false);
    }
  };

  const moveFocus = (e: KeyboardEvent<HTMLDivElement>) => {
    const cards = [...(grid.current?.querySelectorAll<HTMLElement>("[data-card]") ?? [])];
    const at = cards.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    const top = cards[0].offsetTop;
    const columns = Math.max(1, cards.filter((c) => c.offsetTop === top).length);
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns, ArrowUp: -columns }[e.key];
    if (step !== undefined) {
      e.preventDefault();
      cards[Math.min(cards.length - 1, Math.max(0, at + step))]?.focus();
    } else if ((e.key === "Delete" || e.key === "Backspace") && items?.[at]) {
      e.preventDefault();
      if (items[at].role === "owner") setTrashing(items[at]);
      else toast("Only the owner can move this to trash");
    }
  };

  const confirmTrash = async () => {
    const a = trashing;
    if (!a) return;
    setTrashing(null);
    setItems((list) => list?.filter((x) => x.id !== a.id) ?? null);
    try {
      await api.trash(a.id);
      toast(`Moved “${a.title}” to trash`);
    } catch {
      toast("Couldn't move it to trash");
      load();
    }
  };

  const newItems = [
    { key: "doc", label: "Document", icon: <FileText size={15} aria-hidden="true" />, onSelect: () => void create(BLANKS.doc) },
    { key: "html", label: "Website (HTML)", icon: <AppWindow size={15} aria-hidden="true" />, onSelect: () => void create(BLANKS.html) },
    { key: "jsx", label: "React app", icon: <Atom size={15} aria-hidden="true" />, onSelect: () => void create(BLANKS.jsx) },
  ];

  const nothingAtAll = items?.length === 0 && tab === "all" && !query.trim();

  return (
    <div className="min-h-[100dvh]">
      <header className="sticky top-0 z-30 bg-app/90 backdrop-blur-[2px]">
        <div className="mx-auto flex h-14 max-w-[1240px] items-center gap-3 px-4 sm:px-6">
          <a href="/" onClick={(e) => { e.preventDefault(); setTab("all"); setQuery(""); }} className="flex items-center gap-2 rounded-full pe-1 outline-none focus-visible:outline-2 focus-visible:outline-focus">
            <DuskMark size={22} />
            <span className="text-[15px] font-medium tracking-[-0.01em]">Artifacts</span>
          </a>
          <div className="ms-auto flex min-w-0 items-center gap-1.5 sm:gap-2">
            <label className="group flex h-9 w-[clamp(120px,32vw,300px)] items-center gap-2 rounded-full bg-ink/[0.05] ps-3 pe-1.5 transition-colors duration-(--dur-quick) focus-within:bg-ink/[0.07] focus-within:outline-2 focus-within:outline-focus">
              <Search size={15} aria-hidden="true" className="shrink-0 text-ink-tertiary" />
              <span className="sr-only">Search artifacts</span>
              <input
                ref={search}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Escape") { setQuery(""); e.currentTarget.blur(); } }}
                placeholder="Search"
                className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-ink-tertiary [&::-webkit-search-cancel-button]:hidden"
              />
              {query ? (
                <button type="button" aria-label="Clear search" onClick={() => { setQuery(""); search.current?.focus(); }} className="flex size-6 items-center justify-center rounded-full text-ink-tertiary hover:text-ink">
                  <X size={14} aria-hidden="true" />
                </button>
              ) : <span className="hidden sm:inline-flex"><Kbd>⌘K</Kbd></span>}
            </label>
            <IconButton label={theme === "dark" ? "Use light theme" : "Use dark theme"} onClick={() => setThemeChoice(theme === "dark" ? "light" : "dark")}>
              {theme === "dark" ? <Sun size={16} aria-hidden="true" /> : <Moon size={16} aria-hidden="true" />}
            </IconButton>
            <Menu
              label="New artifact"
              width={208}
              items={newItems}
              trigger={({ ref, toggle, ...aria }) => (
                <Button ref={ref} tone="primary" onClick={toggle} disabled={creating} {...aria} className="ps-3">
                  <Plus size={16} aria-hidden="true" />New
                </Button>
              )}
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1240px] px-4 pb-24 sm:px-6">
        <div role="tablist" aria-label="Which artifacts" className="-mx-1 flex gap-1 overflow-x-auto pb-1 pt-3 [scrollbar-width:none]">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              role="tab"
              aria-selected={tab === t.value}
              onClick={() => { setTab(t.value); setItems(null); }}
              className={cn("h-8 shrink-0 rounded-full px-3 text-[13.5px] transition-colors duration-(--dur-quick)", tab === t.value ? "bg-ink/[0.07] font-medium text-ink" : "text-ink-secondary hover:bg-ink/[0.04] hover:text-ink")}
            >
              {t.label}
            </button>
          ))}
        </div>

        {failed ? (
          <div role="alert" className="mt-16 flex flex-col items-center text-center">
            <p className="text-[15px] font-medium">Your artifacts didn't load</p>
            <p className="mt-1 text-[13.5px] text-ink-secondary">Check your connection, then try again.</p>
            <Button className="mt-4" onClick={load}>Try again</Button>
          </div>
        ) : nothingAtAll ? (
          <section className="mt-12" aria-labelledby="start-heading">
            <h2 id="start-heading" className="text-[20px] font-medium leading-7 tracking-[-0.01em]">Nothing here yet</h2>
            <p className="mt-1 max-w-[460px] text-[14px] leading-[21px] text-ink-secondary">Ask a bot in chat for a page, a doc or a small app and it lands here. Or start from one of these.</p>
            <div className="mt-6 grid grid-cols-1 gap-x-5 gap-y-7 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {STARTERS.map((s) => <StarterCard key={s.key} s={s} busy={creating} onPick={() => void create(s)} />)}
            </div>
          </section>
        ) : items?.length === 0 ? (
          <p className="mt-16 text-center text-[14px] text-ink-secondary">{query.trim() ? `No artifacts match “${query.trim()}”` : EMPTY_TAB[tab]}</p>
        ) : (
          <div ref={grid} onKeyDown={moveFocus} aria-busy={items === null} className="mt-4 grid grid-cols-1 gap-x-5 gap-y-7 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items === null ? Array.from({ length: 8 }, (_, i) => <SkeletonCard key={i} />) : items.map((a, i) => <ArtifactCard key={a.id} a={a} index={i} />)}
          </div>
        )}
      </main>

      <Dialog open={!!trashing} onClose={() => setTrashing(null)} label="Move to trash" width={380}>
        <div className="rounded-[22px] bg-panel p-1">
          <div className="rounded-[18px] bg-sheet px-5 py-5">
            <h2 className="text-[16px] font-medium leading-6">Move “{trashing?.title}” to trash?</h2>
            <p className="mt-1 text-[13.5px] leading-5 text-ink-secondary">Its link stops working now. It's deleted for good after 30 days.</p>
          </div>
          <div className="flex justify-end gap-2 px-2 py-2">
            <Button tone="ghost" onClick={() => setTrashing(null)}>Cancel</Button>
            <Button tone="danger" onClick={() => void confirmTrash()}>Move to trash</Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

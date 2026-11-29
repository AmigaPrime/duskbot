import { hasSideConversations } from "@/lib/bot-conversations";
import { leadComposerDraft } from "@/lib/drafts";
import { t } from "@/lib/i18n";
import { phoneApp } from "@/lib/store-app";
import { localizedTaskTitle } from "@/lib/task-title";
import type { Bot } from "@/state/store";
import { focusComposerWhenShown } from "./AskCard";
import { NOTE_ACTION } from "./TranscriptNote";

const UNTITLED = new Set(["New thread", "New task"]);

/** The topic of the conversation the person was last in before this one, for the card's example ask. */
export function lastTopic(bot: Pick<Bot, "threadId" | "tasks">): string | null {
  const previous = (bot.tasks ?? [])
    .filter((task) => task.threadId !== bot.threadId && !task.routineRunId && task.openedBy === undefined && task.title && !UNTITLED.has(task.title))
    .sort((a, b) => (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0))[0];
  return previous ? localizedTaskTitle(previous.title) : null;
}

/** A chat the person opened beside the bot's others (/new, New conversation), nothing said yet: what still carries over
 * and how to reach back. Drawn here, never stored, so the model never reads it. */
function FreshChatCard({ bot }: { bot: Bot }) {
  const topic = lastTopic(bot);
  const example = topic ? t("chat.fresh.example", { topic }) : t("chat.fresh.exampleAny");
  const tryIt = () => {
    leadComposerDraft(`bot:${bot.id}:${bot.threadId}`, example);
    focusComposerWhenShown();
  };
  return (
    <div className="flex min-h-[40dvh] flex-1 items-center justify-center px-6" data-empty-chat={bot.id} data-fresh-chat="">
      <div role="status" className="flex max-w-[360px] flex-col items-center text-center">
        <p className="text-[15px] font-medium leading-[22px] text-ink">{t("chat.fresh.title")}</p>
        <p className="mt-1 text-pretty text-[14px] leading-[21px] text-ink-secondary">{t("chat.fresh.body", { name: bot.name })}</p>
        <button type="button" data-fresh-chat-example="" onClick={tryIt} className={`${NOTE_ACTION} mt-3 max-w-full bg-ink/[0.05]`}>
          <span dir="auto" className="min-w-0 truncate">{example}</span>
        </button>
      </div>
    </div>
  );
}

/** A chat with no messages yet is empty, as Grok Bot's is: the header's pill and the message box say whose chat it is.
 * On a computer only a screen reader hears that nothing has been said; the phone's screen says it, or reads as broken.
 * A chat opened beside the bot's others says what carries over instead. */
export function EmptyChat({ bot }: { bot: Bot }) {
  if (hasSideConversations(bot) && bot.yourAccess !== "view") return <FreshChatCard bot={bot} />;
  if (phoneApp()) {
    return (
      <div className="flex min-h-[60dvh] flex-1 items-center justify-center px-8" data-empty-chat={bot.id}>
        <p role="status" className="text-pretty text-center text-[15px] leading-[22px] text-ink/[0.56]">{t("chat.empty.status")}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-1" data-empty-chat={bot.id}>
      <span role="status" className="sr-only">{t("chat.empty.status")}</span>
    </div>
  );
}

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Bot } from "@/state/store";
import { EmptyChat, lastTopic } from "./ChatEmptyState";

const html = () => renderToStaticMarkup(createElement(EmptyChat, { bot: { id: "juniper", name: "Juniper" } as Bot }));

describe("a chat with no messages", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("on a computer says so only to a screen reader", () => {
    expect(html()).toContain('class="sr-only">No messages yet<');
  });

  it("on the phone says so on screen, so a new bot's chat never reads as a blank page", () => {
    vi.stubGlobal("document", { documentElement: { dataset: { mobileApp: "android" } } });
    expect(html()).not.toContain("sr-only");
    expect(html()).toMatch(/<p role="status"[^>]*>No messages yet<\/p>/);
  });

  it("in a chat opened beside the bot's others says what carries over and offers to pick up the last one", () => {
    const bot = { id: "juniper", name: "Juniper", threadId: "new", tasks: [
      { threadId: "main", title: "Lisbon weekend trip plan", updatedAt: 2 },
      { threadId: "old", title: "Ramen spots nearby", updatedAt: 1 },
      { threadId: "new", title: "New thread", updatedAt: 3 },
    ] } as unknown as Bot;
    const markup = renderToStaticMarkup(createElement(EmptyChat, { bot }));
    expect(markup).toContain("data-fresh-chat");
    expect(markup).toContain("Juniper still remembers what it learned in your other chats");
    expect(markup).toContain("Pick up where we left off on Lisbon weekend trip plan");
    expect(lastTopic({ ...bot, tasks: [{ threadId: "new", title: "New thread" }] } as unknown as Bot)).toBeNull();
  });
});

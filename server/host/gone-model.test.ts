import { describe, expect, it } from "vitest";
import { createGoneModel } from "./gone-model.ts";

function fixture(options: { fallback?: { instanceId: string; model: string }[]; settling?: boolean } = {}) {
  const bot = { id: "b1", name: "Pepper", modelSelection: { instanceId: "gw", model: "gpt-x" }, approvalMode: "ask", ...(options.fallback ? { fallback: options.fallback } : {}) };
  const rows: any[] = [], moved: any[] = [], followed: string[][] = [];
  const claude = { instanceId: "claude", driverKind: "claudeAgent", displayName: "Claude", enabled: true, models: { default: "sonnet", options: [] }, adapter: { capabilities: {} } };
  const gone = createGoneModel({
    store: {
      bot: () => bot, taskByThread: () => ({ threadId: "t1" }), projectBotForTask: () => bot, tasks: () => [{ threadId: "t2", modelSelection: { instanceId: "gw", model: "gpt-x" } }],
      applyModelDefault: (_id: string, selection: unknown) => { moved.push(selection); bot.modelSelection = selection as never; return null; },
      followBotModel: (_id: string, threads: readonly string[]) => { followed.push([...threads]); return [...threads]; },
      appendMessage: (_thread: string, row: unknown) => { rows.push(row); return row; },
    } as never,
    registry: { get: (id: string) => id === "claude" ? claude : undefined, instances: () => [claude], access: () => undefined, knownSnapshot: () => ({ state: "available", authenticated: true }) } as never,
    selectable: (list) => [...list], context: {}, recovery: () => undefined, held: () => false, settling: () => options.settling === true,
    withEffort: (pick) => pick, modelName: (selection) => `Claude · ${selection.model}`,
  });
  return { gone, rows, moved, followed };
}

describe("a bot whose model is gone from here", () => {
  it("moves to its backup, takes its threads on that model along, and says so once with Pick a model", () => {
    const { gone, rows, moved, followed } = fixture();
    gone.move("b1", "t1");
    gone.move("b1", "t1");
    expect(moved).toEqual([{ instanceId: "claude", model: "sonnet" }]);
    expect(followed).toEqual([["t2"]]);
    expect(rows).toHaveLength(1);
    expect(rows[0].tool).toMatchObject({ name: "notice: gpt-x isn't available anymore, so Pepper now uses Claude · sonnet.", pickModel: true });
  });
  it("leaves the bot alone, so the card shows, with No backup or while something is settling", () => {
    for (const setup of [{ fallback: [] }, { settling: true }]) {
      const { gone, rows, moved } = fixture(setup);
      gone.move("b1", "t1");
      expect(moved).toEqual([]);
      expect(rows).toEqual([]);
    }
  });
});

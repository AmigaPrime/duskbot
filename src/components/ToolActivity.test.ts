import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { setLocale } from "@/lib/i18n";

const { ToolActivity } = await import("./ToolActivity");

describe("ToolActivity", () => {
  it("starts folded as one line with an accessible status, its body left out until opened", () => {
    const html = renderToStaticMarkup(createElement(ToolActivity, { tool: { name: "Bash", ok: true, input: JSON.stringify({ command: "echo hi", description: "Say hi" }), output: "<script>unsafe()</script>", ms: 1_240 } }));
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("Ran say hi · Completed · tool details");
    expect(html).toContain("1.2s");
    expect(html).not.toContain("unsafe()");
    expect(html).not.toContain("<script>");
  });
  it("says running and failed in the verb, and an unrecorded call has no result", () => {
    const render = (ok?: boolean, live = false) => renderToStaticMarkup(createElement(ToolActivity, { tool: { name: "Read", ok, input: JSON.stringify({ file_path: "/a/b/notes.md" }) }, live }));
    expect(render(undefined, true)).toContain("Reading");
    expect(render(undefined, true)).toContain("adv-shimmer");
    expect(render()).toContain("No result");
    expect(render(false)).toContain("Failed");
    expect(render(false)).toContain('data-state="failed"');
    expect(render(true)).toContain(">notes.md<");
  });
  it("offers Stop this tool only while a live cancel handler is wired", () => {
    const live = renderToStaticMarkup(createElement(ToolActivity, { tool: { name: "Bash", itemId: "call_1" }, live: true, onCancel: () => {} }));
    expect(live).toContain('data-testid="tool-cancel"');
    expect(live).toContain("Stop this tool");
    const idle = renderToStaticMarkup(createElement(ToolActivity, { tool: { name: "Bash", itemId: "call_1" }, live: true }));
    expect(idle).not.toContain('data-testid="tool-cancel"');
  });
  it("translates the row in the active locale", () => {
    try {
      setLocale("es");
      const html = renderToStaticMarkup(createElement(ToolActivity, { tool: { name: "Read" } }));
      expect(html).toContain("Sin resultado");
    } finally {
      setLocale("en");
    }
  });
});

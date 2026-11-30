import { describe, expect, it } from "vitest";
import type { ToolCallContext } from "./agents-call.ts";
import { ARTIFACT_TOOL_DEFINITIONS, ARTIFACT_TOOL_NAMES, callArtifactTool } from "./agents-artifact-tools.ts";
import { availableTools, catalogProfileFromEnv } from "./agents-catalog.ts";

function context(answer: { ok: boolean; body: Record<string, unknown> }) {
  const sent: Array<{ path: string; body: unknown }> = [];
  const ctx = { client: { apiResponse: async (path: string, init: { body: string }) => { sent.push({ path, body: JSON.parse(init.body) }); return answer; } } } as unknown as ToolCallContext;
  return { ctx, sent };
}

describe("artifact tools", () => {
  it("send each call to the internal route with its action", async () => {
    const { ctx, sent } = context({ ok: true, body: { text: "Made it." } });
    expect(await callArtifactTool("create_artifact", { title: "x", kind: "doc", format: "markdown", content: "# x" }, ctx)).toEqual({ text: "Made it." });
    await callArtifactTool("update_artifact", { id: "a".padEnd(22, "b") }, ctx);
    await callArtifactTool("list_artifacts", {}, ctx);
    expect(sent.map((s) => [s.path, (s.body as { action: string }).action])).toEqual([
      ["/api/internal/artifacts", "create"], ["/api/internal/artifacts", "update"], ["/api/internal/artifacts", "list"]]);
  });

  it("return the route's error to the bot as an error", async () => {
    const { ctx } = context({ ok: false, body: { error: "Sign in first." } });
    expect(await callArtifactTool("create_artifact", {}, ctx)).toEqual({ text: "Sign in first.", isError: true });
  });

  it("offer no way to change sharing", () => {
    const words = JSON.stringify(ARTIFACT_TOOL_DEFINITIONS.map((tool) => tool.inputSchema));
    expect(words).not.toMatch(/share|public|invite|member|link/i);
  });

  it("are for big standalone pieces only, and a change updates the same artifact", () => {
    const description = (name: string) => ARTIFACT_TOOL_DEFINITIONS.find((tool) => tool.name === name)!.description;
    expect(description("create_artifact")).toMatch(/^Only for a big standalone piece: .*never what fits in a reply\./);
    expect(description("update_artifact")).toContain("never remaking it");
  });

  it("are in the default catalog", () => {
    const names = availableTools(catalogProfileFromEnv({})).map((tool) => tool.name);
    for (const name of ARTIFACT_TOOL_NAMES) expect(names).toContain(name);
  });
});

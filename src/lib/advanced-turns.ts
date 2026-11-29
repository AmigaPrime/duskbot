import type { Message } from "@/state/store";
import { isToolStep } from "@/lib/activity-runs";
import { traceRootId } from "../../shared/usage-trace";

/** The newest ask has tool steps after it: advanced mode is drawing its running turn line. */
export function stepsSinceAsk(messages: readonly Message[]): boolean {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]!.role === "user") return false;
    if (isToolStep(messages[i]!)) return true;
  }
  return false;
}

/** Each finished turn's usage trace, from its digest row, for advanced mode's turn line. */
export function turnTraces(messages: readonly Message[]): Map<string, { id: string; at: number }> {
  const traces = new Map<string, { id: string; at: number }>();
  for (const message of messages) {
    const digest = message.digest;
    if (digest?.turnId) traces.set(digest.turnId, { id: traceRootId(digest.threadId, digest.turnId), at: digest.at });
  }
  return traces;
}

import type { Peer } from "../../seams";

const SAMPLE: Record<string, Peer[]> = import.meta.env.DEV && import.meta.env.VITE_ARTIFACTS_MOCK === "1"
  ? { alaunchplan00000000000: [{ id: "p1", name: "Maya Rossi", color: "#d9653b" }, { id: "p2", name: "Nova", color: "#3f6fd1", bot: true }] }
  : {};

/** Until live documents land nobody else is ever here, except in the local sample data. */
export function usePresenceStub(id: string): Peer[] {
  return SAMPLE[id] ?? [];
}

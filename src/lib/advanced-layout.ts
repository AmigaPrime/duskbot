/** How advanced mode lays out a turn's tool calls. Only a development build can pick another than the shipped one,
 * through localStorage "dusk.advancedLayout", to compare them. */
export type AdvancedLayout = "lines" | "ledger" | "timeline";

const LAYOUTS: readonly AdvancedLayout[] = ["lines", "ledger", "timeline"];
export const SHIPPED_LAYOUT: AdvancedLayout = "lines";

export function advancedLayout(): AdvancedLayout {
  if (!import.meta.env?.DEV) return SHIPPED_LAYOUT;
  try {
    const picked = globalThis.localStorage?.getItem("dusk.advancedLayout");
    return LAYOUTS.find((one) => one === picked) ?? SHIPPED_LAYOUT;
  } catch {
    return SHIPPED_LAYOUT;
  }
}

// The panel's own stream client and frame painter in a page, timed: scripts/browser-feel-bench.ts bundles this and drives it.
import { createPreviewFramePainter, createPreviewStreamClient, type PreviewStreamControl, type PreviewStreamInput } from "../../src/lib/browser-stream-client";

interface Feel {
  frames: number[];
  painted: number[];
  messages: Array<{ at: number; message: Record<string, unknown> }>;
  control: PreviewStreamControl | null;
  encoding: "jpeg" | "h264";
  send(input: PreviewStreamInput): boolean;
  /** ms from `inputs` sent to the first frame painted after them, or -1 when none within `waitMs` */
  act(inputs: PreviewStreamInput[], waitMs?: number): Promise<number>;
}

const canvas = document.createElement("canvas");
canvas.style.cssText = "display:block;width:1280px;height:800px;object-fit:contain";
document.body.style.margin = "0";
document.body.append(canvas);
const params = new URLSearchParams(location.search);
const wsBase = params.get("ws")!;
let onPaint: (() => void) | null = null;
const feel: Feel = {
  frames: [],
  painted: [],
  messages: [],
  control: null,
  encoding: "jpeg",
  send: (input) => client.send(input),
  act: (inputs, waitMs = 1_500) => new Promise((resolve) => {
    const at = performance.now();
    const timer = setTimeout(() => { onPaint = null; resolve(-1); }, waitMs);
    onPaint = () => { clearTimeout(timer); onPaint = null; resolve(performance.now() - at); };
    for (const input of inputs) client.send(input);
  }),
};
const painter = createPreviewFramePainter(canvas, () => {
  feel.painted.push(performance.now());
  onPaint?.();
});
const client = createPreviewStreamClient(
  {
    access: { httpBase: wsBase.replace(/^ws/, "http"), wsBase, query: {}, credentials: false },
    maxWidth: 2560, maxHeight: 1600, width: 1280, height: 800,
  },
  {
    onFrame: (frame) => { feel.encoding = frame instanceof ArrayBuffer ? "jpeg" : "h264"; feel.frames.push(performance.now()); painter.paint(frame); },
    onViewport: () => undefined,
    onControl: (control) => { feel.control = control; },
    onMessage: (message) => { feel.messages.push({ at: performance.now(), message: { ...message } }); },
    onConnectedChange: () => undefined,
    onUnauthorized: () => undefined,
  },
);
(window as unknown as { feel: Feel }).feel = feel;

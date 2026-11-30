// The pieces other parts of the artifacts app supply. The preview frame is still a stand-in with the agreed props until
// the real one lands; swapping it is one line here.
import type { ArtifactFormat } from "./lib/contract";

export interface PreviewFrameProps {
  source: string;
  format: Exclude<ArtifactFormat, "pm">;
  title: string;
  theme: "light" | "dark";
  user: { id: string; name: string; avatar?: string; role: "viewer" | "commenter" | "editor" | "owner" } | null;
  onError?: (error: { message: string; line?: number }) => void;
  onSize?: (height: number) => void;
}

export type { DocEditorProps } from "./components/DocEditor";
export type { PresencePeer as Peer } from "./lib/live";

export { PreviewFrameStub as PreviewFrame } from "./components/stubs/PreviewFrameStub";
export { DocEditor } from "./components/DocEditor";
export { usePresence } from "./lib/live";

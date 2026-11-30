// The three pieces other parts of the artifacts app supply. Each points at a stand-in with the agreed props until the
// real one lands; swapping is one line here.
import type { ArtifactFormat, Role } from "./lib/contract";

export interface PreviewFrameProps {
  source: string;
  format: Exclude<ArtifactFormat, "pm">;
  title: string;
  theme: "light" | "dark";
  user: { id: string; name: string; avatar?: string; role: "viewer" | "commenter" | "editor" | "owner" } | null;
  onError?: (error: { message: string; line?: number }) => void;
  onSize?: (height: number) => void;
}

export interface DocEditorProps { id: string; role: Role }

export interface Peer { id: string; name: string; color: string; avatarUrl?: string; bot?: boolean }

export { PreviewFrameStub as PreviewFrame } from "./components/stubs/PreviewFrameStub";
export { DocEditorStub as DocEditor } from "./components/stubs/DocEditorStub";
export { usePresenceStub as usePresence } from "./components/stubs/presence-stub";

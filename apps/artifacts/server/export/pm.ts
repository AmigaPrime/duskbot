/** A ProseMirror JSON node as Tiptap's StarterKit, table, task and image extensions write it. */
export interface PmNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: PmNode[];
  text?: string;
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
}

const MAX_DEPTH = 64;

/** A document that came from outside: only the shape is checked here, so a renderer never meets a cycle or a non-object. */
export function validPm(value: unknown, depth = 0): value is PmNode {
  if (depth > MAX_DEPTH || !value || typeof value !== "object" || Array.isArray(value)) return false;
  const node = value as PmNode;
  if (typeof node.type !== "string" || node.type.length > 64) return false;
  if (node.text !== undefined && typeof node.text !== "string") return false;
  if (node.attrs !== undefined && (typeof node.attrs !== "object" || node.attrs === null || Array.isArray(node.attrs))) return false;
  if (node.marks !== undefined && (!Array.isArray(node.marks) || node.marks.some(mark => !mark || typeof mark.type !== "string"))) return false;
  return node.content === undefined || (Array.isArray(node.content) && node.content.every(child => validPm(child, depth + 1)));
}

export const textOf = (node: PmNode): string => node.text ?? (node.content ?? []).map(textOf).join(node.type === "doc" ? "\n" : "");

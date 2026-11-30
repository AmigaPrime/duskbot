import { fromMarkdown } from "mdast-util-from-markdown";
import type { Actor } from "./db/types.ts";
import { pmToMarkdown } from "./export/markdown.ts";
import type { PmNode } from "./export/pm.ts";

/**
 * Where a doc artifact's live content lives. The live documents service implements it on its Yjs documents; a bot write
 * or a restore lands there as one change collaborators see.
 */
export interface DocStore {
  readMarkdown(id: string): Promise<string>;
  readPm(id: string): Promise<PmNode>;
  applyPm(id: string, pm: PmNode, author: Actor): Promise<void>;
  applyMarkdown(id: string, markdown: string, author: Actor): Promise<void>;
  /** forgets a document that was purged */
  drop(id: string): Promise<void>;
}

type Mdast = { type: string; children?: Mdast[]; value?: string; depth?: number; ordered?: boolean | null; start?: number | null; checked?: boolean | null;
  lang?: string | null; url?: string; alt?: string | null };

function inline(nodes: Mdast[] | undefined, marks: NonNullable<PmNode["marks"]> = []): PmNode[] {
  return (nodes ?? []).flatMap((node): PmNode[] => {
    if (node.type === "text") return node.value ? [{ type: "text", text: node.value, ...(marks.length ? { marks } : {}) }] : [];
    if (node.type === "inlineCode") return [{ type: "text", text: node.value ?? "", marks: [...marks, { type: "code" }] }];
    if (node.type === "strong") return inline(node.children, [...marks, { type: "bold" }]);
    if (node.type === "emphasis") return inline(node.children, [...marks, { type: "italic" }]);
    if (node.type === "delete") return inline(node.children, [...marks, { type: "strike" }]);
    if (node.type === "link") return inline(node.children, [...marks, { type: "link", attrs: { href: node.url ?? "" } }]);
    if (node.type === "break") return [{ type: "hardBreak" }];
    if (node.type === "image") return [{ type: "image", attrs: { src: node.url ?? "", alt: node.alt ?? "" } }];
    return inline(node.children, marks);
  });
}

function block(node: Mdast): PmNode[] {
  switch (node.type) {
    case "heading": return [{ type: "heading", attrs: { level: node.depth ?? 1 }, content: inline(node.children) }];
    case "paragraph": return [{ type: "paragraph", content: inline(node.children) }];
    case "blockquote": return [{ type: "blockquote", content: (node.children ?? []).flatMap(block) }];
    case "code": return [{ type: "codeBlock", attrs: { language: node.lang ?? null }, content: node.value ? [{ type: "text", text: node.value }] : [] }];
    case "thematicBreak": return [{ type: "horizontalRule" }];
    case "list": {
      const items = node.children ?? [];
      const task = items.length > 0 && items.every(item => /^\[[ xX]\]\s/.test(item.children?.[0]?.children?.[0]?.value ?? ""));
      if (task) return [{ type: "taskList", content: items.map(item => {
        const [first, ...rest] = (item.children ?? []).flatMap(block);
        const head = first?.content?.[0];
        const checked = /^\[[xX]\]/.test(head?.text ?? "");
        if (head?.text) head.text = head.text.replace(/^\[[ xX]\]\s/, "");
        return { type: "taskItem", attrs: { checked }, content: first ? [first, ...rest] : [{ type: "paragraph" }] };
      }) }];
      return [{ type: node.ordered ? "orderedList" : "bulletList", ...(node.ordered ? { attrs: { start: node.start ?? 1 } } : {}),
        content: items.map(item => ({ type: "listItem", content: (item.children ?? []).flatMap(block) })) }];
    }
    case "html": return node.value ? [{ type: "paragraph", content: [{ type: "text", text: node.value }] }] : [];
    default: return node.children ? node.children.flatMap(block) : [];
  }
}

/** CommonMark into a ProseMirror document, for the in-memory store; the live service brings its own converter. */
export function markdownToPm(markdown: string): PmNode {
  const tree = fromMarkdown(markdown) as Mdast;
  const content = (tree.children ?? []).flatMap(block);
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}

/** Docs kept in this process, for tests and local runs before the live documents service is mounted. */
export function createMemoryDocStore(): DocStore {
  const docs = new Map<string, PmNode>();
  const read = (id: string) => structuredClone(docs.get(id) ?? { type: "doc", content: [{ type: "paragraph" }] });
  return {
    async readMarkdown(id) { return pmToMarkdown(read(id)); },
    async readPm(id) { return read(id); },
    async applyPm(id, pm) { docs.set(id, structuredClone(pm)); },
    async applyMarkdown(id, markdown) { docs.set(id, markdownToPm(markdown)); },
    async drop(id) { docs.delete(id); },
  };
}

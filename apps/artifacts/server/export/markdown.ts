import type { PmNode } from "./pm.ts";

const escapeText = (text: string) => text.replace(/([\\`*_[\]<>|])/g, "\\$1").replace(/^(\s*)([#>+-]|\d+\.)(\s)/, "$1\\$2$3");

function inline(nodes: PmNode[] | undefined): string {
  return (nodes ?? []).map(node => {
    if (node.type === "hardBreak") return "  \n";
    if (node.type === "image") return `![${escapeText(String(node.attrs?.alt ?? ""))}](${String(node.attrs?.src ?? "")})`;
    if (node.type !== "text" || !node.text) return inline(node.content);
    const marks = new Map((node.marks ?? []).map(mark => [mark.type, mark]));
    if (marks.has("code")) {
      const ticks = node.text.includes("`") ? "``" : "`";
      return `${ticks}${ticks === "``" ? " " : ""}${node.text}${ticks === "``" ? " " : ""}${ticks}`;
    }
    let text = escapeText(node.text);
    if (marks.has("bold")) text = `**${text}**`;
    if (marks.has("italic")) text = `*${text}*`;
    if (marks.has("strike")) text = `~~${text}~~`;
    if (marks.has("highlight")) text = `==${text}==`;
    const link = marks.get("link");
    if (link && typeof link.attrs?.href === "string") text = `[${text}](${link.attrs.href.replace(/[()\s]/g, encodeURIComponent)})`;
    return text;
  }).join("");
}

const indent = (text: string, by: string) => text.split("\n").map((line, i) => (i === 0 || !line ? line : by + line)).join("\n");

function block(node: PmNode): string {
  switch (node.type) {
    case "heading": return `${"#".repeat(Math.min(6, Math.max(1, Number(node.attrs?.level ?? 1))))} ${inline(node.content)}`;
    case "paragraph": return inline(node.content);
    case "blockquote": return blocks(node.content).split("\n").map(line => (line ? `> ${line}` : ">")).join("\n");
    case "codeBlock": {
      const code = (node.content ?? []).map(child => child.text ?? "").join("");
      const fence = code.includes("```") ? "````" : "```";
      return `${fence}${typeof node.attrs?.language === "string" ? node.attrs.language : ""}\n${code}\n${fence}`;
    }
    case "horizontalRule": return "---";
    case "bulletList": return (node.content ?? []).map(item => `- ${indent(blocks(item.content), "  ")}`).join("\n");
    case "orderedList": {
      const start = Number(node.attrs?.start ?? 1) || 1;
      return (node.content ?? []).map((item, i) => { const marker = `${start + i}. `; return marker + indent(blocks(item.content), " ".repeat(marker.length)); }).join("\n");
    }
    case "taskList": return (node.content ?? []).map(item => `- [${item.attrs?.checked ? "x" : " "}] ${indent(blocks(item.content), "  ")}`).join("\n");
    case "table": {
      const rows = (node.content ?? []).map(row => (row.content ?? []).map(cell => blocks(cell.content).replace(/\n+/g, " ")));
      if (!rows.length) return "";
      const width = Math.max(...rows.map(row => row.length));
      const line = (row: string[]) => `| ${Array.from({ length: width }, (_, i) => row[i] ?? "").join(" | ")} |`;
      return [line(rows[0]!), `|${" --- |".repeat(width)}`, ...rows.slice(1).map(line)].join("\n");
    }
    case "image": return inline([node]);
    default: return node.content ? blocks(node.content) : inline([node]);
  }
}

function blocks(nodes: PmNode[] | undefined): string {
  return (nodes ?? []).map(block).filter(text => text !== "").join("\n\n");
}

/** A document as GitHub-flavoured Markdown. */
export function pmToMarkdown(doc: PmNode): string {
  const text = blocks(doc.type === "doc" ? doc.content : [doc]);
  return text ? `${text}\n` : "";
}

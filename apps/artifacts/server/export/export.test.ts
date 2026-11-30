import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { markdownToPm } from "../doc-store.ts";
import { pmToDocx } from "./docx.ts";
import { standaloneHtml } from "./html.ts";
import { pmToMarkdown } from "./markdown.ts";
import type { PmNode } from "./pm.ts";
import { validPm } from "./pm.ts";

/** the files of a zip archive, read through its central directory */
export function unzip(data: Buffer): Map<string, Buffer> {
  const end = data.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = data.readUInt16LE(end + 10);
  let at = data.readUInt32LE(end + 16);
  const files = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    const size = data.readUInt32LE(at + 20), nameLength = data.readUInt16LE(at + 28), extra = data.readUInt16LE(at + 30), comment = data.readUInt16LE(at + 32);
    const offset = data.readUInt32LE(at + 42), name = data.subarray(at + 46, at + 46 + nameLength).toString();
    const start = offset + 30 + data.readUInt16LE(offset + 26) + data.readUInt16LE(offset + 28);
    files.set(name, inflateRawSync(data.subarray(start, start + size)));
    at += 46 + nameLength + extra + comment;
  }
  return files;
}

const t = (text: string, marks?: string[]): PmNode => ({ type: "text", text, ...(marks ? { marks: marks.map(type => ({ type })) } : {}) });
const p = (...content: PmNode[]): PmNode => ({ type: "paragraph", content });
const DOC: PmNode = { type: "doc", content: [
  { type: "heading", attrs: { level: 1 }, content: [t("Launch plan")] },
  p(t("Ship "), t("fast", ["bold"]), t(" and "), t("safe", ["italic"]), t(", read "), { type: "text", text: "the docs", marks: [{ type: "link", attrs: { href: "https://dusk.bot/docs" } }] }, t(".")),
  { type: "heading", attrs: { level: 2 }, content: [t("Steps")] },
  { type: "orderedList", attrs: { start: 1 }, content: [
    { type: "listItem", content: [p(t("Build")), { type: "bulletList", content: [{ type: "listItem", content: [p(t("tests"))] }] }] },
    { type: "listItem", content: [p(t("Deploy"))] },
  ] },
  { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [p(t("Write the plan"))] }, { type: "taskItem", attrs: { checked: false }, content: [p(t("Review"))] }] },
  { type: "codeBlock", attrs: { language: "ts" }, content: [t("const a = 1;\nconsole.log(a);")] },
  { type: "table", content: [
    { type: "tableRow", content: [{ type: "tableHeader", content: [p(t("Name"))] }, { type: "tableHeader", content: [p(t("Owner"))] }] },
    { type: "tableRow", content: [{ type: "tableCell", content: [p(t("Docs"))] }, { type: "tableCell", content: [p(t("Ana | Bo"))] }] },
  ] },
  { type: "blockquote", content: [p(t("Quote"))] },
  { type: "horizontalRule" },
  p(t("inline "), t("code`tick", ["code"])),
] };

describe("doc export", () => {
  it("writes Markdown with headings, nested lists, tasks, code, tables and links", () => {
    const md = pmToMarkdown(DOC);
    expect(md).toContain("# Launch plan\n");
    expect(md).toContain("Ship **fast** and *safe*, read [the docs](https://dusk.bot/docs).");
    expect(md).toContain("1. Build\n\n   - tests\n2. Deploy");
    expect(md).toContain("- [x] Write the plan\n- [ ] Review");
    expect(md).toContain("```ts\nconst a = 1;\nconsole.log(a);\n```");
    expect(md).toContain("| Name | Owner |\n| --- | --- |\n| Docs | Ana \\| Bo |");
    expect(md).toContain("> Quote");
    expect(md).toContain("``␠code`tick␠``".replace(/␠/g, " "));
  });

  it("round-trips the in-memory store's Markdown reader on the basics", () => {
    const md = "# Title\n\nSome **bold** and `code`.\n\n- one\n- two\n\n1. first\n2. second\n\n- [x] done\n- [ ] todo\n\n```js\nx()\n```\n";
    expect(pmToMarkdown(markdownToPm(md))).toBe(md);
  });

  it("writes a Word file whose document holds the headings, list numbering and the table", () => {
    const files = unzip(pmToDocx(DOC, "Launch plan"));
    expect([...files.keys()]).toEqual(expect.arrayContaining(["[Content_Types].xml", "word/document.xml", "word/styles.xml", "word/numbering.xml", "word/_rels/document.xml.rels"]));
    const document = files.get("word/document.xml")!.toString();
    expect(document).toContain(`<w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t xml:space="preserve">Launch plan</w:t>`);
    expect(document).toContain(`<w:pStyle w:val="Heading2"/>`);
    expect(document).toMatch(/<w:numPr><w:ilvl w:val="0"\/><w:numId w:val="1"\/><\/w:numPr><\/w:pPr><w:r><w:t xml:space="preserve">Build/);
    expect(document).toMatch(/<w:numPr><w:ilvl w:val="1"\/><w:numId w:val="2"\/><\/w:numPr><\/w:pPr><w:r><w:t xml:space="preserve">tests/);
    expect(document).toContain("<w:tbl>");
    expect(document).toContain("Ana | Bo");
    expect(document).toContain("☑ ");
    expect(document).toContain(`<w:hyperlink r:id="rIdLink1">`);
    expect(files.get("word/_rels/document.xml.rels")!.toString()).toContain(`Target="https://dusk.bot/docs" TargetMode="External"`);
    const numbering = files.get("word/numbering.xml")!.toString();
    expect(numbering).toContain(`<w:num w:numId="1"><w:abstractNumId w:val="1"/>`);
    expect(numbering).toContain(`<w:num w:numId="2"><w:abstractNumId w:val="0"/>`);
    expect(numbering).toContain(`<w:numFmt w:val="decimal"/>`);
  });

  it("embeds an inline PNG at its own size and escapes text", () => {
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAYAAAC56t6BAAAAEUlEQVR4nGP8z8Dwn4EBCgAeBAH/3T7d+QAAAABJRU5ErkJggg==", "base64");
    const files = unzip(pmToDocx({ type: "doc", content: [p({ type: "image", attrs: { src: `data:image/png;base64,${png.toString("base64")}`, alt: "dot" } }), p(t("<b>&\u0001"))] }));
    expect(files.get("word/media/image1.png")!.equals(png)).toBe(true);
    const document = files.get("word/document.xml")!.toString();
    expect(document).toContain(`<wp:extent cx="${2 * 9525}" cy="${3 * 9525}"/>`);
    expect(document).toContain("&lt;b&gt;&amp;");
    expect(document).not.toContain("\u0001");
  });

  it("checks a document's shape before rendering it", () => {
    expect(validPm(DOC)).toBe(true);
    expect(validPm({ type: "doc", content: [{ nope: 1 }] })).toBe(false);
    let deep: PmNode = { type: "text", text: "x" };
    for (let i = 0; i < 80; i++) deep = { type: "blockquote", content: [deep] };
    expect(validPm(deep)).toBe(false);
  });
});

describe("app export", () => {
  it("keeps the frame's CSP first and stubs window.dusk", () => {
    const html = standaloneHtml({ format: "html", source: "<!doctype html><h1>Hi</h1>", title: "Hi" });
    expect(html.startsWith(`<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="default-src 'none'`)).toBe(true);
    expect(html).toContain("window.dusk=");
    expect(html).toContain("<h1>Hi</h1>");
  });
  it("compiles JSX ahead, so the file needs no compiler, and refuses source that cannot compile", () => {
    const html = standaloneHtml({ format: "jsx", source: "export default function A() { return <p>ok</p>; }", title: "A" });
    expect(html).toContain("window.__duskPage=function(require,module,exports)");
    expect(() => standaloneHtml({ format: "jsx", source: "export default () => <p>", title: "A" })).toThrow(/jsx: line/);
  });
});

// Stands in for the live document editor until it lands, with the same props: a read-only page of the latest Markdown.
import { useEffect, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { api } from "../../lib/client";
import type { DocEditorProps } from "../../seams";

export function DocEditorStub({ id }: DocEditorProps) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.get(id).then((r) => { if (live) setText(r.content); }).catch(() => { if (live) setText(""); });
    return () => { live = false; };
  }, [id]);
  return <DocPage markdown={text} />;
}

export function DocPage({ markdown }: { markdown: string | null }) {
  return (
    <article className="doc-page mx-auto w-full max-w-[720px] px-6 pb-24 pt-12 sm:px-10">
      {markdown === null
        ? <div aria-hidden="true" className="space-y-3">{[62, 100, 92, 84, 40].map((w, i) => <div key={i} className="h-3.5 rounded-full bg-ink/[0.06]" style={{ width: `${w}%`, height: i === 0 ? 24 : 14, marginBottom: i === 0 ? 24 : 0 }} />)}</div>
        : <Markdown remarkPlugins={[remarkGfm]}>{markdown}</Markdown>}
    </article>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import type { HighlighterCore } from "shiki/core";

import { GROK_LIGHT_THEME } from "@/components/code-theme-grok";

export type CodeLanguage = "html" | "tsx";

let highlighter: Promise<HighlighterCore> | null = null;
function loadHighlighter() {
  highlighter ??= (async () => {
    const { createHighlighterCore } = await import("shiki/core");
    const { createJavaScriptRegexEngine } = await import("shiki/engine/javascript");
    return createHighlighterCore({
      themes: [GROK_LIGHT_THEME, import("shiki/themes/github-dark-default.mjs").then((m) => m.default)],
      langs: [import("shiki/langs/html.mjs"), import("shiki/langs/tsx.mjs")],
      engine: createJavaScriptRegexEngine(),
    });
  })();
  return highlighter;
}

function escapeHtml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function useHighlighted(code: string, lang: CodeLanguage) {
  const [ready, setReady] = useState<HighlighterCore | null>(null);
  useEffect(() => { let live = true; loadHighlighter().then((h) => { if (live) setReady(h); }).catch(() => {}); return () => { live = false; }; }, []);
  return useMemo(() => {
    if (!ready || code.length > 400_000) return `<pre class="shiki"><code>${escapeHtml(code)}\n</code></pre>`;
    return ready.codeToHtml(`${code}\n`, { lang, themes: { light: "grok-light", dark: "github-dark-default" }, defaultColor: false });
  }, [ready, code, lang]);
}

export interface CodeViewProps {
  value: string;
  language: CodeLanguage;
  onChange?: (value: string) => void;
  onSave?: () => void;
  readOnly?: boolean;
  label: string;
}

export function CodeView({ value, language, onChange, onSave, readOnly, label }: CodeViewProps) {
  const html = useHighlighted(value, language);
  const area = useRef<HTMLTextAreaElement>(null);
  const lines = useMemo(() => value.split("\n").length, [value]);

  return (
    <div data-code-view className="h-full overflow-auto bg-app">
      <div className="flex min-h-full min-w-max">
        <div aria-hidden="true" className="sticky start-0 z-10 select-none bg-app pb-16 pe-4 ps-5 pt-4 text-end font-mono text-[12px] leading-5 tabular-nums text-ink/[0.32]">
          {Array.from({ length: lines }, (_, i) => <div key={i}>{i + 1}</div>)}
        </div>
        <div className="code-stack min-w-0 flex-1 text-ink">
          <div aria-hidden="true" dangerouslySetInnerHTML={{ __html: html }} />
          <textarea
            ref={area}
            aria-label={label}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            readOnly={readOnly}
            value={value}
            rows={lines}
            onChange={(e) => onChange?.(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); onSave?.(); return; }
              if (e.key === "Tab" && !e.shiftKey && !readOnly && !e.metaKey && !e.ctrlKey) {
                e.preventDefault();
                const el = e.currentTarget;
                const { selectionStart: a, selectionEnd: b } = el;
                const next = `${value.slice(0, a)}  ${value.slice(b)}`;
                onChange?.(next);
                requestAnimationFrame(() => { el.selectionStart = el.selectionEnd = a + 2; });
              }
            }}
          />
        </div>
      </div>
    </div>
  );
}

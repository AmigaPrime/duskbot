// Stands in for the two-layer sandboxed frame until it lands, with the same props. It renders the artifact in one opaque
// srcdoc frame under the chat frames' CSP: no capabilities, no bridge, nothing reported back.
import { useMemo } from "react";

import { BOT_HTML_CSP } from "../../../../../../shared/app-frame/csp";
import { buildSrcdoc } from "../../../../../../shared/app-frame/document";
import { jsxPageHtml } from "../../../../../../shared/app-frame/jsx-page";
import type { PreviewFrameProps } from "../../seams";

export function PreviewFrameStub({ source, format, title, theme }: PreviewFrameProps) {
  const srcdoc = useMemo(
    () => buildSrcdoc({ html: format === "jsx" ? jsxPageHtml({ title, source }) : source, csp: BOT_HTML_CSP }),
    [source, format, title],
  );
  return (
    <iframe
      title={title}
      srcDoc={srcdoc}
      sandbox="allow-scripts allow-forms"
      allow="fullscreen; clipboard-write"
      referrerPolicy="no-referrer"
      data-theme-hint={theme}
      className="block size-full border-0 bg-white"
    />
  );
}

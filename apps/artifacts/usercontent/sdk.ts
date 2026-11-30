// `window.dusk` inside an artifact: the first script of its srcdoc. `sdkMain` is self-contained; the shim page carries
// its source text and runs it with `(sdkMain)(init, window)`, so it may use nothing from outside its own body.
import type { CapName, ShimLoad } from "../../../shared/artifacts-bridge.ts";

export interface SdkInit {
  v: 1;
  caps: CapName[];
  user: ShimLoad["user"];
  theme: "light" | "dark";
  downloadBytes: number;
}

type Win = Window & typeof globalThis;
type Any = any;

export function sdkMain(init: SdkInit, win: Win): void {
  // Security: Chromium (159) ignores the CSP `webrtc` directive, and a nested about:blank frame has its own
  // RTCPeerConnection (the claude.ai STUN leak, github.com/atuinsh/claude-com-stun-leak). So every realm this page can
  // reach loses its RTC interfaces, every frame it makes is torn down at once, and declarative shadow roots, which
  // would hide a frame from the observer, are never parsed. A best effort below the CSP and the desktop app's UDP
  // policy, not a boundary on its own.
  const hardened = new WeakSet<object>();
  const roots = new Set<ShadowRoot>();
  const FRAMES = "iframe,frame,object,embed,fencedframe,portal";
  const FRAME_TAGS = new Set(["IFRAME", "FRAME", "OBJECT", "EMBED", "FENCEDFRAME", "PORTAL"]);
  const stripDsd = (html: unknown) => String(html).replace(/shadowrootmode/gi, "data-blocked-shadowrootmode");
  let warned = false;

  const define = (target: object, name: string, descriptor: PropertyDescriptor) => {
    try { Object.defineProperty(target, name, descriptor); } catch { /* a property the browser locked */ }
  };

  const contentWindowOf = new Map<object, (frame: Element) => Window | null>();

  const teardown = (frame: Element, win: Win) => {
    const read = contentWindowOf.get(win);
    try {
      const child = read ? read(frame) : null;
      if (child) harden(child as Win);
    } catch { /* cross-origin or gone */ }
    frame.remove();
    if (!warned) {
      warned = true;
      win.console.warn("dusk: frames inside an artifact are not available.");
    }
  };

  const sweep = (node: unknown, win: Win) => {
    if (!node || typeof node !== "object") return;
    const element = node as Element & { querySelectorAll?: (selector: string) => NodeListOf<Element> };
    if (element.nodeType === 1 && FRAME_TAGS.has(element.tagName.toUpperCase())) teardown(element, win);
    if (typeof element.querySelectorAll === "function") for (const frame of Array.from(element.querySelectorAll(FRAMES))) teardown(frame, win);
    for (const root of roots) {
      try {
        if (root.host && (node === root || (node as Node).contains?.(root.host))) for (const frame of Array.from(root.querySelectorAll(FRAMES))) teardown(frame, win);
      } catch { /* a root whose host went away */ }
    }
  };

  const sweepAll = (win: Win) => {
    sweep(win.document, win);
    for (const root of roots) sweep(root, win);
  };

  function harden(target: Win): void {
    if (!target || hardened.has(target)) return;
    let names: string[];
    try { names = Object.getOwnPropertyNames(target); } catch { return; }
    hardened.add(target);
    for (const name of names) {
      if (/^(webkit)?RTC/.test(name)) define(target, name, { value: undefined, writable: false, enumerable: false, configurable: false });
    }
    try { patchRealm(target); } catch { /* a realm torn down mid-patch */ }
  }

  function patchRealm(w: Win): void {
    const proto = (name: string): Any => (w as Any)[name]?.prototype;
    const observer = new w.MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "attributes") sweep(record.target, w);
        else for (const added of Array.from(record.addedNodes)) sweep(added, w);
      }
    });
    const watch = (target: Node) => observer.observe(target, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "srcdoc", "data"] });
    watch(w.document);

    for (const name of ["HTMLIFrameElement", "HTMLFrameElement", "HTMLObjectElement", "HTMLEmbedElement"]) {
      const target = proto(name);
      if (!target) continue;
      const windowGetter = Object.getOwnPropertyDescriptor(target, "contentWindow")?.get;
      if (windowGetter && name === "HTMLIFrameElement") contentWindowOf.set(w, (frame) => windowGetter.call(frame));
      if (windowGetter) define(target, "contentWindow", { configurable: true, enumerable: true, get() { const child = windowGetter.call(this); if (child) harden(child); return child; } });
      const docGetter = Object.getOwnPropertyDescriptor(target, "contentDocument")?.get;
      if (docGetter) define(target, "contentDocument", { configurable: true, enumerable: true, get() { const doc = docGetter.call(this); if (doc?.defaultView) harden(doc.defaultView); return doc; } });
      const svg = target.getSVGDocument;
      if (typeof svg === "function") define(target, "getSVGDocument", { configurable: true, writable: true, value(this: Element) { const doc = svg.call(this); if (doc?.defaultView) harden(doc.defaultView); return doc; } });
    }

    const after = (target: Any, names: string[], before?: (args: unknown[]) => unknown[]) => {
      if (!target) return;
      for (const name of names) {
        if (!Object.prototype.hasOwnProperty.call(target, name) || typeof target[name] !== "function") continue;
        const original = target[name];
        define(target, name, {
          configurable: true, writable: true, enumerable: true,
          value(this: unknown, ...args: unknown[]) {
            const result = original.apply(this, before ? before(args) : args);
            sweepAll(w);
            return result;
          },
        });
      }
    };
    const INSERT = ["appendChild", "insertBefore", "replaceChild", "append", "prepend", "before", "after", "replaceWith", "replaceChildren", "moveBefore", "insertAdjacentElement", "insertAdjacentHTML"];
    for (const name of ["Node", "Element", "Document", "DocumentFragment", "CharacterData", "DocumentType", "ShadowRoot"]) after(proto(name), INSERT);
    after(proto("Range"), ["insertNode", "surroundContents"]);
    after(proto("Document"), ["execCommand"]);
    after(proto("Document"), ["write", "writeln"], (args) => args.map(stripDsd));
    after(proto("Element"), ["setHTMLUnsafe"], (args) => [stripDsd(args[0]), ...args.slice(1)]);
    after(proto("ShadowRoot"), ["setHTMLUnsafe"], (args) => [stripDsd(args[0]), ...args.slice(1)]);
    const parse = (w.Document as Any)?.parseHTMLUnsafe;
    if (typeof parse === "function") define(w.Document, "parseHTMLUnsafe", { configurable: true, writable: true, value(html: unknown, ...rest: unknown[]) { return parse.call(this, stripDsd(html), ...rest); } });

    for (const name of ["Element", "ShadowRoot"]) {
      const target = proto(name);
      for (const prop of ["innerHTML", "outerHTML"]) {
        const descriptor = target && Object.getOwnPropertyDescriptor(target, prop);
        if (!descriptor?.set) continue;
        define(target, prop, { configurable: true, enumerable: true, get: descriptor.get, set(value: unknown) { descriptor.set!.call(this, value); sweepAll(w); } });
      }
    }

    const attach = proto("Element")?.attachShadow;
    if (typeof attach === "function") {
      define(proto("Element"), "attachShadow", {
        configurable: true, writable: true, enumerable: true,
        value(this: Element, ...args: unknown[]) {
          const root = attach.apply(this, args) as ShadowRoot;
          roots.add(root);
          watch(root);
          return root;
        },
      });
    }

    // custom element reactions run inside an insertion, before any wrapper above sees it return
    const registry = proto("CustomElementRegistry");
    const defineElement = registry?.define;
    if (typeof defineElement === "function") {
      define(registry, "define", {
        configurable: true, writable: true, enumerable: true,
        value(this: CustomElementRegistry, name: string, ctor: Any, options?: ElementDefinitionOptions) {
          if (typeof ctor !== "function" || !ctor.prototype) return defineElement.call(this, name, ctor, options);
          for (const reaction of ["connectedCallback", "disconnectedCallback", "adoptedCallback", "attributeChangedCallback", "connectedMoveCallback"]) {
            const original = ctor.prototype[reaction];
            if (typeof original === "function") ctor.prototype[reaction] = function (this: unknown, ...args: unknown[]) { sweepAll(w); return original.apply(this, args); };
          }
          const swept = class extends ctor { constructor(...args: unknown[]) { sweepAll(w); super(...args); } };
          return defineElement.call(this, name, swept, options);
        },
      });
    }
  }

  harden(win);

  // --- storage: an opaque origin has none, so pages get an in-memory one that lasts as long as the frame
  const memoryStorage = (limitChars: number) => {
    const map = new Map<string, string>();
    let used = 0;
    const api = {
      get length() { return map.size; },
      key(index: number) { return [...map.keys()][index] ?? null; },
      getItem(key: unknown) { const name = String(key); return map.has(name) ? map.get(name)! : null; },
      setItem(key: unknown, value: unknown) {
        const name = String(key);
        const text = String(value);
        const next = used - (map.has(name) ? name.length + map.get(name)!.length : 0) + name.length + text.length;
        if (next > limitChars) throw new win.DOMException("The quota has been exceeded.", "QuotaExceededError");
        map.set(name, text);
        used = next;
      },
      removeItem(key: unknown) { const name = String(key); if (map.has(name)) { used -= name.length + map.get(name)!.length; map.delete(name); } },
      clear() { map.clear(); used = 0; },
    };
    return new Proxy(api, {
      get(target, prop) { return typeof prop === "string" && !(prop in target) ? (map.has(prop) ? map.get(prop) : undefined) : Reflect.get(target, prop); },
      set(target, prop, value) { if (typeof prop !== "string" || prop in target) return false; target.setItem(prop, value); return true; },
      deleteProperty(target, prop) { if (typeof prop === "string") target.removeItem(prop); return true; },
      has(target, prop) { return prop in target || (typeof prop === "string" && map.has(prop)); },
      ownKeys() { return [...map.keys()]; },
      getOwnPropertyDescriptor(_target, prop) { return typeof prop === "string" && map.has(prop) ? { value: map.get(prop), enumerable: true, configurable: true, writable: true } : undefined; },
    });
  };
  for (const name of ["localStorage", "sessionStorage"]) define(win, name, { value: memoryStorage(5_000_000), configurable: true, enumerable: true, writable: false });

  // --- the bridge to the shim
  const shim = win.parent;
  const pending = new Map<string, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  let seq = 0;
  const failure = (code: string, message: string) => Object.assign(new Error(message), { code });
  const post = (message: unknown, transfer: Transferable[] = []) => {
    try { shim.postMessage(message, "*", transfer); } catch { /* the shim went away */ }
  };
  const note = (body: Record<string, unknown>) => post({ v: 1, note: body });
  const request = (cap: CapName, op: string, args?: Record<string, unknown>, transfer?: Transferable[]) => new Promise<unknown>((resolve, reject) => {
    const id = `r${++seq}`;
    pending.set(id, { resolve, reject });
    post({ v: 1, id, cap, op, ...(args ? { args } : {}) }, transfer);
  });

  let user = init.user;
  let theme = init.theme;
  const themeListeners = new Set<(theme: "light" | "dark") => void>();
  const applyTheme = (next: "light" | "dark") => {
    theme = next;
    const html = win.document.documentElement;
    if (html) {
      html.setAttribute("data-theme", next);
      html.style.colorScheme = next;
    }
  };
  applyTheme(theme);

  win.addEventListener("message", (event) => {
    if (event.source !== shim) return;
    const data = event.data as Any;
    if (!data || typeof data !== "object" || data.v !== 1) return;
    if (typeof data.id === "string" && typeof data.ok === "boolean") {
      const waiter = pending.get(data.id);
      if (!waiter) return;
      pending.delete(data.id);
      if (data.ok) waiter.resolve(data.result);
      else waiter.reject(failure(String(data.error?.code ?? "invalid"), String(data.error?.message ?? "The request failed.")));
      return;
    }
    if (data.ev === "theme" && (data.data === "light" || data.data === "dark")) {
      applyTheme(data.data);
      reportBg();
      for (const listener of themeListeners) { try { listener(data.data); } catch { /* the page's own listener */ } }
    }
  });

  const CAPS = ["db", "room", "sample", "downloads", "user", "links"];
  const toPayload = async (data: unknown): Promise<string | ArrayBuffer> => {
    if (typeof data === "string") return data;
    if (data instanceof win.ArrayBuffer) return data.slice(0);
    if (win.ArrayBuffer.isView(data)) {
      const view = data as ArrayBufferView;
      return new win.Uint8Array(view.buffer, view.byteOffset, view.byteLength).slice().buffer;
    }
    if (data instanceof win.Blob) return data.arrayBuffer();
    throw failure("invalid", "save() takes a string, an ArrayBuffer, a typed array or a Blob.");
  };
  const openLink = (url: unknown) => request("links", "open", { url: String(url) }).then(() => undefined);
  const surface = (name: CapName) => {
    switch (name) {
      case "downloads":
        return Object.freeze({
          async save(file: { name?: unknown; mime?: unknown; data?: unknown }) {
            if (!file || typeof file !== "object") throw failure("invalid", "save() takes { name, mime, data }.");
            const data = await toPayload(file.data);
            const bytes = typeof data === "string" ? new win.TextEncoder().encode(data).length : data.byteLength;
            if (bytes > init.downloadBytes) throw failure("too_large", "A download can be at most 20 MB.");
            await request("downloads", "save", { name: String(file.name ?? ""), mime: String(file.mime ?? ""), data }, typeof data === "string" ? [] : [data]);
          },
        });
      case "links":
        return Object.freeze({ open: openLink });
      case "user":
        return Object.freeze({ get me() { return user; }, async get() { user = (await request("user", "get")) as typeof user; return user; } });
      default:
        return Object.freeze({ call: (op: string, args?: Record<string, unknown>) => request(name, op, args) });
    }
  };
  const use = (name: unknown) => {
    if (typeof name !== "string" || !CAPS.includes(name)) return Promise.reject(failure("invalid", `There is no capability named ${String(name)}.`));
    return request(name as CapName, "use").then(() => surface(name as CapName));
  };

  const dusk = Object.freeze({
    version: 1,
    get user() { return user; },
    get theme() { return theme; },
    onTheme(listener: (theme: "light" | "dark") => void) {
      if (typeof listener !== "function") return () => {};
      themeListeners.add(listener);
      return () => { themeListeners.delete(listener); };
    },
    use,
    openLink,
    open: openLink,
    send: () => Promise.reject(failure("unavailable", "An artifact cannot send chat messages.")),
    setContext: () => Promise.resolve(),
  });
  define(win, "dusk", { value: dusk, configurable: true, writable: true, enumerable: false });

  // modals are not allowed in the sandbox; the parent shows what the page wanted to say
  const notice = (kind: string, text: unknown) => { request("user", "notice", { kind, text: String(text ?? "").slice(0, 500) }).catch(() => {}); };
  define(win, "alert", { configurable: true, writable: true, value: (text?: unknown) => { notice("alert", text); } });
  define(win, "confirm", { configurable: true, writable: true, value: (text?: unknown) => { notice("confirm", text); return false; } });
  define(win, "prompt", { configurable: true, writable: true, value: (text?: unknown) => { notice("prompt", text); return null; } });

  // --- what the parent shows about the page: errors, size, background, render time
  const describe = (value: unknown) => {
    if (value instanceof Error) return `${value.name}: ${value.message}`;
    if (typeof value === "string") return value;
    try { return JSON.stringify(value) ?? String(value); } catch { return String(value); }
  };
  const report = (message: string, line?: number) => note({ t: "error", message: message.slice(0, 2_000), ...(typeof line === "number" && line > 0 ? { line } : {}) });
  win.addEventListener("error", (event) => {
    if (event instanceof win.ErrorEvent) report(event.message || describe(event.error), event.lineno);
  }, true);
  win.addEventListener("unhandledrejection", (event) => report(`Unhandled rejection: ${describe(event.reason)}`));
  win.addEventListener("securitypolicyviolation", (event) => report(`Blocked by the artifact's security policy: ${event.effectiveDirective} ${event.blockedURI}`, event.lineNumber));
  const consoleError = win.console.error;
  win.console.error = function (...args: unknown[]) {
    report(args.map(describe).join(" "));
    return consoleError.apply(this, args);
  };

  let lastBg = "";
  const reportBg = () => {
    const doc = win.document;
    const pick = (element: Element | null) => (element ? win.getComputedStyle(element).backgroundColor : "");
    const clear = (color: string) => !color || color === "transparent" || /^rgba\(.*,\s*0\)$/.test(color);
    let color = pick(doc.body);
    if (clear(color)) color = pick(doc.documentElement);
    if (clear(color) || color === lastBg) return;
    lastBg = color;
    note({ t: "bg", color });
  };
  const reportSize = () => {
    const doc = win.document;
    note({ t: "size", height: Math.max(doc.documentElement?.scrollHeight ?? 0, doc.body?.scrollHeight ?? 0) });
  };
  if (typeof win.ResizeObserver === "function" && win.document.documentElement) new win.ResizeObserver(reportSize).observe(win.document.documentElement);
  win.addEventListener("DOMContentLoaded", () => { reportBg(); reportSize(); });
  win.addEventListener("load", () => {
    reportBg();
    reportSize();
    note({ t: "rendered", ms: win.performance.now() });
  });
}

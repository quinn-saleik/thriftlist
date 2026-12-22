// A greeting carried inside a link (#note=…), so the words never live in the app or reach a server.
// Format: base64url of UTF-8 text. First line is the headline, the rest is the message.
const MAX = 600;

export function encodeNote(text) {
  const bin = String.fromCharCode(...new TextEncoder().encode(text));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function readNote(hash) {
  const m = /^#note=([\w-]+)$/.exec(hash || "");
  if (!m) return null;
  try {
    const bin = atob(m[1].replace(/-/g, "+").replace(/_/g, "/"));
    const text = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))).trim();
    if (!text) return null;
    const [title, ...rest] = text.slice(0, MAX).split("\n");
    return { title: title.trim(), body: rest.join("\n").trim() };
  } catch { return null; }
}

// "Full diner" look: drawn icons for pins and cards, map pin images, confetti.
// Motion is skipped for anyone with Reduce Motion on.

export const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

// 24x24 line icons, drawn with the ink stroke.
const PATHS = {
  hanger: '<path d="M12 7a2 2 0 1 1 2-2"/><path d="M12 7v2L3 16h18l-9-7"/>',
  lamp: '<path d="M8 3h8l3 8H5z"/><path d="M12 11v8M8 21h8"/>',
  chair: '<path d="M7 3v10h10V3M5 13h14M7 13v8M17 13v8"/>',
  record: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
  heart: '<path d="M12 20s-8-5-8-11a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11z"/>',
  coin: '<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v12"/>',
};
const KIND_ICON = { thrift: "hanger", vintage: "lamp", both: "tag", antique: "chair", resale: "record" };

export function iconFor(s, mode) {
  if (mode === "give") return "heart";
  if (mode === "sell") return "coin";
  return KIND_ICON[s.kind] || "hanger";
}

export const iconSvg = (name, stroke = "#2b1d14") =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || PATHS.hanger}</svg>`;

// Teardrop pin with an icon, as an image for MapLibre (drawn at 2x).
const pinSvg = (icon, color, ink) => `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="92" viewBox="0 0 40 46">
  <path d="M22 4a15 15 0 0 1 15 15c0 10-15 24-15 24S7 29 7 19A15 15 0 0 1 22 4z" fill="${ink}"/>
  <path d="M20 2a15 15 0 0 1 15 15c0 10-15 24-15 24S5 27 5 17A15 15 0 0 1 20 2z" fill="${color}" stroke="${ink}" stroke-width="2.4"/>
  <g transform="translate(10.5 7.5) scale(.8)" fill="none" stroke="${ink}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${PATHS[icon]}</g></svg>`;

const loaded = new Set();
export async function ensurePinImage(map, id, icon, color, ink = "#2b1d14") {
  if (loaded.has(id) || map.hasImage(id)) { loaded.add(id); return; }
  loaded.add(id);
  const img = new Image(80, 92);
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(pinSvg(icon, color, ink));
  await img.decode();
  if (!map.hasImage(id)) map.addImage(id, img, { pixelRatio: 2 });
}

// Pins drop in: animate the layer's translate and opacity once.
export function dropIn(map, layers) {
  if (reduceMotion()) return;
  const t0 = performance.now(), dur = 420;
  const step = (now) => {
    const p = Math.max(0, Math.min(1, (now - t0) / dur));
    const ease = 1 - Math.pow(1 - p, 3);
    const bounce = p < 1 ? -18 * (1 - ease) + Math.sin(p * Math.PI) * 3 : 0;
    for (const l of layers) {
      if (!map.getLayer(l)) continue;
      map.setPaintProperty(l, "icon-translate", [0, bounce]);
      map.setPaintProperty(l, "icon-opacity", Math.min(1, p * 2));
    }
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// The selected pin hops.
export function hop(map, layer) {
  if (reduceMotion() || !map.getLayer(layer)) return;
  const t0 = performance.now(), dur = 500;
  const step = (now) => {
    const p = Math.max(0, Math.min(1, (now - t0) / dur));
    map.setPaintProperty(layer, "icon-translate", [0, -Math.abs(Math.sin(p * Math.PI * 2)) * 10 * (1 - p)]);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Paper confetti burst (no library).
export function confetti(host = document.body) {
  if (reduceMotion()) return;
  const colors = ["#e4572e", "#f2b134", "#2a9d8f", "#f08aa6", "#8e5572"];
  const c = document.createElement("canvas");
  c.className = "confetti";
  const dpr = Math.min(2, devicePixelRatio || 1);
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  host.append(c); // an open dialog sits above the page, so it needs its own confetti
  const g = c.getContext("2d");
  g.scale(dpr, dpr);
  const bits = Array.from({ length: 90 }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 80, y: innerHeight * 0.35,
    vx: (Math.random() - 0.5) * 9, vy: -Math.random() * 9 - 4, r: Math.random() * 6.3, vr: (Math.random() - 0.5) * 0.4,
    w: 6 + Math.random() * 6, h: 4 + Math.random() * 4, c: colors[(Math.random() * colors.length) | 0],
  }));
  const t0 = performance.now();
  const step = (now) => {
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const b of bits) {
      b.vy += 0.28; b.vx *= 0.99; b.x += b.vx; b.y += b.vy; b.r += b.vr;
      g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.fillStyle = b.c; g.strokeStyle = "#2b1d14"; g.lineWidth = 1.2;
      g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); g.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h); g.restore();
    }
    if (now - t0 < 2200) requestAnimationFrame(step); else c.remove();
  };
  requestAnimationFrame(step);
}

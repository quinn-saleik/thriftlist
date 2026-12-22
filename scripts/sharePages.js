// Vite plugin: after build, write one tiny page per shop at /s/<slug>/ so links pasted into
// texts or Instagram show a preview card (title, blurb, image), then send people into the app.
import fs from "node:fs";
import path from "node:path";
import { GUIDES, shopsIn } from "../src/guides.js";

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const LABEL = { vintage: "Vintage", thrift: "Thrift", antique_shop: "Antique shop", antique_mall: "Antique mall", consignment: "Consignment",
  flea_market: "Flea market", charity_resale: "Charity resale", donation_center: "Donation drop-off", habitat_restore: "Habitat ReStore",
  buy_sell_trade: "Buy/sell/trade", furniture_resale: "Furniture resale" };

export function blurb(s) {
  const kinds = (s.types || []).map((t) => LABEL[t] || t).join(" · ");
  const bits = [kinds, s.price_level, s.city].filter(Boolean).join(" · ");
  return `${bits}.${s.hours ? ` Hours: ${s.hours}.` : ""} On ThriftList Nashville.`;
}

export function sharePage(s, site, base) {
  const app = `${base}?shop=${encodeURIComponent(s.id)}`;
  const url = `${site}${base}s/${s.slug}/`;
  const title = `${s.name} · ThriftList Nashville`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="description" content="${esc(blurb(s))}">
<meta property="og:type" content="website"><meta property="og:site_name" content="ThriftList Nashville">
<meta property="og:title" content="${esc(s.name)}"><meta property="og:description" content="${esc(blurb(s))}">
<meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(site + base)}og.png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0; url=${esc(app)}"><link rel="canonical" href="${esc(url)}">
</head><body><p><a href="${esc(app)}">Open ${esc(s.name)} on ThriftList</a></p>
<script>location.replace(${JSON.stringify(app)})</script></body></html>`;
}

const STYLE = `body{margin:0;background:#f6ecd6;color:#2b1d14;font:16px/1.45 "DM Sans",system-ui,sans-serif}
main{max-width:720px;margin:0 auto;padding:20px}h1{font-family:Shrikhand,cursive;font-weight:400;font-size:40px;margin:6px 0}
a{color:inherit}.cta{display:inline-block;background:#e4572e;color:#fffaf0;border:2px solid #2b1d14;border-radius:999px;padding:8px 16px;font-weight:800;text-decoration:none;box-shadow:3px 3px 0 #2b1d14}
li{margin:6px 0}small{color:#6b5444}.tiles a{display:inline-block;margin:4px;padding:8px 12px;border:2px solid #2b1d14;border-radius:12px;background:#fffaf0;text-decoration:none;font-weight:700}`;
const FONTS = `<link href="https://fonts.googleapis.com/css2?family=Shrikhand&family=DM+Sans:wght@400;700;800&display=swap" rel="stylesheet">`;

function head({ title, desc, url, site, base }) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="ThriftList Nashville"><meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(site + base)}og.png">
<meta name="twitter:card" content="summary_large_image">${FONTS}<style>${STYLE}</style></head>`;
}

export function guidePage(g, shops, site, base) {
  const url = `${site}${base}guides/${g.id}/`;
  const title = `Thrift, vintage & antique shops in ${g.name} (Nashville area) · ThriftList`;
  const groups = {};
  for (const s of shops) (groups[LABEL[s.types[0]] || "Other"] ||= []).push(s);
  const body = Object.entries(groups).sort((a, b) => b[1].length - a[1].length).map(([k, list]) =>
    `<h2>${esc(k)} (${list.length})</h2><ul>${list.sort((a, b) => a.name.localeCompare(b.name)).map((s) =>
      `<li><a href="${base}s/${esc(s.slug)}/"><b>${esc(s.name)}</b></a> <small>· ${esc(s.price_level || "")} · ${esc(s.address)}, ${esc(s.city)}${s.hours ? ` · ${esc(s.hours)}` : ""}</small></li>`).join("")}</ul>`).join("");
  return `${head({ title, desc: `${shops.length} secondhand spots in ${g.name}. ${g.blurb}`, url, site, base })}<body><main>
<p><a href="${base}guides/">← All guides</a></p><h1>${esc(g.name)}</h1><p>${shops.length} spots · ${esc(g.blurb)}</p>
<p><a class="cta" href="${base}?guide=${g.id}">Open the map and start a crawl</a></p>${body}
<p><small>Hours change. Check before you go. Data from ThriftList Nashville.</small></p></main></body></html>`;
}

export function guidesIndex(stores, site, base) {
  const url = `${site}${base}guides/`;
  return `${head({ title: "Nashville thrift & vintage guides by neighborhood · ThriftList", desc: "Thrift, vintage, antique and donation spots across greater Nashville, by part of town.", url, site, base })}<body><main>
<p><a href="${base}">← ThriftList map</a></p><h1>Neighborhood guides</h1><div class="tiles">${GUIDES.map((g) =>
    `<a href="${base}guides/${g.id}/">${esc(g.name)} <small>${shopsIn(g, stores).length}</small></a>`).join("")}</div></main></body></html>`;
}

export default function sharePages({ site }) {
  let base = "/", outDir = "dist", root = ".";
  return {
    name: "share-pages",
    apply: "build",
    configResolved(c) { base = c.base; outDir = c.build.outDir; root = c.root; },
    closeBundle() {
      const doc = JSON.parse(fs.readFileSync(path.join(root, "public/data/stores.json"), "utf8"));
      let n = 0;
      for (const s of doc.stores) {
        if (s.closed || s.hidden || !s.slug) continue;
        const dir = path.join(root, outDir, "s", s.slug);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, "index.html"), sharePage(s, site, base));
        n++;
      }
      const out = (rel, html) => { const d = path.join(root, outDir, rel); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, "index.html"), html); };
      out("guides", guidesIndex(doc.stores, site, base));
      for (const g of GUIDES) out(`guides/${g.id}`, guidePage(g, shopsIn(g, doc.stores), site, base));
      // The app again at /start/, minus the manifest: without one, an iPhone Home Screen icon keeps the link it was added from.
      const app = fs.readFileSync(path.join(root, outDir, "index.html"), "utf8");
      const start = app.replace(/\s*<link rel="manifest"[^>]*>/, '\n    <meta name="robots" content="noindex" />');
      if (start === app) throw new Error("share-pages: no manifest link found in index.html");
      out("start", start);
      const urls = ["", "guides/", ...GUIDES.map((g) => `guides/${g.id}/`),
        ...doc.stores.filter((s) => !s.closed && !s.hidden && s.slug).map((s) => `s/${s.slug}/`)];
      fs.writeFileSync(path.join(root, outDir, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
        urls.map((u) => `<url><loc>${site}${base}${u}</loc></url>`).join("\n")}\n</urlset>\n`);
      console.log(`share-pages: wrote ${n} shop pages and ${GUIDES.length} guides`);
    },
  };
}

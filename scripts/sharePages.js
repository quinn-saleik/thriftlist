// Vite plugin: after build, write one tiny page per shop at /s/<slug>/ so links pasted into
// texts or Instagram show a preview card (title, blurb, image), then send people into the app.
import fs from "node:fs";
import path from "node:path";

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
      console.log(`share-pages: wrote ${n} shop pages`);
    },
  };
}

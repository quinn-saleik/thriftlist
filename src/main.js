import "maplibre-gl/dist/maplibre-gl.css";
import "./style.css";
import * as maplibregl from "maplibre-gl";
// Bundlers move maplibre's worker, so point it at the copy Vite emits.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { buildStyle } from "./mapStyle.js";
import { pickTheme } from "./themes.js";
import { ABOUT_HTML } from "./about.js";
import { iconFor, iconSvg, ensurePinImage, dropIn, hop, confetti, reduceMotion } from "./diner.js";
import {
  DOWNTOWN, KINDS, TYPE_LABELS, TYPE_FILTERS, TAG_LABELS, pretty, milesBetween, hasPin,
  loadStores, topCategories, topTags, setKindColors, ORGS, DEAL_TAGS, dealsOf, pickupServices,
} from "./data.js";
import { openStatus, nashvilleNow } from "./hours.js";
import { generateCrawl, schedule, START_POINTS, KIND_CHOICES, TIME_CHOICES, STOP_CHOICES } from "./generate.js";
import { readNote } from "./note.js";
import { optimizeOrder, routeMiles, googleMapsUrl, directionsUrl, MAX_STOPS } from "./crawl.js";
import * as dbModule from "./supabase.js";
const db = { ...dbModule }; // plain object so dev tests can stub calls
import { GUIDES, guideById, shopsIn } from "./guides.js";
import { agenda, whenLabel, EVENT_KINDS, occurrences } from "./events.js";

// ---------- theme ----------
const theme = pickTheme();
setKindColors(theme.kinds);

// ---------- state ----------
const LS = { crawl: "tl.crawl", filters: "tl.filters" };
const state = {
  stores: [],
  byId: {},
  ratings: {},
  user: null,
  profile: null,
  origin: null, // user's location, if shared
  selected: null,
  crawl: JSON.parse(localStorage.getItem(LS.crawl) || "[]"),
  flags: {}, // store_id -> { favorite, visited } for the signed-in user
  lists: [], // the signed-in user's custom lists
  mode: localStorage.getItem("tl.mode") || "shop", // shop | give | sell
  viewList: null, // a list being shown on the map/list (own or shared): { id, name, items, owner }
  f: {
    q: "", types: [], prices: [], cats: [], tags: [], orgs: [], minRating: 0, openNow: false, favOnly: false, deals: false, sort: "near",
    needed: false, pickup: false, receipt: false, // Give-mode quick chips
    ...JSON.parse(localStorage.getItem(LS.filters) || "{}"),
  },
};
state.f.q = "";
state.f.orgs ||= [];

// ---------- helpers ----------
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const from = () => state.origin || DOWNTOWN;
const dist = (s) => (hasPin(s) ? milesBetween(from(), s) : Infinity);
const stars = (n) => "★★★★★".slice(0, Math.round(n)) + "☆☆☆☆☆".slice(0, 5 - Math.round(n));
let toastTimer;
function toast(msg, action = null) {
  const t = $("#toast");
  t.textContent = msg;
  if (action) {
    const b = document.createElement("button");
    b.className = "toastact"; b.textContent = action.label;
    b.onclick = () => { t.hidden = true; action.run(); };
    t.append(" ", b);
  }
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), action ? 4500 : 2600);
}
const saveFilters = () => localStorage.setItem(LS.filters, JSON.stringify({ ...state.f, q: "" }));
const saveCrawl = () => localStorage.setItem(LS.crawl, JSON.stringify(state.crawl));

// ---------- filtering ----------
// Pin/dot color: kind of shop in Shop mode, who runs it in Give and Sell modes.
const colorKey = (s) => (state.mode === "shop" ? s.kind : s.org_type || "local_business");
const colorOf = (s) => (state.mode === "shop" ? KINDS[s.kind] : ORGS[colorKey(s)]).color;

function matches(s) {
  const f = state.f;
  if (state.mode === "shop" && s.types.length === 1 && s.types[0] === "donation_center") return false;
  if (state.mode === "give" && !s.give) return false;
  if (state.mode === "give" && f.needed && !needsOf(s)) return false;
  if (state.mode === "give" && f.pickup && s.give.pickup !== true) return false;
  if (state.mode === "give" && f.receipt && s.give.receipt !== true) return false;
  if (state.mode === "sell" && !s.sell) return false;
  if (f.orgs.length && !f.orgs.includes(s.org_type)) return false;
  if (f.deals && !dealsOf(s).length) return false;
  if (f.q) {
    const hay = `${s.name} ${s.address} ${s.city} ${s.types.join(" ")} ${s.categories.join(" ")} ${s.notes}`.toLowerCase();
    if (!f.q.toLowerCase().split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  if (f.types.length && !f.types.some((k) => TYPE_FILTERS[k].test(s))) return false;
  if (f.prices.length && !f.prices.includes(s.price_level)) return false;
  if (f.cats.length && !f.cats.some((c) => s.categories.includes(c))) return false;
  if (f.tags.length && !f.tags.every((t) => s.tags.includes(t))) return false;
  if (f.minRating && !((state.ratings[s.id]?.overall || 0) >= f.minRating)) return false;
  if (f.openNow && openStatus(s.hours).open !== true) return false;
  if (f.favOnly && !state.flags[s.id]?.favorite) return false;
  if (state.viewList && !state.viewList.items.includes(s.id)) return false;
  return true;
}

function visible() {
  const list = state.stores.filter(matches);
  const by = state.f.sort;
  if (by === "name") list.sort((a, b) => a.name.localeCompare(b.name));
  else if (by === "rating") list.sort((a, b) => (state.ratings[b.id]?.overall || 0) - (state.ratings[a.id]?.overall || 0) || dist(a) - dist(b));
  else if (state.mode === "give") {
    // Give: local nonprofits first (Quinn, 2026-12-15), then nearest.
    const rank = (s) => (s.org_type === "local_nonprofit" ? 0 : 1);
    list.sort((a, b) => rank(a) - rank(b) || dist(a) - dist(b));
  } else list.sort((a, b) => dist(a) - dist(b));
  return list;
}

const activeFilterCount = () => {
  const f = state.f;
  const g = state.mode === "give" ? (f.needed ? 1 : 0) + (f.pickup ? 1 : 0) + (f.receipt ? 1 : 0) : 0;
  return g + f.types.length + f.prices.length + f.cats.length + f.tags.length + f.orgs.length + (f.minRating ? 1 : 0) + (f.openNow ? 1 : 0) + (f.favOnly ? 1 : 0) + (f.deals ? 1 : 0);
};

// ---------- list ----------
function card(s) {
  const k = KINDS[s.kind];
  const r = state.ratings[s.id];
  const st = openStatus(s.hours);
  const d = dist(s);
  const stop = state.crawl.indexOf(s.id) + 1;
  const fl = state.flags[s.id] || {};
  const c = colorOf(s);
  const deals = dealsOf(s);
  const modeLine = state.mode === "give" ? `<p class="meta give">Takes ${esc(s.give.accepts.slice(0, 3).join(", "))}${s.give.accepts.length > 3 ? "…" : ""}${s.give.pickup ? ` · <b>Free pickup</b>` : ""}</p>${needChips(s)}`
    : state.mode === "sell" ? `<p class="meta give">${s.sell.pays === "consignment" ? "Consignment" : "Pays cash or credit"} · buys ${esc(s.sell.buys.slice(0, 2).join(", "))}</p>` : "";
  return `<li class="card${state.selected === s.id ? " sel" : ""}" data-id="${s.id}" style="--c:${c}">
    <span class="ic" style="--c:${c}">${iconSvg(iconFor(s, state.mode))}</span>
    <div class="card-main">
      <h3>${fl.visited ? `<span class="vis" title="Visited">✓</span> ` : ""}${esc(s.name)}</h3>
      ${state.mode === "shop" ? "" : `<p class="meta"><span class="org" style="--c:${c}">${esc(ORGS[colorKey(s)].label)}</span></p>${modeLine}`}
      <p class="meta">${state.mode === "shop" ? `${esc(TYPE_LABELS[s.types[0]] || pretty(s.types[0] || ""))}${s.price_level ? ` · <b class="pr">${esc(s.price_level)}</b>` : ""} · ` : ""}${esc(s.city)}${d < Infinity ? ` · ${d.toFixed(1)} mi` : ` · <i>pin pending</i>`}
        ${st.open === true ? `<span class="open">${esc(st.label)}</span>` : st.open === false ? `<span class="closed">${esc(st.label)}</span>` : ""}</p>
      ${state.mode === "shop" ? stickers(s, deals) : ""}
    </div>
    <div class="card-side">
      ${r ? `<span class="score" title="${r.review_count} reviews">★ ${Number(r.overall).toFixed(1)}</span>` : ""}
      <div class="icons">
        <button class="ico fav${fl.favorite ? " on" : ""}" data-flag="favorite" data-sid="${s.id}" aria-label="Favorite" aria-pressed="${!!fl.favorite}">${fl.favorite ? "♥" : "♡"}</button>
        <button class="ico visit${fl.visited ? " on" : ""}" data-flag="visited" data-sid="${s.id}" aria-label="Visited" aria-pressed="${!!fl.visited}">✓</button>
        <button class="add${stop ? " on" : ""}" data-crawl="${s.id}" aria-label="${stop ? `Crawl stop ${stop}, remove` : "Add to crawl"}">${stop || "+"}</button>
      </div>
    </div>
  </li>`;
}

function stickers(s, deals) {
  const out = [];
  if (isNew(s)) out.push(`<span class="stk new">NEW</span>`);
  for (const d of deals) out.push(`<span class="stk deal">${esc(DEAL_TAGS[d]).toUpperCase()}</span>`);
  return out.length ? `<p class="stks">${out.join("")}</p>` : "";
}

const checked = (s) => (s.confirmed ? `Confirmed open ${esc(s.confirmed)} (Google).` : `Last checked ${esc(s.last_verified)}.`);
const yesNo = (v) => (v === true ? "Yes" : v === false ? "No" : "Ask");

// ---------- community good: spotlight, Most needed, impact ----------
const good = { spotlights: [], needs: {}, impact: null };
async function loadGood() {
  try {
    const g = await (await fetch(`${import.meta.env.BASE_URL}data/good.json`)).json();
    good.spotlights = g.spotlights || [];
    good.needs = Object.fromEntries((g.needs || []).map((n) => [n.store_id, n]));
    good.impact = g.impact;
    if (state.stores.length && state.mode === "give") renderList();
  } catch (e) { console.warn(e); }
}
const needsOf = (s) => good.needs[s.id];
const needChips = (s) => {
  const n = needsOf(s);
  return n ? `<p class="needs">${n.items.slice(0, 2).map((i) => `<span class="need">🔥 ${esc(i)}</span>`).join("")}${n.items.length > 2 ? `<small>+${n.items.length - 2} more</small>` : ""}</p>` : "";
};
function spotlight() {
  const t = nashvilleToday(), month = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`;
  const sp = good.spotlights.filter((x) => x.month <= month).sort((a, b) => b.month.localeCompare(a.month))[0];
  if (!sp) return "";
  const label = new Date(sp.month + "-15T12:00:00").toLocaleString("en-US", { month: "long" }).toUpperCase();
  return `<li class="spot"><small>${label} SPOTLIGHT</small><h3>${esc(sp.name)}</h3><p>${esc(sp.blurb)}</p>
    <p><b>Needs right now:</b> ${esc(sp.needs.join(", "))}</p>
    <div class="btnrow">${state.byId[sp.store_id] ? `<button class="pill" data-spot="${esc(sp.store_id)}">Where to drop off →</button>` : ""}<a class="link" href="${esc(sp.url)}" target="_blank" rel="noopener">Their site</a></div></li>`;
}
function giveChips() {
  const f = state.f;
  const c = (k, l) => `<button class="kchip${f[k] ? " on" : ""}" data-gf="${k}" aria-pressed="${!!f[k]}">${l}</button>`;
  return `<li class="gchips">${c("needed", "🔥 Most needed")}${c("pickup", "Free pickup")}${c("receipt", "Tax receipt")}</li>`;
}
function impactCard() {
  if (!good.impact) return "";
  const vis = Object.entries(state.flags).filter(([, v]) => v.visited).map(([id]) => state.byId[id]).filter(Boolean);
  const drops = vis.filter((s) => s.give).length;
  const local = vis.filter((s) => (s.org_type ? s.org_type.startsWith("local") : !s.tags.includes("chain"))).length;
  const lb = vis.length * good.impact.lb_per_shop_visit + drops * good.impact.lb_per_drop_off;
  const stat = (n, l) => `<div class="stat"><b>${n}</b><small>${l}</small></div>`;
  return `<section class="impact"><h3>Your impact</h3>
    ${vis.length ? `<div class="stats">${stat(vis.length, "spots visited")}${stat(drops, "donation spots")}${stat(local, "local spots")}${stat(`~${lb.toLocaleString()} lb`, "kept in use*")}</div>
    <details><summary class="fine">*Estimate. How we count</summary><p class="fine">${esc(good.impact.how)} Based on shops you mark visited ✓.</p></details>`
    : `<p class="fine">Mark shops visited ✓ to see your impact add up.</p>`}</section>`;
}

function giveIntro() {
  if (state.mode === "give") {
    return spotlight() + giveChips() + `<li class="intro"><details><summary><b>Free pickup</b> · donate without leaving home</summary>
      <ul>${pickupServices.map((p) => `<li><b>${esc(p.name)}</b>${p.phone ? ` · <a href="tel:${esc(p.phone.replace(/\D/g, ""))}">${esc(p.phone)}</a>` : ""}${p.url ? ` · <a href="${esc(p.url)}" target="_blank" rel="noopener">site</a>` : ""}<br><small>${esc(p.takes)}. ${esc(p.note)}</small></li>`).join("")}</ul>
    </details><details><summary><b>Donate well</b> · so it actually gets used</summary>
      <ul><li>Clean, working, complete. Broken stuff costs charities money to throw away.</li>
      <li>Check needs lists for shelters; they often want new socks, underwear and hygiene items most.</li>
      <li>Ask for a receipt if you itemize taxes.</li>
      <li>Teal pins are local nonprofits: your donation stays in Nashville.</li></ul></details></li>`;
  }
  if (state.mode === "sell") {
    return `<li class="gchips"><button class="kchip" data-gomode="give">← Back to giving</button><span class="kchip on" aria-current="true">💵 Selling</span></li>
    <li class="nudge"><b>Could it be a donation instead?</b> Coats, kids' clothes, work clothes and home basics do the most good given to a local nonprofit, and you may get a tax receipt. <button class="link" data-gomode="give">See local drop-offs →</button></li>
    <li class="intro"><details><summary><b>Selling tips</b></summary><ul>
      <li>Resale shops pay on the spot; store credit is usually worth 20–30% more than cash.</li>
      <li>Consignment pays more but only once your item sells.</li>
      <li>Bring clean, in-season items, folded. Call ahead for buying hours.</li></ul></details></li>`;
  }
  return "";
}

function renderList() {
  const list = visible();
  const shown = state.mode === "sell" ? "give" : state.mode;
  $("#sort").options[0].textContent = state.mode === "give" ? "Local first" : "Nearest";
  document.querySelectorAll(".modes [data-mode]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.mode === shown)));
  const chip = $("#listChip");
  chip.hidden = !state.viewList;
  if (state.viewList) chip.innerHTML = `Showing: <b>${esc(state.viewList.name)}</b> <button class="link" id="clearListView" aria-label="Stop showing list">✕</button>`;
  $("#resultCount").textContent = `${list.length} spot${list.length === 1 ? "" : "s"}`;
  $("#list").innerHTML = giveIntro() + (list.length
    ? list.map(card).join("")
    : `<li class="empty">Nothing matches. Loosen a filter?</li>`) +
    `<li class="addshop"><button class="link" id="addShopLink">Missing a shop? Add it</button></li>`;
  const n = activeFilterCount();
  $("#filterCount").hidden = !n;
  $("#filterCount").textContent = n;
  $("#filterCount2").hidden = !n;
  $("#filterCount2").textContent = n;
  updateMapData(list);
}

$("#list").addEventListener("click", (e) => {
  const gm = e.target.closest("[data-gomode]");
  if (gm) { setMode(gm.dataset.gomode); $("#list").scrollTop = 0; return; }
  const gf = e.target.closest("[data-gf]");
  if (gf) { state.f[gf.dataset.gf] = !state.f[gf.dataset.gf]; saveFilters(); renderList(); return; }
  const sp = e.target.closest("[data-spot]");
  if (sp) { select(sp.dataset.spot, { fly: true }); return; }
  const flag = e.target.closest("[data-flag]");
  if (flag) { toggleFlag(flag.dataset.sid, flag.dataset.flag); return; }
  const add = e.target.closest("[data-crawl]");
  if (add) { toggleCrawl(add.dataset.crawl); return; }
  const li = e.target.closest(".card, .mini");
  if (li) select(li.dataset.id, { fly: true });
});

// ---------- New this month shelf ----------
const NEW_DAYS = 30;
function isNew(s) {
  return s.added && (Date.now() - new Date(s.added + "T12:00:00").getTime()) / 864e5 <= NEW_DAYS;
}
function newShelf(list) {
  const all = list.filter(isNew).sort((a, b) => b.added.localeCompare(a.added));
  if (!all.length) return "";
  // Donation-only drop-offs get one tile instead of a card each.
  const dropOnly = (s) => s.types.length === 1 && s.types[0] === "donation_center";
  const drops = all.filter(dropOnly), fresh = all.filter((s) => !dropOnly(s));
  const dropTile = drops.length ? `<button class="mini" data-drops style="--c:${ORGS.local_nonprofit?.color || "var(--teal)"}"><i></i><b>${drops.length} drop-offs</b><small>Donation centers · Give</small></button>` : "";
  return `<li class="shelfwrap"><h3>New this month <small>${fresh.length + (drops.length ? 1 : 0)}</small></h3><div class="shelf">${dropTile}${fresh.map((s) => `
    <button class="mini" data-id="${s.id}" style="--c:${colorOf(s)}"><i></i><b>${esc(s.name)}</b><small>${esc(TYPE_LABELS[s.types[0]] || "")} · ${esc(s.city)}</small></button>`).join("")}</div></li>`;
}

// ---------- first-visit welcome ----------
function openWelcome() {
  const dlg = $("#welcomeDlg");
  dlg.innerHTML = `<h2 class="hey">Hey, thrifter!</h2><p class="muted">What brings you here today?</p>
    <button class="big" data-pick="shop"><b>🛍️ Shop</b><span>Thrift, vintage and antiques near you</span></button>
    <button class="big" data-pick="give"><b>🎁 Give</b><span>Donate where it helps Nashville most</span></button>
    <p class="fine">Selling something? It's inside Give. <button class="link" data-pick="sell">Show resale shops</button></p>
    <button class="pill" data-loc>📍 Show distances from me</button>
    <p class="fine">Browse freely. Sign in with Google to save shops, review and post finds.</p>`;
  dlg.onclick = (e) => {
    if (e.target.closest("[data-loc]")) { locate(); e.target.closest("[data-loc]").textContent = "📍 Using your location"; return; }
    const b = e.target.closest("[data-pick]");
    if (!b && e.target !== dlg) return;
    if (b) setMode(b.dataset.pick);
    dlg.close();
  };
  dlg.addEventListener("close", () => localStorage.setItem("tl.welcomed", "1"), { once: true });
  dlg.showModal();
}

// ---------- map ----------
maplibregl.setWorkerUrl(workerUrl);
const map = new maplibregl.Map({
  container: "map",
  style: buildStyle(theme.map),
  center: [DOWNTOWN.lng, DOWNTOWN.lat],
  zoom: 9.2,
  attributionControl: { compact: true },
});
// ?view=lat,lng,zoom opens the map on a specific spot (shareable).
const view = new URLSearchParams(location.search).get("view")?.split(",").map(Number);
if (view?.length === 3 && view.every(Number.isFinite)) map.jumpTo({ center: [view[1], view[0]], zoom: view[2] });
map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
const mapReady = new Promise((r) => map.on("load", r));
// Start with the map credits folded into the (i) button; tap it to read them.
map.once("idle", () => document.querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show"));

const kindColor = ["match", ["get", "kind"], ...Object.entries({ ...KINDS, ...ORGS }).flatMap(([k, v]) => [k, v.color]), "#999"];

mapReady.then(() => {
  map.addSource("stores", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addSource("crawl", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addLayer({ id: "crawl-line", type: "line", source: "crawl", filter: ["==", ["geometry-type"], "LineString"],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": theme.route, "line-width": 3, "line-dasharray": [1, 2] } });
  const pinSize = ["interpolate", ["linear"], ["zoom"], 8, 0.36, 10, 0.5, 12, 0.75, 14, 0.95];
  map.addLayer({ id: "stores", type: "symbol", source: "stores",
    layout: { "icon-image": ["get", "img"], "icon-size": pinSize, "icon-anchor": "bottom",
      "icon-allow-overlap": true, "icon-ignore-placement": true, "symbol-sort-key": ["-", 0, ["get", "lat"]] } });
  map.addLayer({ id: "stores-sel", type: "symbol", source: "stores", filter: ["==", ["get", "id"], ""],
    layout: { "icon-image": ["get", "img"], "icon-size": ["interpolate", ["linear"], ["zoom"], 8, 0.6, 10, 0.75, 12, 1.0, 14, 1.25], "icon-anchor": "bottom",
      "icon-allow-overlap": true, "icon-ignore-placement": true } });
  map.addLayer({ id: "stores-label", type: "symbol", source: "stores", minzoom: 12.5,
    layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 12,
      "text-offset": [0, 0.4], "text-anchor": "top", "text-max-width": 9 },
    paint: { "text-color": theme.labelColor, "text-halo-color": theme.labelHalo, "text-halo-width": 2 } });
  map.addLayer({ id: "crawl-num", type: "symbol", source: "crawl", filter: ["==", ["geometry-type"], "Point"],
    layout: { "text-field": ["get", "n"], "text-font": ["Noto Sans Bold"], "text-size": 11,
      "text-allow-overlap": true, "text-offset": [0, -3.6] },
    paint: { "text-color": theme.labelHalo, "text-halo-color": theme.route, "text-halo-width": 3 } });

  map.on("click", "stores", (e) => select(e.features[0].properties.id, { scroll: true }));
  map.on("mouseenter", "stores", () => (map.getCanvas().style.cursor = "pointer"));
  map.on("mouseleave", "stores", () => (map.getCanvas().style.cursor = ""));
});

let lastPinMode = null;
async function updateMapData(list) {
  await mapReady;
  const pins = list.filter(hasPin).map((s) => {
    const icon = iconFor(s, state.mode), key = colorKey(s);
    return { s, icon, key, img: `pin-${key}-${icon}` };
  });
  await Promise.all([...new Map(pins.map((p) => [p.img, p])).values()]
    .map((p) => ensurePinImage(map, p.img, p.icon, colorOf(p.s), theme.pinStroke)));
  map.getSource("stores").setData({
    type: "FeatureCollection",
    features: pins.map(({ s, key, img }) => ({
      type: "Feature", geometry: { type: "Point", coordinates: [s.lng, s.lat] },
      properties: { id: s.id, name: s.name, kind: key, img, lat: s.lat },
    })),
  });
  map.setFilter("stores-sel", ["==", ["get", "id"], state.selected || ""]);
  if (lastPinMode !== state.mode) { lastPinMode = state.mode; dropIn(map, ["stores"]); }
}

async function updateCrawlLayer() {
  await mapReady;
  const stops = state.crawl.map((id) => state.byId[id]).filter((s) => s && hasPin(s));
  const o = crawlOrigin();
  const coords = [...(o ? [[o.lng, o.lat]] : []), ...stops.map((s) => [s.lng, s.lat])];
  map.getSource("crawl").setData({
    type: "FeatureCollection",
    features: [
      ...(coords.length > 1 ? [{ type: "Feature", geometry: { type: "LineString", coordinates: coords }, properties: {} }] : []),
      ...stops.map((s, i) => ({ type: "Feature", geometry: { type: "Point", coordinates: [s.lng, s.lat] }, properties: { n: String(i + 1) } })),
    ],
  });
}

function legend() {
  const html = Object.values(state.mode === "shop" ? KINDS : ORGS)
    .map((k) => `<span><i style="--c:${k.color}"></i>${k.label}</span>`).join("");
  $("#legend").innerHTML = html;
}

// ---------- selection & detail ----------
function select(id, { fly = false, scroll = false } = {}) {
  state.selected = id;
  const s = state.byId[id];
  document.querySelectorAll(".card.sel").forEach((el) => el.classList.remove("sel"));
  const el = document.querySelector(`.card[data-id="${id}"]`);
  el?.classList.add("sel");
  if (scroll) el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  if (fly && hasPin(s)) map.flyTo({ center: [s.lng, s.lat], zoom: Math.max(map.getZoom(), 13), speed: 1.4 });
  mapReady.then(() => { map.setFilter("stores-sel", ["==", ["get", "id"], id]); hop(map, "stores-sel"); });
  openDetail(s);
}

// Big labeled link to the shop's own site: "@handle" for Instagram, domain otherwise.
function siteLink(s) {
  if (!s.website) return "";
  let label = "Website", sub = "";
  try {
    const u = new URL(s.website);
    const host = u.hostname.replace(/^www\./, "");
    const handle = u.pathname.split("/").filter(Boolean)[0];
    if (host.includes("instagram.com") && handle) { label = `@${handle}`; sub = "Instagram"; }
    else if (host.includes("facebook.com")) { label = "Facebook page"; sub = "Facebook"; }
    else { label = host; sub = "Website"; }
  } catch { /* keep defaults */ }
  return `<a class="sitelink" href="${esc(s.website)}" target="_blank" rel="noopener"><small>${esc(sub)}</small><b>${esc(label)}</b><span aria-hidden="true">↗</span></a>`;
}

function closeDetail() {
  $("#detail").hidden = true;
  document.body.classList.remove("detail-open");
  state.selected = null;
  document.querySelectorAll(".card.sel").forEach((el) => el.classList.remove("sel"));
  mapReady.then(() => map.setFilter("stores-sel", ["==", ["get", "id"], ""]));
}

function scoreBars(r) {
  return db.SCORES.filter(([k]) => r[k] != null).map(([k, label]) =>
    `<div class="bar"><span>${label}</span><i style="--v:${(r[k] / 5) * 100}%"></i><b>${Number(r[k]).toFixed(1)}</b></div>`).join("");
}

async function openDetail(s) {
  const k = KINDS[s.kind];
  const st = openStatus(s.hours);
  const r = state.ratings[s.id];
  const inCrawl = state.crawl.includes(s.id);
  const fl = state.flags[s.id] || {};
  const unsure = s.uncertain_fields.filter((f) => !["lat", "lng", "types"].includes(f)).map((f) => ({ org_type: "who runs it", give: "donation details", sell: "selling details" })[f] || f);
  const d = $("#detail");
  d.hidden = false;
  document.body.classList.add("detail-open");
  d.scrollTop = 0;
  d.innerHTML = `
    <button class="back" data-act="close">← Back to list</button>
    <div class="hero" style="--c:${k.color}">
      <span class="kind">${esc(s.types.length === 1 && s.types[0] === "donation_center" ? "Donation drop-off" : k.label)}</span>
      <h2>${esc(s.name)}</h2>
      <p>${esc(s.types.map((t) => TYPE_LABELS[t] || pretty(t)).join(" · "))} · <b>${esc(s.price_level)}</b></p>
    </div>
    ${siteLink(s)}
    <div class="btnrow">
      <button class="pill${fl.favorite ? " on" : ""}" data-act="favorite">${fl.favorite ? "♥ Favorite" : "♡ Favorite"}</button>
      <a class="pill" href="${esc(directionsUrl(s))}" target="_blank" rel="noopener">Directions</a>
      <details class="more"><summary class="pill" aria-label="More actions">⋯</summary><div class="menu">
        <button data-act="visited">✓ ${fl.visited ? "Visited" : "Been here?"}</button>
        <button data-act="addlist">+ Add to a list</button>
        <button data-act="crawl">${inCrawl ? "Remove from crawl" : "+ Add to crawl"}</button>
        <button data-act="share">Share</button>
      </div></details>
      ${fl.visited || inCrawl ? `<span class="fine">${[fl.visited && "✓ Visited", inCrawl && "In your crawl"].filter(Boolean).join(" · ")}</span>` : ""}
    </div>
    <dl class="facts">
      <dt>Address</dt><dd>${esc(s.address)}, ${esc(s.city)}, ${esc(s.state)} ${esc(s.zip)}${hasPin(s) ? ` · ${dist(s).toFixed(1)} mi${state.origin ? "" : " from downtown"}` : " · <i>map pin pending</i>"}</dd>
      <dt>Hours</dt><dd>${s.hours ? esc(s.hours) : "<i>Unknown, call ahead</i>"}${st.open != null ? ` <span class="${st.open ? "open" : "closed"}">${esc(st.label)}</span>` : ""}</dd>
      ${s.phone ? `<dt>Phone</dt><dd><a href="tel:${esc(s.phone.replace(/[^\d+]/g, ""))}">${esc(s.phone)}</a></dd>` : ""}
      ${s.categories.length ? `<dt>Good for</dt><dd class="chips">${s.categories.map((c) => `<span>${esc(pretty(c))}</span>`).join("")}</dd>` : ""}
      ${s.tags.length ? `<dt>Tags</dt><dd class="chips">${s.tags.map((t) => `<span class="tag">${esc(TAG_LABELS[t] || pretty(t))}</span>`).join("")}</dd>` : ""}
      ${s.notes ? `<dt>Note</dt><dd>${esc(s.notes)}</dd>` : ""}
    </dl>
    ${unsure.length ? `<p class="fine">Not yet verified: ${esc(unsure.join(", "))}. ${checked(s)}</p>` : `<p class="fine">${checked(s)}</p>`}
    ${s.org_type ? `<div class="who"><span class="org" style="--c:${ORGS[s.org_type].color}">${esc(ORGS[s.org_type].label)}</span> <span>${esc(s.org_note || "")}</span></div>` : ""}
    ${s.give ? `<section class="gs"><h3>Donate here</h3>
      <div class="chips">${s.give.accepts.map((a) => `<span>${esc(pretty(a))}</span>`).join("")}</div>
      <dl class="facts small"><dt>Pickup</dt><dd>${yesNo(s.give.pickup)}</dd><dt>Tax receipt</dt><dd>${yesNo(s.give.receipt)}</dd></dl>
      ${s.give.notes ? `<p class="fine">${esc(s.give.notes)}</p>` : ""}
      ${needsOf(s) ? `<h4>🔥 Most needed now</h4><ul class="needlist">${needsOf(s).items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>
        ${needsOf(s).not ? `<p class="fine">${esc(needsOf(s).not)}</p>` : ""}
        <p class="fine">From <a href="${esc(needsOf(s).source)}" target="_blank" rel="noopener">their posted needs list</a>, checked ${esc(needsOf(s).checked)}.</p>` : ""}</section>` : ""}
    ${s.sell ? `<section class="gs"><h3>Sell here</h3>
      <p><b>${s.sell.pays === "consignment" ? "Consignment: paid when it sells" : "Pays cash or store credit"}</b></p>
      <div class="chips">${s.sell.buys.map((a) => `<span>${esc(pretty(a))}</span>`).join("")}</div>
      ${s.sell.notes ? `<p class="fine">${esc(s.sell.notes)}</p>` : ""}</section>` : ""}
    <section class="ratings">
      <h3>Ratings</h3>
      ${r ? `<p class="big">${stars(r.overall)} <b>${Number(r.overall).toFixed(1)}</b> <span>${r.review_count} review${r.review_count === 1 ? "" : "s"}</span></p>${scoreBars(r)}`
        : `<p class="muted">No reviews yet. Be the first.</p>`}
    </section>
    <section id="mine"></section>
    <section id="shopFinds"></section>
    <section id="reviews"></section>
    <p><button class="link" data-act="report">Something wrong? Report it</button></p>`;
  renderShopFinds(s);
  await renderSocial(s);
}

$("#detail").addEventListener("click", (e) => {
  const act = e.target.closest("[data-act]")?.dataset.act;
  const s = state.byId[state.selected];
  if (!act || !s) return;
  if (act === "close") closeDetail();
  if (act === "crawl") { toggleCrawl(s.id); openDetail(s); }
  if (act === "report") openRequest("fix", s);
  if (act === "signin") openAccount();
  if (act === "favorite" || act === "visited") toggleFlag(s.id, act).then(() => openDetail(s));
  if (act === "addlist") openAddToList(s);
  if (act === "share") shareShop(s);
  if (act === "postfind") openPostFind(s.id);
});

// Share link goes to a tiny page with a preview card (built by scripts/sharePages.js).
function shareShop(s) {
  const url = `${location.origin}${import.meta.env.BASE_URL}s/${s.slug}/`;
  if (navigator.share) navigator.share({ title: s.name, url }).catch(() => {});
  else navigator.clipboard?.writeText(url).then(() => toast("Link copied"));
}

async function renderSocial(s) {
  const mine = $("#mine"), rev = $("#reviews");
  if (!db.sb) {
    rev.innerHTML = `<p class="muted">Reviews, photos and notes switch on once the database is connected.</p>`;
    return;
  }
  if (!state.user) {
    mine.innerHTML = `<p class="muted"><button class="link" data-act="signin">Sign in</button> to review, add photos, or keep private notes.</p>`;
  }
  let reviews = [];
  try { reviews = await db.getReviews(s.id); } catch (e) { console.warn(e); }
  if (state.selected !== s.id) return;
  const myReview = state.user && reviews.find((r) => r.user_id === state.user.id);
  if (state.user) {
    const note = await db.getNote(s.id);
    if (state.selected !== s.id) return;
    mine.innerHTML = noteForm(note) + reviewForm(myReview);
    wireForms(s, myReview);
  }
  rev.innerHTML = reviews.length ? `<h3>Reviews</h3>` + reviews.map(reviewHtml).join("") : "";
}

function reviewHtml(r) {
  const scores = db.SCORES.filter(([k]) => k !== "overall" && r[k]).map(([k, l]) => `${l} ${r[k]}`).join(" · ");
  return `<article class="review">
    <header><b>${esc(r.profiles?.display_name || "Someone")}</b> <span class="stars">${stars(r.overall)}</span>
      <time>${new Date(r.created_at).toLocaleDateString()}</time></header>
    ${scores ? `<p class="scores">${esc(scores)}</p>` : ""}
    ${r.body ? `<p>${esc(r.body)}</p>` : ""}
    ${r.photo_paths.length ? `<div class="photos">${r.photo_paths.map((p) => `<a href="${esc(db.photoUrl(p))}" target="_blank" rel="noopener"><img loading="lazy" src="${esc(db.photoUrl(p))}" alt="Photo from review"></a>`).join("")}</div>` : ""}
  </article>`;
}

function noteForm(note) {
  return `<details class="box" ${note ? "open" : ""}><summary>My private note</summary>
    <textarea id="note" rows="3" maxlength="4000" placeholder="Only you can see this. Best racks, parking tips, the guy with the records…">${esc(note)}</textarea>
    <p class="fine" id="noteStatus"></p></details>`;
}

function scorePicker(key, label, val, required) {
  return `<fieldset class="picker"><legend>${label}${required ? "" : " <i>(optional)</i>"}</legend>
    ${[1, 2, 3, 4, 5].map((n) => `<label><input type="radio" name="${key}" value="${n}" ${val === n ? "checked" : ""} ${required ? "required" : ""}><span>${n}</span></label>`).join("")}
  </fieldset>`;
}

function reviewForm(r) {
  return `<details class="box"><summary>${r ? "Edit my review" : "Write a review"}</summary>
    <form id="reviewForm">
      ${db.SCORES.map(([k, l]) => scorePicker(k, l + (k === "prices" ? " (5 = steals)" : ""), r?.[k], k === "overall")).join("")}
      <textarea name="body" rows="4" maxlength="2000" placeholder="What did you find? How were the racks?">${esc(r?.body || "")}</textarea>
      <label class="file">Photos (up to 4) <input type="file" name="photos" accept="image/*" multiple></label>
      ${r?.photo_paths?.length ? `<p class="fine">New photos replace your current ${r.photo_paths.length}.</p>` : ""}
      <div class="btnrow"><button class="pill" type="submit">${r ? "Update" : "Post"} review</button>
      ${r ? `<button class="link danger" type="button" id="delReview">Delete</button>` : ""}</div>
    </form></details>`;
}

function wireForms(s, myReview) {
  const note = $("#note");
  let t;
  note.addEventListener("input", () => {
    clearTimeout(t);
    $("#noteStatus").textContent = "…";
    t = setTimeout(async () => {
      try { await db.saveNote(state.user.id, s.id, note.value); $("#noteStatus").textContent = "Saved"; }
      catch (err) { $("#noteStatus").textContent = `Couldn't save: ${err.message || err}`; }
    }, 700);
  });
  $("#reviewForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const btn = e.target.querySelector("button[type=submit]");
    btn.disabled = true;
    btn.textContent = "Saving…";
    try {
      const files = fd.getAll("photos").filter((f) => f.size);
      const photo_paths = files.length ? await db.uploadPhotos(state.user.id, files) : myReview?.photo_paths || [];
      const review = { store_id: s.id, user_id: state.user.id, body: fd.get("body").trim() || null, photo_paths };
      db.SCORES.forEach(([k]) => (review[k] = fd.get(k) ? +fd.get(k) : null));
      await db.saveReview(review);
      state.ratings = await db.getRatings();
      toast("Review posted");
      renderList();
      openDetail(s);
    } catch (err) {
      console.error(err);
      toast(`Couldn't save review: ${err.message || err}`);
      btn.disabled = false;
      btn.textContent = "Try again";
    }
  });
  $("#delReview")?.addEventListener("click", async () => {
    if (!confirm("Delete your review?")) return;
    await db.deleteReview(myReview.id);
    state.ratings = await db.getRatings();
    renderList();
    openDetail(s);
  });
}

// ---------- filters dialog ----------
function chipGroup(name, options, selected) {
  return options.map(([v, l]) => `<label class="chip"><input type="checkbox" name="${name}" value="${esc(v)}" ${selected.includes(v) ? "checked" : ""}><span>${esc(l)}</span></label>`).join("");
}

function openFilters() {
  const f = state.f;
  const dlg = $("#filtersDlg");
  dlg.innerHTML = `<form method="dialog" id="ff">
    <header><h2>Filters</h2><button class="link" type="button" id="clearF">Clear all</button></header>
    ${state.mode !== "shop" ? `<label class="switch sellsw"><input type="checkbox" name="selling" ${state.mode === "sell" ? "checked" : ""}> 💵 Selling instead <i>(show shops that pay cash or credit)</i></label>` : ""}
    <h4>Key</h4><div class="keyrow">${Object.values(state.mode === "shop" ? KINDS : ORGS).map((k) => `<span><i style="--c:${k.color}"></i>${esc(k.label)}</span>`).join("")}</div>
    <h4>Kind of shop</h4><div class="chips">${chipGroup("types", Object.entries(TYPE_FILTERS).map(([k, v]) => [k, v.label]), f.types)}</div>
    <h4>Price</h4><div class="chips">${chipGroup("prices", [["$", "$ cheap"], ["$$", "$$ mid"], ["$$$", "$$$ boutique"]], f.prices)}</div>
    <h4>Looking for</h4><div class="chips">${chipGroup("cats", topCategories(state.stores).filter((c) => c !== "kids").map((c) => [c, pretty(c)]), f.cats)}</div>
    <h4>Tags</h4><div class="chips">${chipGroup("tags", topTags(state.stores).filter((t) => t !== "charity").map((t) => [t, TAG_LABELS[t] || pretty(t)]), f.tags)}</div>
    <h4>Who runs it</h4><div class="chips">${chipGroup("orgs", Object.entries(ORGS).map(([k, v]) => [k, v.label]), f.orgs)}</div>
    <label class="switch"><input type="checkbox" name="deals" ${f.deals ? "checked" : ""}> Deals <i>(half-price days, by the pound, free)</i></label>
    <h4>Rating</h4><div class="chips">${[[0, "Any"], [3, "3★+"], [4, "4★+"], [4.5, "4.5★+"]].map(([v, l]) => `<label class="chip"><input type="radio" name="minRating" value="${v}" ${f.minRating == v ? "checked" : ""}><span>${l}</span></label>`).join("")}</div>
    <label class="switch"><input type="checkbox" name="openNow" ${f.openNow ? "checked" : ""}> Open now <i>(only shops with known hours)</i></label>
    ${state.user ? `<label class="switch"><input type="checkbox" name="favOnly" ${f.favOnly ? "checked" : ""}> Only my favorites ♥</label>` : ""}
    <footer><button class="pill" value="ok">Show results</button></footer>
  </form>`;
  const apply = () => {
    const fd = new FormData($("#ff"));
    if (state.mode !== "shop" && fd.has("selling") !== (state.mode === "sell")) { setMode(fd.has("selling") ? "sell" : "give"); openFilters(); return; }
    Object.assign(state.f, {
      types: fd.getAll("types"), prices: fd.getAll("prices"), cats: fd.getAll("cats"), tags: fd.getAll("tags"),
      minRating: +fd.get("minRating") || 0, openNow: fd.has("openNow"), favOnly: fd.has("favOnly"),
      orgs: fd.getAll("orgs"), deals: fd.has("deals"),
    });
    saveFilters();
    renderList();
  };
  $("#ff").addEventListener("change", apply);
  $("#clearF").addEventListener("click", () => {
    Object.assign(state.f, { types: [], prices: [], cats: [], tags: [], orgs: [], minRating: 0, openNow: false, favOnly: false, deals: false, needed: false, pickup: false, receipt: false });
    saveFilters();
    renderList();
    openFilters();
  });
  if (!dlg.open) dlg.showModal();
}

// ---------- crawl ----------
function toggleCrawl(id) {
  const i = state.crawl.indexOf(id);
  if (i >= 0) state.crawl.splice(i, 1);
  else {
    if (!hasPin(state.byId[id])) { toast("This shop has no map pin yet"); return; }
    if (state.crawl.length >= MAX_STOPS) { toast(`Crawls max out at ${MAX_STOPS} stops (Google Maps limit)`); return; }
    state.crawl.push(id);
    toast(`Added to crawl (${state.crawl.length})`, { label: "View", run: openCrawl });
  }
  saveCrawl();
  renderCrawlCount();
  renderList();
  updateCrawlLayer();
  if ($("#crawlDlg").open) openCrawl();
}

function renderCrawlCount() {
  if (!state.crawl.length) renderCrawlBanner();
  $("#crawlCount").hidden = !state.crawl.length;
  $("#crawlCount").textContent = state.crawl.length;
  $("#crawlCount2").hidden = !state.crawl.length;
  $("#crawlCount2").textContent = state.crawl.length;
}

// Crawl screens: chooser (Custom / Generate) -> step-by-step questions -> result with timing.
const WANTS = [["clothing", "Clothing"], ["denim", "Denim"], ["western", "Western & boots"], ["records", "Records"],
  ["furniture", "Furniture"], ["home", "Home & decor"], ["books", "Books"], ["designer", "Designer"], ["kids", "Kids"],
  ["antiques", "Antiques"], ["curated", "Curated picks"], ["half_price_days", "Half-price days"]];
const loadMeta = () => JSON.parse(localStorage.getItem("tl.crawlMeta") || "{}");
const saveMeta = () => localStorage.setItem("tl.crawlMeta", JSON.stringify(state.crawlMeta));
state.crawlMeta = loadMeta();
let wiz = null; // in-progress generator answers

function defaultStart() {
  const { min } = nashvilleNow();
  const m = Math.min(Math.max(Math.ceil(min / 15) * 15, 9 * 60), 17 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
// "HH:MM" today in Nashville -> Date
function startDate(hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return new Date(Date.now() + (h * 60 + m - nashvilleNow().min) * 60000);
}
const clock = (d) => d.toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" });
function crawlOrigin() {
  const key = state.crawlMeta.start;
  if (key && key !== "me") return START_POINTS[key];
  return state.origin;
}

function openCrawl() {
  if (!state.crawl.length && !wiz) return openCrawlChooser();
  if (wiz) return openWizard();
  if (state.crawlMeta.shared && state.crawl.length) return openCrawlRoute();
  openCrawlResult();
}

function openCrawlChooser() {
  const dlg = $("#crawlDlg");
  dlg.innerHTML = `<form method="dialog">
    <header><h2>Create a crawl</h2><button class="link" value="x">Close</button></header>
    <button type="button" class="big" id="goCustom"><b>Custom</b><span>Pick shops yourself. We'll order the route and check hours.</span></button>
    <button type="button" class="big" id="goGen"><b>Generate</b><span>Answer 6 quick questions and get a ready-made crawl.</span></button>
  </form>`;
  $("#goCustom").addEventListener("click", () => {
    state.crawlMeta = { mode: "custom", startTime: defaultStart() }; saveMeta();
    dlg.close();
    toast("Tap + on shops to add stops");
  });
  $("#goGen").addEventListener("click", () => {
    wiz = { step: 0, start: state.origin ? "me" : "downtown", kinds: [], wants: [], prices: [], minutes: 150, stops: "4-5", ...(state.crawlMeta.answers || {}) };
    wiz.step = 0;
    openWizard();
  });
  if (!dlg.open) dlg.showModal();
}

const STEPS = [
  { key: "start", title: "Where are you starting?", single: true, opts: () => Object.entries(START_POINTS).map(([k, v]) => [k, v.label, ""]) },
  { key: "kinds", title: "What are we hunting?", note: "Pick any. We'll mix them.", opts: () => Object.entries(KIND_CHOICES).map(([k, v]) => [k, v.label, v.sub]) },
  { key: "wants", title: "Looking for anything?", note: "Optional. We'll favor shops that match.", opts: () => WANTS.map(([k, l]) => [k, l, ""]), chips: true, optional: true },
  { key: "prices", title: "Price range?", note: "Pick any.", opts: () => [["$", "$", "Cheap thrills"], ["$$", "$$", "Mid, curated resale"], ["$$$", "$$$", "Boutique vintage"]] },
  { key: "minutes", title: "How long do you have?", single: true, opts: () => Object.entries(TIME_CHOICES).map(([k, l]) => [k, l, k === "420" ? "Up to ~7 hours" : ""]) },
  { key: "stops", title: "How many stops?", single: true, opts: () => Object.keys(STOP_CHOICES).map((k) => [k, `${k.replace("-", "–")} shops`, ""]) },
];

function openWizard() {
  const dlg = $("#crawlDlg");
  const st = STEPS[wiz.step];
  const val = wiz[st.key];
  const on = (k) => (st.single ? String(val) === String(k) : val.includes(k));
  const last = wiz.step === STEPS.length - 1;
  dlg.innerHTML = `<form method="dialog" class="wiz">
    <div class="wiztop"><button type="button" class="link" id="wizBack">← ${wiz.step ? "Back" : "Cancel"}</button>
      <span class="dots">${STEPS.map((_, i) => `<i class="${i <= wiz.step ? "on" : ""}"></i>`).join("")}</span><span>${wiz.step + 1} of ${STEPS.length}</span></div>
    <h2>${st.title}</h2>${st.note ? `<p class="fine">${st.note}</p>` : ""}
    <div class="${st.chips ? "chips" : "bigs"}">${st.opts().map(([k, l, sub]) => st.chips
      ? `<label class="chip"><input type="checkbox" data-k="${esc(k)}" ${on(k) ? "checked" : ""}><span>${esc(l)}</span></label>`
      : `<button type="button" class="big${on(k) ? " on" : ""}" data-k="${esc(k)}"><b>${esc(l)}</b>${sub ? `<span>${esc(sub)}</span>` : ""}</button>`).join("")}</div>
    ${st.single ? "" : `<button type="button" class="pill go" id="wizNext">${last ? "Generate my crawl" : (st.optional && !val.length ? "Skip" : "Next")}</button>`}
  </form>`;
  const next = () => { if (last) runGenerator(); else { wiz.step++; openWizard(); } };
  $("#wizBack").addEventListener("click", () => { if (wiz.step) { wiz.step--; openWizard(); } else { wiz = null; openCrawl(); } });
  dlg.querySelectorAll("button[data-k]").forEach((b) => b.addEventListener("click", () => {
    const k = b.dataset.k;
    if (st.single) {
      wiz[st.key] = st.key === "minutes" ? +k : k;
      if (k === "me" && !state.origin) { locate().then(next); return; }
      next();
    } else {
      wiz[st.key] = on(k) ? val.filter((x) => x !== k) : [...val, k];
      openWizard();
    }
  }));
  dlg.querySelectorAll("input[data-k]").forEach((c) => c.addEventListener("change", () => {
    wiz[st.key] = c.checked ? [...wiz[st.key], c.dataset.k] : wiz[st.key].filter((x) => x !== c.dataset.k);
    $("#wizNext").textContent = last ? "Generate my crawl" : (st.optional && !wiz[st.key].length ? "Skip" : "Next");
  }));
  $("#wizNext")?.addEventListener("click", () => {
    if (!st.optional && !wiz[st.key].length && st.key === "kinds") { toast("Pick at least one"); return; }
    next();
  });
  if (!dlg.open) dlg.showModal();
}

function runGenerator(avoid = []) {
  const answers = { ...wiz };
  delete answers.step;
  const origin = answers.start === "me" ? state.origin || START_POINTS.downtown : START_POINTS[answers.start];
  const startTime = state.crawlMeta.startTime || defaultStart();
  const out = generateCrawl(state.stores, {
    origin, kinds: answers.kinds, wants: answers.wants, prices: answers.prices,
    minutes: answers.minutes, stops: STOP_CHOICES[answers.stops],
  }, { start: startDate(startTime), ratings: state.ratings, avoid });
  if (!out.ids.length) { toast(out.reason); return; }
  wiz = null;
  const kindName = answers.kinds.length === 1 ? KIND_CHOICES[answers.kinds[0]].label.split(" ")[0] : "Thrift";
  state.crawl = out.ids;
  state.crawlMeta = { mode: "generated", answers, start: answers.start, startTime,
    name: `${kindName} crawl from ${START_POINTS[answers.start].label.replace("📍 ", "")}` };
  saveCrawl(); saveMeta(); renderCrawlCount(); renderList(); updateCrawlLayer();
  if (out.reason) toast(out.reason);
  openCrawlResult();
}

function openCrawlResult() {
  const dlg = $("#crawlDlg");
  const meta = state.crawlMeta;
  meta.startTime ||= defaultStart();
  const stops = state.crawl.map((id) => state.byId[id]).filter(Boolean);
  const origin = crawlOrigin();
  const sch = schedule(stops, origin, startDate(meta.startTime));
  const miles = routeMiles(stops, origin) * 1.3;
  const hrs = sch.minutes >= 60 ? `${Math.floor(sch.minutes / 60)} hr ${sch.minutes % 60 ? `${sch.minutes % 60} min` : ""}` : `${sch.minutes} min`;
  const badge = (x) => x.status.open === true ? `<span class="okb">Open</span>`
    : x.status.open === false ? `<span class="warnb">${esc(x.status.label === "Closed now" ? "Closed then" : x.status.label)}</span>`
    : `<span class="unkb">Hours?</span>`;
  dlg.innerHTML = `<form method="dialog">
    <header><h2>${esc(meta.name || "Your crawl")}</h2><button class="link" value="x">Close</button></header>
    <div class="crawltop"><label>Start <input type="time" id="startTime" value="${meta.startTime}" step="900"></label>
      <span>~${hrs.trim()} · ${Math.round(miles)} mi${origin ? "" : " · from stop 1"}</span></div>
    <ol class="stops">${sch.stops.map((x, i) => `<li><span class="num">${i + 1}</span><div><b>${esc(x.s.name)}</b>
      <small>arrive ${clock(x.arrive)} · stay ${x.stay} min</small></div>${badge(x)}
      <span class="ord"><button type="button" data-up="${i}" ${i ? "" : "disabled"} aria-label="Move up">↑</button><button type="button" data-rm="${x.s.id}" aria-label="Remove">✕</button></span></li>`).join("")}</ol>
    <p class="fine">Times are estimates (about 30 mph between shops). Shops with unknown hours say "Hours?": call ahead.</p>
    <div class="btnrow">
      <a class="pill go" href="${esc(googleMapsUrl(stops, meta.start && meta.start !== "me" ? origin : null))}" target="_blank" rel="noopener">Open in Google Maps</a>
      <button class="pill" type="button" id="saveCrawlList">Save as list</button>
      <button class="pill" type="button" id="postCrawl">Post to profile</button>
    </div>
    <div class="btnrow">
      ${meta.mode === "generated" ? `<button class="pill ghost" type="button" id="regen">↻ Regenerate</button><button class="pill ghost" type="button" id="editAns">Edit answers</button>` : ""}
      <button class="pill ghost" type="button" id="opt">Shortest order</button>
      <button class="pill ghost" type="button" id="share">Share</button>
    </div>
    <p><button class="link danger" type="button" id="clearCrawl">Start a new crawl</button></p>
  </form>`;
  $("#startTime").addEventListener("change", (e) => { if (e.target.value) { meta.startTime = e.target.value; saveMeta(); openCrawlResult(); } });
  dlg.querySelectorAll("[data-rm]").forEach((b) => b.addEventListener("click", () => toggleCrawl(b.dataset.rm)));
  dlg.querySelectorAll("[data-up]").forEach((b) => b.addEventListener("click", () => {
    const i = +b.dataset.up;
    [state.crawl[i - 1], state.crawl[i]] = [state.crawl[i], state.crawl[i - 1]];
    saveCrawl(); updateCrawlLayer(); openCrawlResult();
  }));
  $("#opt").addEventListener("click", () => {
    state.crawl = optimizeOrder(stops, origin).map((s) => s.id);
    saveCrawl(); updateCrawlLayer(); openCrawlResult();
    toast("Reordered for the shortest drive");
  });
  $("#regen")?.addEventListener("click", () => { wiz = { ...meta.answers, step: STEPS.length - 1 }; runGenerator(state.crawl.slice()); });
  $("#editAns")?.addEventListener("click", () => { wiz = { ...meta.answers, step: 0 }; openWizard(); });
  $("#saveCrawlList").addEventListener("click", async () => {
    if (needSignIn()) return;
    try {
      const l = await db.createList(meta.name || `Crawl ${new Date().toLocaleDateString()}`);
      for (const id of state.crawl) await db.setListItem(l.id, id, true);
      l.items = state.crawl.slice();
      state.lists.push(l);
      toast(`Saved to Lists as "${l.name}"`);
    } catch (err) { toast(`Couldn't save: ${err.message || err}`); }
  });
  $("#postCrawl").addEventListener("click", () => { if (!needSignIn()) postMyCrawl(); });
  $("#share").addEventListener("click", async () => {
    const url = `${location.origin}${location.pathname}?crawl=${state.crawl.join(",")}`;
    if (navigator.share) navigator.share({ title: meta.name || "Thrift crawl", url }).catch(() => {});
    else { await navigator.clipboard.writeText(url); toast("Link copied"); }
  });
  $("#clearCrawl").addEventListener("click", () => {
    state.crawl = []; state.crawlMeta = {}; saveCrawl(); saveMeta(); renderCrawlCount(); renderList(); updateCrawlLayer(); openCrawlChooser();
  });
  if (!dlg.open) dlg.showModal();
  fitCrawl(stops, origin);
}

function fitCrawl(stops, origin) {
  const b = new maplibregl.LngLatBounds();
  stops.filter(hasPin).forEach((s) => b.extend([s.lng, s.lat]));
  if (origin) b.extend([origin.lng, origin.lat]);
  if (!b.isEmpty()) map.fitBounds(b, { padding: 60, maxZoom: 13 });
}

// A sealed envelope that opens to the note carried in the link. Resolves when it is closed.
// With `start`, a cover with a Start button comes first and hides the app until it is pressed.
function openNote(note, { start = false } = {}) {
  const dlg = $("#noteDlg");
  if (start) {
    dlg.innerHTML = `<div class="opened cover"><h1 class="logo">ThriftList <span>Nashville</span></h1><button type="button" class="pill go">Start</button></div>`;
    dlg.querySelector(".go").addEventListener("click", () => sealed(dlg, note));
    dlg.addEventListener("cancel", (e) => { if (!dlg.querySelector(".letter")) e.preventDefault(); });
  } else sealed(dlg, note);
  dlg.showModal();
  return new Promise((done) => dlg.addEventListener("close", done, { once: true }));
}

function sealed(dlg, note) {
  dlg.innerHTML = `<button type="button" class="envelope"><span class="env" aria-hidden="true"><i class="flap"></i><i class="seal">♥</i></span>
    <b>Something for you</b><span>Tap to open</span></button>`;
  dlg.querySelector(".envelope").addEventListener("click", () => {
    dlg.innerHTML = `<div class="opened"><div class="letter"><h2>${esc(note.title)}</h2>${note.body ? `<p>${esc(note.body)}</p>` : ""}
      <button type="button" class="pill go">Let's go</button></div></div>`;
    const go = dlg.querySelector(".go");
    go.addEventListener("click", () => dlg.close());
    go.focus({ preventScroll: true, focusVisible: false });
    confetti(dlg);
  });
}

// Points to a crawl that came with a note. It waits until it is tapped, then stays for the rest of that day.
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
function renderCrawlBanner() {
  const el = $("#crawlBanner");
  const when = localStorage.getItem("tl.crawlBanner");
  const show = state.crawl.length > 0 && (when === "new" || when === today());
  el.hidden = !show;
  document.body.classList.toggle("has-banner", show);
  if (!show) return;
  const n = state.crawl.length;
  el.innerHTML = `<span class="cbic" aria-hidden="true">🚗</span><span class="cbtx"><b>Today: a thrift crawl</b><small>${n} stop${n === 1 ? "" : "s"}, mapped and ready</small></span><span class="cbgo">Open</span>`;
}
$("#crawlBanner").addEventListener("click", () => {
  localStorage.setItem("tl.crawlBanner", today());
  openCrawl();
});

// What someone sees when they open a shared crawl link: the stops in order, no clock times.
function openCrawlRoute() {
  const dlg = $("#crawlDlg");
  const stops = state.crawl.map((id) => state.byId[id]).filter(Boolean);
  dlg.innerHTML = `<form method="dialog">
    <header><h2>${esc(state.crawlMeta.name || "Your crawl")}</h2><button class="link" value="x">Close</button></header>
    <ol class="stops route">${stops.map((s, i) => `<li><span class="num">${i + 1}</span>
      <button type="button" data-stop="${esc(s.id)}"><b>${esc(s.name)}</b><small>${esc(s.address)}, ${esc(s.city)}</small>
        ${s.good_for ? `<span>${esc(s.good_for)}</span>` : ""}${s.deal ? `<em>${esc(s.deal)}</em>` : ""}${s.seasonal_tip ? `<em class="tip">🎄 ${esc(s.seasonal_tip)}</em>` : ""}</button></li>`).join("")}</ol>
    <a class="pill go" href="${esc(googleMapsUrl(stops, null))}" target="_blank" rel="noopener">Open route in Google Maps</a>
    <p><button class="link" type="button" id="editRoute">Edit this crawl</button></p>
  </form>`;
  dlg.querySelectorAll("[data-stop]").forEach((b) => b.addEventListener("click", () => {
    dlg.close();
    select(b.dataset.stop, { fly: true, scroll: true });
  }));
  $("#editRoute").addEventListener("click", () => { state.crawlMeta.shared = false; saveMeta(); openCrawlResult(); });
  if (!dlg.open) dlg.showModal();
  fitCrawl(stops, null);
}

// ---------- favorites, visited, lists ----------
function needSignIn() {
  if (state.user) return false;
  toast("Sign in with Google to save shops");
  openAccount();
  return true;
}

async function toggleFlag(id, flag) {
  if (needSignIn()) return;
  const cur = { favorite: false, visited: false, ...state.flags[id] };
  cur[flag] = !cur[flag];
  state.flags[id] = cur;
  renderList();
  if (cur[flag]) {
    document.querySelector(`.card[data-id="${id}"] [data-flag="${flag}"]`)?.classList.add("pop");
    if (flag === "visited" && state.crawl.length > 1 && state.crawl.includes(id) && state.crawl.every((sid) => state.flags[sid]?.visited)) {
      confetti(); toast("Crawl complete! 🎉");
    }
  }
  try { await db.setFlags(state.user.id, id, cur); }
  catch (err) { cur[flag] = !cur[flag]; renderList(); toast(`Couldn't save: ${err.message || err}`); }
}

const listUrl = (id) => `${location.origin}${location.pathname}?list=${id}`;
const builtIn = (key) => ({
  id: key, builtIn: true, name: key === "favorite" ? "♥ Favorites" : "✓ Visited",
  items: Object.entries(state.flags).filter(([, f]) => f[key]).map(([sid]) => sid),
});

function showListOnMap(l) {
  state.viewList = { id: l.id, name: l.name, items: l.items.slice() };
  $("#listsDlg").close();
  closeDetail();
  renderList();
  const b = new maplibregl.LngLatBounds();
  l.items.map((sid) => state.byId[sid]).filter((x) => x && hasPin(x)).forEach((x) => b.extend([x.lng, x.lat]));
  if (!b.isEmpty()) map.fitBounds(b, { padding: 60, maxZoom: 13 });
}

function storeRows(items, removable) {
  const rows = items.map((sid) => state.byId[sid]).filter(Boolean);
  if (!rows.length) return `<p class="muted">No shops yet. Use <b>+ List</b> on a shop to add it.</p>`;
  return `<ol class="stops">${rows.map((x) => `<li><span class="dot" style="--c:${KINDS[x.kind].color}"></span><div><b>${esc(x.name)}</b><small>${esc(x.city)} · ${esc(x.price_level)}</small></div>
    ${removable ? `<span class="ord"><button type="button" data-rmitem="${x.id}" aria-label="Remove">✕</button></span>` : ""}</li>`).join("")}</ol>`;
}

function crawlCard() {
  const n = state.crawl.length;
  return `<button type="button" class="crawlcard" data-x="crawl"><span class="ccic" aria-hidden="true">🚗</span>
    <span><b>${n ? `${esc(state.crawlMeta?.name || "Your crawl")} · ${n} stop${n === 1 ? "" : "s"}` : "Plan a thrift crawl"}</b>
    <small>${n ? "Route, arrival times and hours check" : "Pick shops or answer 6 quick questions"}</small></span><span aria-hidden="true">›</span></button>`;
}
const listsExtras = () => crawlCard() + newShelf(state.stores).replace(/^<li class="shelfwrap">/, '<div class="shelfwrap">').replace(/<\/li>$/, "</div>");

async function openLists() {
  const dlg = $("#listsDlg");
  dlg.onclick = (e) => {
    if (e.target.closest('[data-x="crawl"]')) { e.preventDefault(); dlg.close(); openCrawl(); return; }
    if (e.target.closest("[data-drops]")) {
      e.preventDefault(); dlg.close(); setTab("explore"); setMode("give");
      $("#q").value = "donation"; state.f.q = "donation"; renderList(); return;
    }
    const m = e.target.closest(".mini[data-id]");
    if (m) { e.preventDefault(); dlg.close(); setTab("explore"); select(m.dataset.id, { fly: true }); return; }
    const g = e.target.closest("[data-guide]");
    if (g) { e.preventDefault(); openGuide(g.dataset.guide); return; }
    if (e.target === dlg) dlg.close();
  };
  if (!db.sb) {
    dlg.innerHTML = `<form method="dialog"><header><h2>Lists</h2><button class="link" value="x">Close</button></header>${listsExtras()}${guidesGrid()}</form>`;
    if (!dlg.open) dlg.showModal();
    return;
  }
  if (!state.user) {
    dlg.innerHTML = `<form method="dialog"><header><h2>Lists</h2><button class="link" value="x">Close</button></header>
      ${listsExtras()}
      <p class="muted">Sign in to favorite shops, check off where you've been, and make lists you can share.</p>
      <button class="pill" type="button" id="listsSignin">Sign in</button>${guidesGrid()}</form>`;
    $("#listsSignin").addEventListener("click", () => { dlg.close(); openAccount(); });
  } else {
    const fav = builtIn("favorite"), vis = builtIn("visited");
    dlg.innerHTML = `<form method="dialog"><header><h2>Lists</h2><button class="link" value="x">Close</button></header>
      ${listsExtras()}
      <h3 class="sub">Your lists</h3>
      <ul class="lists">
        ${[fav, vis, ...state.lists].map((l) => `<li><button type="button" data-open="${l.id}"><span>${esc(l.name)}${l.shared ? ` <i class="tagsm">shared</i>` : ""}${l.mine === false ? ` <i class="tagsm">together</i>` : ""}</span><small>${l.items.length}</small></button></li>`).join("")}
      </ul>
      <div class="newlist"><input id="newListName" maxlength="60" placeholder="New list, e.g. Denim spots"><button class="pill" type="button" id="newListBtn">Create</button></div>
      ${guidesGrid()}
    </form>`;
    dlg.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", () => {
      const id = b.dataset.open;
      openListDetail(id === "favorite" || id === "visited" ? builtIn(id) : state.lists.find((l) => l.id === id), true);
    }));
    $("#newListBtn").addEventListener("click", async () => {
      const name = $("#newListName").value.trim();
      if (!name) return;
      try { state.lists.push(await db.createList(name)); openLists(); }
      catch (err) { toast(`Couldn't create list: ${err.message || err}`); }
    });
  }
  if (!dlg.open) dlg.showModal();
}

// ---------- events: "What's on" ----------
const ev = { curated: [], db: [], kind: "all" };
async function loadEvents() {
  try { ev.curated = (await (await fetch(`${import.meta.env.BASE_URL}data/events.json`)).json()).events; } catch (e) { console.warn(e); }
  if (db.sb) { try { ev.db = await db.getEvents(); } catch (e) { console.warn("events table not ready", e.message); } }
}

function nashvilleToday() {
  const [m, d, y] = new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", year: "numeric", month: "numeric", day: "numeric" })
    .format(new Date()).split("/").map(Number);
  return new Date(y, m - 1, d);
}
function eventWhere(e) {
  if (e.store_id && state.byId[e.store_id]) return state.byId[e.store_id].name;
  if (e.stores_match) { const n = state.stores.filter((s) => new RegExp(e.stores_match, "i").test(s.name)).length; return `All ${n} ${e.title.split(" ")[0]} stores nearby`; }
  return e.place || "";
}
function evItem(o, i) {
  const e = o.e, k = EVENT_KINDS[e.kind];
  return `<li><button class="evcard" data-ev="${i}"><span><b>${esc(e.title)}</b><small>${esc(eventWhere(e))}</small>
    <i class="evchip" style="--bg:${k.color}">${esc(k.one)}</i></span><em>${esc(whenLabel(o))}</em></button></li>`;
}
async function openEvents(kind = ev.kind) {
  ev.kind = kind;
  const dlg = $("#eventsDlg");
  const approved = [...ev.curated, ...ev.db.filter((e) => e.status === "approved")];
  const sections = agenda(approved, nashvilleToday(), kind);
  const flat = sections.flatMap((x) => x.items);
  const pending = ev.db.filter((e) => e.status === "pending");
  const isAdmin = !!state.profile?.is_admin;
  let n = 0;
  dlg.innerHTML = `${communitySwitch("events")}<header><h2 class="hey">What's on</h2><button class="link" data-x="close">Close</button></header>
    <div class="chips evkinds">${[["all", "All"], ...Object.entries(EVENT_KINDS).map(([k, v]) => [k, v.label])].map(([k, l]) =>
      `<button class="kchip${k === kind ? " on" : ""}" data-kind="${k}">${l}</button>`).join("")}</div>
    ${isAdmin && pending.length ? `<h3 class="sub">Waiting for your OK (${pending.length})</h3><ul class="evlist">${pending.map((e) => `<li class="pend">
      <b>${esc(e.title)}</b> <small>${esc(EVENT_KINDS[e.kind]?.one || e.kind)} · ${e.weekly_day != null ? `every ${["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][e.weekly_day]}` : esc(e.starts_on + (e.ends_on ? ` to ${e.ends_on}` : ""))} · ${esc(eventWhere(e))}</small>
      ${e.notes ? `<p class="fine">${esc(e.notes)}</p>` : ""}${e.url ? `<p class="fine"><a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.url)}</a></p>` : ""}
      <div class="btnrow"><button class="pill" data-approve="${e.id}">Approve</button><button class="pill ghost" data-reject="${e.id}">Reject</button></div></li>`).join("")}</ul>` : ""}
    ${sections.length ? sections.map((sec) => `<h3 class="sub">${esc(sec.name)}</h3><ul class="evlist">${sec.items.map((o) => evItem(o, n++)).join("")}</ul>`).join("")
      : `<p class="muted">Nothing listed yet. Know of a sale or pop-up? Add it.</p>`}
    <p><button class="pill" data-x="suggest">+ Suggest an event</button></p>
    ${!isAdmin && pending.length ? `<p class="fine">Your suggestion${pending.length > 1 ? "s are" : " is"} waiting for approval.</p>` : ""}`;
  dlg.onclick = async (e) => {
    if (e.target === dlg) { dlg.close(); return; }
    const k = e.target.closest("[data-kind]")?.dataset.kind;
    if (k) { openEvents(k); return; }
    if (e.target.closest("[data-seg=finds]")) { openCommunity("finds"); return; }
    const x = e.target.closest("[data-x]")?.dataset.x;
    if (x === "close") { dlg.close(); return; }
    if (x === "suggest") { openSuggestEvent(); return; }
    const ap = e.target.closest("[data-approve],[data-reject]");
    if (ap) {
      try {
        await db.setEventStatus(+(ap.dataset.approve || ap.dataset.reject), ap.dataset.approve ? "approved" : "rejected");
        await loadEvents(); openEvents();
      } catch (err) { toast(`Couldn't update: ${err.message || err}`); }
      return;
    }
    const i = e.target.closest("[data-ev]")?.dataset.ev;
    if (i == null) return;
    const it = flat[+i].e;
    if (it.store_id && state.byId[it.store_id]) { dlg.close(); select(it.store_id, { fly: true, scroll: true }); }
    else if (it.stores_match) {
      const ids = state.stores.filter((s) => new RegExp(it.stores_match, "i").test(s.name)).map((s) => s.id);
      dlg.close(); showListOnMap({ id: it.id, name: it.title, items: ids });
    } else if (it.url) window.open(it.url, "_blank", "noopener");
  };
  if (!dlg.open) dlg.showModal();
}

function openSuggestEvent() {
  if (!db.sb || !state.user) { toast("Sign in to suggest an event"); openAccount(); return; }
  const dlg = $("#eventsDlg");
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  dlg.innerHTML = `<form id="evForm"><header><h2>Suggest an event</h2><button class="link" type="button" data-x="back">Back</button></header>
    <p class="muted">Quinn checks every suggestion before it shows up.</p>
    <label>What is it? <input name="title" required minlength="3" maxlength="120" placeholder="e.g. $1 Sunday at ThriftSmart"></label>
    <label>Type <select name="kind">${Object.entries(EVENT_KINDS).map(([k, v]) => `<option value="${k}">${v.one}</option>`).join("")}</select></label>
    <label>When <select name="when"><option value="once">On a date</option><option value="weekly">Every week</option></select></label>
    <div class="row2" id="evDates"><label>Starts <input type="date" name="starts_on"></label><label>Ends <input type="date" name="ends_on"></label></div>
    <label id="evDay" hidden>Every <select name="weekly_day">${days.map((d, i) => `<option value="${i}">${d}</option>`).join("")}</select></label>
    <div class="row2"><label>From <input name="start_time" maxlength="20" placeholder="10am"></label><label>To <input name="end_time" maxlength="20" placeholder="4pm"></label></div>
    <label>At which shop? <input name="shop" list="shopNames" placeholder="Start typing a shop, or leave blank"></label>
    <datalist id="shopNames">${state.stores.map((s) => `<option value="${esc(s.name)}">`).join("")}</datalist>
    <label>Or where <input name="place" maxlength="160" placeholder="Address or venue"></label>
    <label>Link <input name="url" type="url" maxlength="400" placeholder="https://"></label>
    <label>Notes <textarea name="notes" maxlength="600" rows="2"></textarea></label>
    <button class="pill tomato">Send for approval</button></form>`;
  const f = $("#evForm");
  f.when.addEventListener("change", () => { $("#evDates").hidden = f.when.value === "weekly"; $("#evDay").hidden = f.when.value !== "weekly"; });
  dlg.onclick = (e) => { if (e.target.closest("[data-x=back]")) openEvents(); else if (e.target === dlg) dlg.close(); };
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f));
    const shop = state.stores.find((s) => s.name === v.shop);
    const weekly = v.when === "weekly";
    if (!weekly && !v.starts_on) { toast("Pick a start date"); return; }
    try {
      await db.suggestEvent({
        title: v.title.trim(), kind: v.kind, weekly_day: weekly ? +v.weekly_day : null,
        starts_on: weekly ? null : v.starts_on, ends_on: weekly ? null : (v.ends_on || null),
        start_time: v.start_time || null, end_time: v.end_time || null, store_id: shop?.id || null,
        place: v.place || (shop ? null : v.shop || null), url: v.url || null, notes: v.notes || null,
      });
      toast("Thanks! Sent for approval.");
      await loadEvents(); openEvents();
    } catch (err) { toast(`Couldn't send: ${err.message || err}`); }
  });
}

// ---------- Community: finds grid, profiles, follows ----------
const soc = { seg: "finds", who: "everyone", following: [], finds: [] };
const communitySwitch = (on) => `<div class="modes cswitch" role="tablist"><button role="tab" data-seg="finds" aria-selected="${on === "finds"}">Finds</button><button role="tab" data-seg="events" aria-selected="${on === "events"}">Events</button></div>`;
const ago = (t) => { const m = (Date.now() - new Date(t)) / 6e4; return m < 60 ? `${Math.max(1, m | 0)}m` : m < 1440 ? `${(m / 60) | 0}h` : `${(m / 1440) | 0}d`; };
const findTile = (f) => `<button class="ftile" data-find="${f.id}"><img loading="lazy" src="${esc(db.photoUrl(f.photo))}" alt="${esc(f.caption || "A find")}"><i>${esc(state.byId[f.store_id]?.name || "")}</i></button>`;

function openCommunity(seg = soc.seg) {
  soc.seg = seg;
  return seg === "events" ? openEvents() : openFinds();
}

async function openFinds() {
  const dlg = $("#eventsDlg");
  if (!db.sb) { dlg.innerHTML = `${communitySwitch("finds")}<p class="muted">Finds switch on once the database is connected.</p>`; if (!dlg.open) dlg.showModal(); return; }
  dlg.innerHTML = `${communitySwitch("finds")}<header><h2 class="hey">Finds</h2><button class="link" data-x="close">Close</button></header>
    <div class="evkinds"><button class="kchip${soc.who === "everyone" ? " on" : ""}" data-who="everyone">Everyone</button>
      <button class="kchip${soc.who === "following" ? " on" : ""}" data-who="following">Following</button>
      <span style="flex:1"></span><button class="pill tomato" data-x="post">📸 Post</button></div>
    <div id="modq"></div><div class="fgrid" id="fgrid"><p class="muted">Loading…</p></div>`;
  dlg.onclick = findsClick;
  if (!dlg.open) dlg.showModal();
  try {
    if (state.user) soc.following = await db.getFollowing(state.user.id);
    if (soc.who === "following" && !state.user) { $("#fgrid").innerHTML = `<p class="muted">Sign in to follow people and see their finds here.</p>`; return; }
    soc.finds = await db.getFinds(soc.who === "following" ? { userIds: soc.following } : {});
    $("#fgrid").innerHTML = soc.finds.length ? soc.finds.map(findTile).join("")
      : `<p class="muted">${soc.who === "following" ? "Nobody you follow has posted yet. Tap a photo, then a name, to follow someone." : "No finds yet. Be the first: snap that $4 lamp."}</p>`;
    if (state.profile?.is_admin) renderModQueue();
  } catch (err) {
    const missing = /does not exist|schema cache|relationship/i.test(err?.message || "");
    $("#fgrid").innerHTML = `<p class="muted">${missing ? "Finds aren't switched on yet (the database update hasn't been run)." : "Couldn't load finds."}</p>
      <p class="fine">Details: ${esc(err?.message || String(err))}${err?.code ? ` (${esc(err.code)})` : ""}</p>`;
    console.warn(err);
  }
}

async function renderModQueue() {
  let rows = [];
  try { rows = await db.hiddenFinds(); } catch { return; }
  if (!rows.length) return;
  $("#modq").innerHTML = `<div class="pend"><b>Reported finds (${rows.length})</b> <small>Hidden until you decide.</small>
    <div class="fgrid">${rows.map((f) => `<div><img class="ftile-img" src="${esc(db.photoUrl(f.photo))}" alt=""><small>@${esc(f.profiles?.display_name || "?")}: ${esc(f.caption || "")}</small>
    <div class="btnrow"><button class="pill" data-restore="${f.id}">Put back</button><button class="pill ghost" data-remove="${f.id}">Remove</button></div></div>`).join("")}</div></div>`;
}

async function findsClick(e) {
  const dlg = $("#eventsDlg");
  if (e.target === dlg) { dlg.close(); return; }
  if (e.target.closest("[data-seg=events]")) { openCommunity("events"); return; }
  if (e.target.closest("[data-seg=finds]")) { openFinds(); return; }
  const who = e.target.closest("[data-who]")?.dataset.who;
  if (who) { soc.who = who; openFinds(); return; }
  const x = e.target.closest("[data-x]")?.dataset.x;
  if (x === "close") { dlg.close(); return; }
  if (x === "post") { openPostFind(); return; }
  if (x === "back") { openFinds(); return; }
  const mod = e.target.closest("[data-restore],[data-remove]");
  if (mod) {
    try { await db.setFindStatus(+(mod.dataset.restore || mod.dataset.remove), mod.dataset.restore ? "live" : "removed"); openFinds(); }
    catch (err) { toast(`Couldn't update: ${err.message || err}`); }
    return;
  }
  const fid = e.target.closest("[data-find]")?.dataset.find;
  if (fid) { openFind(soc.finds.find((f) => f.id === +fid) || soc.profileFinds?.find((f) => f.id === +fid)); return; }
  const uid = e.target.closest("[data-user]")?.dataset.user;
  if (uid) { openProfile(uid); return; }
}

function openFind(f) {
  if (!f) return;
  const dlg = $("#eventsDlg"), shop = state.byId[f.store_id];
  const liked = !!state.user && f.find_likes.some((l) => l.user_id === state.user.id);
  const mineOrAdmin = state.user && (f.user_id === state.user.id || state.profile?.is_admin);
  dlg.innerHTML = `<header><button class="link" data-x="back">← Finds</button><button class="link" data-x="close">Close</button></header>
    <img class="fbig" src="${esc(db.photoUrl(f.photo))}" alt="${esc(f.caption || "A find")}">
    <p><button class="link" data-user="${f.user_id}"><b>@${esc(f.profiles?.display_name || "someone")}</b></button> <small class="muted">· ${ago(f.created_at)} ago</small></p>
    ${f.for_tag ? `<p class="wishnote">🎯 Answers a hunt: <b>${esc(f.for_tag)}</b></p>` : ""}
    ${f.caption ? `<p>${esc(f.caption)}${f.price ? ` · <b>${esc(f.price)}</b>` : ""}</p>` : f.price ? `<p><b>${esc(f.price)}</b></p>` : ""}
    ${shop ? `<p><button class="pill" data-shop="${shop.id}">📍 ${esc(shop.name)}</button></p>` : ""}
    <div class="btnrow"><button class="pill${liked ? " on" : ""}" data-like>${liked ? "♥" : "♡"} ${f.find_likes.length}</button>
      ${mineOrAdmin ? `<button class="link danger" data-del>Delete</button>` : `<button class="link" data-report>Report</button>`}</div>`;
  dlg.onclick = async (e) => {
    if (e.target === dlg) { dlg.close(); return; }
    const x = e.target.closest("[data-x]")?.dataset.x;
    if (x === "close") { dlg.close(); return; }
    if (x === "back") { openFinds(); return; }
    const uid = e.target.closest("[data-user]")?.dataset.user;
    if (uid) { openProfile(uid); return; }
    const sid = e.target.closest("[data-shop]")?.dataset.shop;
    if (sid) { dlg.close(); select(sid, { fly: true, scroll: true }); return; }
    if (!state.user && (e.target.closest("[data-like]") || e.target.closest("[data-report]"))) { toast("Sign in first"); openAccount(); return; }
    try {
      if (e.target.closest("[data-like]")) {
        await db.likeFind(f.id, state.user.id, !liked);
        f.find_likes = liked ? f.find_likes.filter((l) => l.user_id !== state.user.id) : [...f.find_likes, { user_id: state.user.id }];
        openFind(f);
      } else if (e.target.closest("[data-report]")) {
        const reason = prompt("What's wrong with this post? (optional)") ?? null;
        if (reason === null) return;
        await db.reportFind(f.id, reason); toast("Thanks, reported. Quinn will take a look."); openFinds();
      } else if (e.target.closest("[data-del]")) {
        await db.deleteFind(f.id); toast("Deleted"); openFinds();
      }
    } catch (err) { toast(`Couldn't do that: ${err.message || err}`); }
  };
}

async function openProfile(uid) {
  const dlg = $("#eventsDlg");
  let card;
  try { card = await db.getProfileCard(uid); } catch (err) { toast(`Couldn't load profile: ${err.message || err}`); return; }
  soc.profileFinds = card.finds;
  const me = state.user?.id === uid, following = soc.following.includes(uid);
  const p = card.profile || {};
  const favs = (p.fav_stores || []).map((id) => state.byId[id]).filter(Boolean);
  const dons = card.donations.filter((d) => d.public || me);
  if (!dlg.open) dlg.showModal();
  dlg.innerHTML = `<header><button class="link" data-x="back">← Finds</button><button class="link" data-x="close">Close</button></header>
    <div class="tcard">${avatarHtml(p)}<div class="tmain"><h2>@${esc(p.display_name || "someone")}</h2>
      <p>${p.style ? `<span class="stk">${esc(p.style.toUpperCase())}</span>` : ""}${p.home_area ? `<small>📍 ${esc(p.home_area)}</small>` : ""}</p>
      ${p.bio ? `<p class="bio">${esc(p.bio)}</p>` : ""}
      <small class="muted">${card.finds.length} finds · ${dons.length} donation${dons.length === 1 ? "" : "s"} · ${card.followers} follower${card.followers === 1 ? "" : "s"}</small></div>
      ${me ? "" : `<button class="pill${following ? " on" : ""}" data-follow>${following ? "Following" : "Follow"}</button>`}</div>
    ${(p.badges || []).length ? badgeRow(badgeObjs(p.badges)) : ""}
    ${favs.length ? `<h3 class="sub">Favorite shops</h3><div class="chips">${favs.map((x) => `<button class="kchip" data-shop="${x.id}">${esc(x.name)}</button>`).join("")}</div>` : ""}
    ${(p.wishlist || []).length ? `<h3 class="sub">Hunting for</h3><ul class="wish">${p.wishlist.map((w) => `<li><span>🎯 ${esc(w)}</span>${me ? "" : `<button class="link" data-wish="${esc(w)}">I found one</button>`}</li>`).join("")}</ul>` : ""}
    ${card.crawls.length ? `<h3 class="sub">Crawls</h3>${card.crawls.map((c) => crawlPostCard(c, card.finds)).join("")}` : ""}
    ${dons.length ? `<h3 class="sub">Giving log</h3><ul class="donlist">${dons.slice(0, 10).map((d) => `<li><b>${esc(state.byId[d.store_id]?.name || "A drop-off")}</b><small>${esc(d.given_on)}${d.items ? ` · ${esc(d.items)}` : ""}</small></li>`).join("")}</ul>` : ""}
    <h3 class="sub">Finds</h3>
    <div class="fgrid">${card.finds.map(findTile).join("") || `<p class="muted">No finds yet.</p>`}</div>
    ${card.lists.length ? `<h3 class="sub">Lists</h3><ul class="lists">${card.lists.map((l) => `<li><button type="button" data-plist="${l.id}"><span>${esc(l.name)}</span><small>${l.items.length}</small></button></li>`).join("")}</ul>` : ""}`;
  dlg.onclick = async (e) => {
    if (e.target === dlg) { dlg.close(); return; }
    const x = e.target.closest("[data-x]")?.dataset.x;
    if (x === "close") { dlg.close(); return; }
    if (x === "back") { openFinds(); return; }
    const fid = e.target.closest("[data-find]")?.dataset.find;
    if (fid) { openFind(card.finds.find((f) => f.id === +fid)); return; }
    const pl = e.target.closest("[data-plist]")?.dataset.plist;
    if (pl) { dlg.close(); openSharedList(pl); return; }
    const sh = e.target.closest("[data-shop]")?.dataset.shop;
    if (sh) { dlg.close(); setTab("explore"); select(sh, { fly: true }); return; }
    const w = e.target.closest("[data-wish]")?.dataset.wish;
    if (w) { openPostFind(null, { user: uid, tag: w, name: p.display_name }); return; }
    const cr = e.target.closest("[data-loadcrawl]")?.dataset.loadcrawl;
    if (cr) {
      const c = card.crawls.find((x) => x.id === +cr);
      state.crawl = c.stops.filter((id) => state.byId[id]); state.crawlMeta = { mode: "custom", name: c.name };
      saveCrawl(); saveMeta(); renderCrawlCount(); renderList(); updateCrawlLayer(); dlg.close(); openCrawlResult(); return;
    }
    if (e.target.closest("[data-follow]")) {
      if (!state.user) { toast("Sign in to follow"); openAccount(); return; }
      try {
        await db.setFollow(state.user.id, uid, !following);
        soc.following = following ? soc.following.filter((i) => i !== uid) : [...soc.following, uid];
        openProfile(uid);
      } catch (err) { toast(`Couldn't follow: ${err.message || err}`); }
    }
  };
}

function crawlPostCard(c, finds) {
  const day = (d) => d.slice(0, 10);
  const att = finds.filter((f) => c.stops.includes(f.store_id) && day(f.created_at) >= c.crawl_date && day(f.created_at) <= c.crawl_date.replace(/\d\d$/, (dd) => String(+dd + 1).padStart(2, "0")));
  return `<div class="crawlpost"><b>🚗 ${esc(c.name)}</b><small class="muted"> · ${esc(c.crawl_date)}</small>
    <ol>${c.stops.map((id) => `<li>${esc(state.byId[id]?.name || "A shop")}</li>`).join("")}</ol>
    ${att.length ? `<div class="fgrid small">${att.slice(0, 6).map(findTile).join("")}</div>` : ""}
    <button class="pill" type="button" data-loadcrawl="${c.id}">Do this crawl</button></div>`;
}

function openPostFind(storeId = null, wish = null) {
  if (!db.sb || !state.user) { toast("Sign in to post a find"); openAccount(); return; }
  const dlg = $("#eventsDlg");
  if (!dlg.open) dlg.showModal();
  const pre = storeId ? state.byId[storeId]?.name || "" : "";
  dlg.innerHTML = `<form id="findForm"><header><h2 class="hey">Post a find</h2><button class="link" type="button" data-x="back">Back</button></header>
    <label class="pill" style="cursor:pointer;display:inline-flex">📷 <span id="fphotoLbl">Choose a photo</span><input type="file" name="photo" accept="image/*" required hidden></label>
    <img id="fprev" class="fbig" hidden alt="">
    <label>Where did you find it? <input name="shop" list="shopNames2" required value="${esc(pre)}" placeholder="Start typing a shop"></label>
    <datalist id="shopNames2">${state.stores.map((x) => `<option value="${esc(x.name)}">`).join("")}</datalist>
    ${wish ? `<p class="wishnote">🎯 For @${esc(wish.name || "them")}'s hunt: <b>${esc(wish.tag)}</b></p>` : ""}
    <label>Caption <input name="caption" maxlength="280" placeholder="70s suede jacket 😭"></label>
    <label>Price <small class="muted">(optional)</small><input name="price" maxlength="20" placeholder="$28"></label>
    <button class="pill tomato">Post</button></form>`;
  const f = $("#findForm");
  f.photo.addEventListener("change", () => {
    const file = f.photo.files[0];
    $("#fphotoLbl").textContent = file ? "Change photo" : "Choose a photo";
    if (file) { const img = $("#fprev"); img.src = URL.createObjectURL(file); img.hidden = false; }
  });
  dlg.onclick = (e) => { if (e.target.closest("[data-x=back]")) openFinds(); else if (e.target === dlg) dlg.close(); };
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const shop = state.stores.find((x) => x.name === f.shop.value);
    if (!f.photo.files[0]) { toast("Add a photo"); return; }
    if (!shop) { toast("Pick a shop from the list"); return; }
    const btn = f.querySelector(".tomato"); btn.disabled = true; btn.textContent = "Posting…";
    try { await db.postFind(state.user.id, f.photo.files[0], shop.id, f.caption.value.trim(), f.price.value.trim(), wish && { user: wish.user, tag: wish.tag }); toast("Posted!"); soc.who = "everyone"; openFinds(); }
    catch (err) { btn.disabled = false; btn.textContent = "Post"; toast(`Couldn't post: ${err.message || err}`); }
  });
}

// "Recent finds here" strip on a shop's page.
async function renderShopFinds(s) {
  const box = $("#shopFinds");
  if (!box || !db.sb) return;
  let finds = [];
  try { finds = await db.getFinds({ storeId: s.id, limit: 12 }); } catch { /* migration not run yet */ }
  if (state.selected !== s.id) return;
  soc.finds = finds;
  box.innerHTML = `${finds.length ? `<h3 class="sub">Recent finds here</h3><div class="shelf">${finds.map((f) => `<button class="ftile small" data-sfind="${f.id}"><img loading="lazy" src="${esc(db.photoUrl(f.photo))}" alt=""><i>@${esc(f.profiles?.display_name || "")}</i></button>`).join("")}</div>` : ""}
    <p><button class="pill" data-act="postfind">📸 Post a find here</button></p>`;
  box.onclick = (e) => {
    const id = e.target.closest("[data-sfind]")?.dataset.sfind;
    if (id) { const dlg = $("#eventsDlg"); if (!dlg.open) dlg.showModal(); openFind(finds.find((f) => f.id === +id)); }
  };
}

// ---------- neighborhood guides ----------
function guidesGrid() {
  return `<h3 class="sub">Neighborhood guides</h3><div class="guides">${GUIDES.map((g, i) => {
    const n = shopsIn(g, state.stores).length;
    return `<button type="button" class="gtile" data-guide="${g.id}" style="--bg:${g.color};--fg:${g.ink || "var(--ink)"};--rot:0deg">
      <b>${esc(g.name)}</b><span>${n} spots</span></button>`;
  }).join("")}</div>`;
}

function guidePicks(g, shops) {
  // Start here: best rated first, then one of each kind so the picks aren't all the same.
  const rated = shops.filter((s) => state.ratings[s.id]).sort((a, b) => state.ratings[b.id].overall - state.ratings[a.id].overall);
  const seen = new Set(), picks = [];
  for (const s of [...rated, ...shops]) {
    if (picks.length >= 4 || picks.includes(s)) continue;
    if (!rated.includes(s) && seen.has(s.kind)) continue;
    seen.add(s.kind); picks.push(s);
  }
  return picks;
}

function openGuide(id) {
  const g = guideById[id];
  if (!g) return;
  const shops = shopsIn(g, state.stores).sort((a, b) => a.name.localeCompare(b.name));
  const picks = guidePicks(g, shops);
  const dlg = $("#guideDlg");
  dlg.innerHTML = `<header class="ghead" style="--bg:${g.color};--fg:${g.ink || "var(--ink)"}">
      <button class="link" data-g="back">← All guides</button><button class="link" data-g="close">Close</button>
      <h2>${esc(g.name)}</h2><p>${shops.length} spots · ${esc(g.blurb)}</p></header>
    <div class="btnrow"><button class="pill tomato" data-g="crawl">🚗 Start a crawl here</button>
      <button class="pill" data-g="map">Show on map</button><button class="pill" data-g="share">Share</button></div>
    <h3 class="sub">Start here</h3>
    <div class="shelf">${picks.map((s) => `<button class="mini" data-id="${s.id}" style="--c:${colorOf(s)}"><i></i><b>${esc(s.name)}</b><small>${esc(TYPE_LABELS[s.types[0]] || "")} · ${esc(s.price_level || "")}</small></button>`).join("")}</div>
    <h3 class="sub">All ${shops.length}</h3>
    <ul class="glist">${shops.map((s) => `<li><button data-id="${s.id}"><i style="--c:${colorOf(s)}"></i><b>${esc(s.name)}</b><small>${esc(TYPE_LABELS[s.types[0]] || "")} · ${esc(s.price_level || "")} · ${esc(s.city)}</small></button></li>`).join("")}</ul>`;
  dlg.onclick = (e) => {
    const shop = e.target.closest("[data-id]");
    if (shop) { dlg.close(); $("#listsDlg").close(); select(shop.dataset.id, { fly: true, scroll: true }); return; }
    const act = e.target.closest("[data-g]")?.dataset.g;
    if (act === "back") { dlg.close(); return; }
    if (act === "close") { dlg.close(); $("#listsDlg").close(); return; }
    if (act === "map") { dlg.close(); showListOnMap({ id: g.id, name: g.name, items: shops.map((s) => s.id) }); return; }
    if (act === "share") {
      const url = `${location.origin}${import.meta.env.BASE_URL}guides/${g.id}/`;
      if (navigator.share) navigator.share({ title: `${g.name} thrift guide`, url }).catch(() => {});
      else navigator.clipboard?.writeText(url).then(() => toast("Link copied"));
      return;
    }
    if (act === "crawl") {
      // Up to 5 stops near the middle of the area, open today where we know the hours, in driving order.
      const pinned = shops.filter(hasPin);
      const c = pinned.reduce((a, s) => ({ lat: a.lat + s.lat / pinned.length, lng: a.lng + s.lng / pinned.length }), { lat: 0, lng: 0 });
      const near = (s) => milesBetween(c, s);
      const openish = pinned.filter((s) => openStatus(s.hours).open !== false || !s.hours);
      const stops = (openish.length >= 3 ? openish : pinned).sort((a, b) => near(a) - near(b)).slice(0, 5);
      state.crawl = optimizeOrder(stops, null).map((s) => s.id);
      state.crawlMeta = { mode: "custom", name: `${g.name} crawl` };
      saveCrawl(); saveMeta(); renderCrawlCount(); updateCrawlLayer(); renderList();
      dlg.close(); $("#listsDlg").close();
      openCrawl();
      return;
    }
    if (e.target === dlg) dlg.close();
  };
  dlg.showModal();
}

function openListDetail(l, mine) {
  const dlg = $("#listsDlg");
  const custom = mine && !l.builtIn;
  const owner = custom && l.mine !== false;
  dlg.innerHTML = `<form method="dialog">
    <header>${mine ? `<button class="link" type="button" id="backLists">← Lists</button>` : "<span></span>"}<button class="link" value="x">Close</button></header>
    ${custom ? `<input class="title-input" id="listName" maxlength="60" value="${esc(l.name)}" aria-label="List name">` : `<h2>${esc(l.name)}</h2>`}
    ${!mine ? `<p class="fine">Shared by @${esc(l.owner || "someone")} · view only</p>` : ""}
    ${storeRows(l.items, custom)}
    <div class="btnrow">
      <button class="pill" type="button" id="showList" ${l.items.length ? "" : "disabled"}>Show on map</button>
      <button class="pill ghost" type="button" id="crawlList" ${l.items.length ? "" : "disabled"}>Add all to crawl</button>
    </div>
    ${custom && !owner ? `<p class="fine">You're editing this list together with its owner.</p>` : ""}
    ${owner ? `<h3 class="sub">Edit together</h3><div class="btnrow"><button class="pill" type="button" id="inviteEdit">Invite a friend to edit</button></div>
      <h3 class="sub">View only</h3><label class="switch"><input type="checkbox" id="shareToggle" ${l.shared ? "checked" : ""}> Anyone with the link can view</label>
      ${l.shared ? `<div class="btnrow"><button class="pill" type="button" id="copyLink">Copy share link</button></div>` : ""}
      <p><button class="link danger" type="button" id="delList">Delete list</button></p>` : ""}
  </form>`;
  $("#backLists")?.addEventListener("click", openLists);
  $("#showList").addEventListener("click", () => showListOnMap(l));
  $("#crawlList").addEventListener("click", () => {
    const add = l.items.filter((sid) => state.byId[sid] && hasPin(state.byId[sid]) && !state.crawl.includes(sid));
    const room = MAX_STOPS - state.crawl.length;
    state.crawl.push(...add.slice(0, room));
    saveCrawl(); renderCrawlCount(); renderList(); updateCrawlLayer();
    toast(add.length > room ? `Added ${room}; crawls max out at ${MAX_STOPS} stops` : `Added ${add.length} to crawl`);
  });
  if (custom) {
    $("#listName").addEventListener("change", async (e) => {
      const name = e.target.value.trim();
      if (!name) return;
      try { await db.updateList(l.id, { name }); l.name = name; toast("Renamed"); } catch (err) { toast(`Couldn't rename: ${err.message || err}`); }
    });
    $("#inviteEdit")?.addEventListener("click", async () => {
      try {
        const t = await db.listInviteToken(l.id);
        const url = `${location.origin}${import.meta.env.BASE_URL}?join=${l.id}&t=${t}`;
        if (navigator.share) navigator.share({ title: `Edit "${l.name}" with me on ThriftList`, url }).catch(() => {});
        else { await navigator.clipboard.writeText(url); toast("Invite link copied. Anyone with it can edit."); }
      } catch (err) { toast(`Couldn't make an invite: ${err.message || err}`); }
    });
    $("#shareToggle")?.addEventListener("change", async (e) => {
      try { await db.updateList(l.id, { shared: e.target.checked }); l.shared = e.target.checked; openListDetail(l, true); }
      catch (err) { toast(`Couldn't update: ${err.message || err}`); }
    });
    $("#copyLink")?.addEventListener("click", async () => {
      const url = listUrl(l.id);
      if (navigator.share) navigator.share({ title: l.name, url }).catch(() => {});
      else { await navigator.clipboard.writeText(url); toast("Link copied"); }
    });
    $("#delList")?.addEventListener("click", async () => {
      if (!confirm(`Delete "${l.name}"?`)) return;
      try { await db.deleteList(l.id); state.lists = state.lists.filter((x) => x.id !== l.id); openLists(); }
      catch (err) { toast(`Couldn't delete: ${err.message || err}`); }
    });
    dlg.querySelectorAll("[data-rmitem]").forEach((b) => b.addEventListener("click", async () => {
      try { await db.setListItem(l.id, b.dataset.rmitem, false); l.items = l.items.filter((x) => x !== b.dataset.rmitem); openListDetail(l, true); }
      catch (err) { toast(`Couldn't remove: ${err.message || err}`); }
    }));
  }
  if (!dlg.open) dlg.showModal();
}

function openAddToList(s) {
  if (needSignIn()) return;
  const dlg = $("#listsDlg");
  dlg.innerHTML = `<form method="dialog"><header><h2>Add to list</h2><button class="link" value="x">Done</button></header>
    <p class="fine">${esc(s.name)}</p>
    <div class="chips col">${state.lists.map((l) => `<label class="chip"><input type="checkbox" data-lid="${l.id}" ${l.items.includes(s.id) ? "checked" : ""}><span>${esc(l.name)}</span></label>`).join("") || `<p class="muted">No lists yet. Make one below.</p>`}</div>
    <div class="newlist"><input id="newListName" maxlength="60" placeholder="New list"><button class="pill" type="button" id="newListBtn">Create + add</button></div>
  </form>`;
  dlg.querySelectorAll("[data-lid]").forEach((cb) => cb.addEventListener("change", async () => {
    const l = state.lists.find((x) => x.id === cb.dataset.lid);
    try {
      await db.setListItem(l.id, s.id, cb.checked);
      l.items = cb.checked ? [...l.items, s.id] : l.items.filter((x) => x !== s.id);
    } catch (err) { cb.checked = !cb.checked; toast(`Couldn't save: ${err.message || err}`); }
  }));
  $("#newListBtn").addEventListener("click", async () => {
    const name = $("#newListName").value.trim();
    if (!name) return;
    try {
      const l = await db.createList(name);
      await db.setListItem(l.id, s.id, true);
      l.items = [s.id];
      state.lists.push(l);
      openAddToList(s);
      toast(`Added to ${name}`);
    } catch (err) { toast(`Couldn't create list: ${err.message || err}`); }
  });
  if (!dlg.open) dlg.showModal();
}

async function openSharedList(id) {
  try {
    const l = await db.getList(id);
    if (!l) { toast("That list is private or was deleted"); return; }
    const mine = state.user && l.owner_id === state.user.id;
    openListDetail(mine ? state.lists.find((x) => x.id === id) || l : { ...l, owner: l.profiles?.display_name }, mine);
  } catch (err) { toast(`Couldn't open list: ${err.message || err}`); }
}

// ---------- account & requests ----------
function openAccount() {
  const dlg = $("#acctDlg");
  if (!db.sb) {
    dlg.innerHTML = `<form method="dialog"><h2>Accounts are coming</h2><p class="muted">Reviews, photos and notes switch on once the database is connected.</p><button class="pill">OK</button></form>`;
  } else if (!state.user) {
    dlg.innerHTML = `<form id="signin"><h2>Sign in</h2>
      <button class="pill google" type="button" id="google">Continue with Google</button>
      <p class="muted or">or get a magic link by email, no password</p>
      <input type="email" name="email" required placeholder="you@email.com" autocomplete="email">
      <div class="btnrow"><button class="pill">Send link</button><button class="link" type="button" data-close>Cancel</button></div></form>`;
    $("#google").addEventListener("click", () => db.signInWithGoogle().catch((err) => toast(err.message || "Google sign-in failed")));
    $("#signin").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = e.target.querySelector("button");
      btn.disabled = true;
      try { await db.signIn(new FormData(e.target).get("email")); dlg.innerHTML = `<form method="dialog"><h2>Check your email</h2><p class="muted">Tap the link on this device to finish signing in.</p><button class="pill">OK</button></form>`; }
      catch (err) { toast(err.message || "Couldn't send link"); btn.disabled = false; }
    });
  } else {
    renderMe(dlg);
  }
  dlg.querySelector("[data-close]")?.addEventListener("click", () => dlg.close());
  if (!dlg.open) dlg.showModal();
}

// ---------- Add a shop (one form; Quinn approves) ----------
const ADD_TYPES = [["vintage", "Vintage"], ["thrift", "Thrift"], ["antique_shop", "Antique"], ["consignment", "Consignment"],
  ["flea_market", "Flea"], ["donation_center", "Donation drop-off"]];
let addMap = null;
function similarName(a, b) {
  const n = (x) => x.toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\b(the|and|co|llc|inc|shop|store|thrift|vintage|antiques?)\b/g, "").trim();
  const A = n(a), B = n(b);
  return !!A && !!B && (A.includes(B) || B.includes(A));
}
function openAddShop() {
  if (!db.sb || !state.user) { toast("Sign in to add a shop"); openAccount(); return; }
  const dlg = $("#addShopDlg");
  const c = map.getCenter();
  const start = state.origin ? { lat: state.origin.lat, lng: state.origin.lng } : { lat: c.lat, lng: c.lng };
  dlg.innerHTML = `<form id="addForm"><header><h2 class="hey">Add a shop</h2><button class="link" type="button" data-x>Close</button></header>
    <p class="muted">Quinn checks it before it goes live.</p>
    <label>Name <input name="name" required minlength="2" maxlength="120" placeholder="e.g. Rag & Bone Vintage"></label>
    <div class="lbl">Type</div><div class="evkinds">${ADD_TYPES.map(([k, l], i) => `<label class="tchip"><input type="checkbox" name="types" value="${k}"${i === 0 ? " checked" : ""}><span>${l}</span></label>`).join("")}</div>
    <div class="lbl">Price <small class="muted">(optional)</small></div><div class="evkinds">${["$", "$$", "$$$"].map((p) => `<label class="tchip"><input type="radio" name="price_level" value="${p}"><span>${p}</span></label>`).join("")}</div>
    <div class="lbl">Drag the pin to the door</div><div id="addMap"></div>
    <div id="dupWarn" hidden></div>
    <label>Address <small class="muted">(fills in from the pin)</small><input name="address" maxlength="200"></label>
    <div class="row2"><label>City <input name="city" maxlength="60"></label><label>ZIP <input name="zip" maxlength="10"></label></div>
    <label>Website or Instagram <input name="website" maxlength="300" placeholder="https://"></label>
    <label>Notes <textarea name="notes" maxlength="600" rows="2" placeholder="Hours, what they sell, anything helpful"></textarea></label>
    <div class="btnrow"><label class="pill" style="cursor:pointer">📷 <span id="photoLbl">Add photo</span><input type="file" name="photo" accept="image/*" hidden></label>
      <span style="flex:1"></span><button class="pill tomato">Send</button></div></form>`;
  const f = $("#addForm");
  const pin = { ...start };
  dlg.onclick = (e) => { if (e.target.closest("[data-x]") || e.target === dlg) dlg.close(); };
  f.photo.addEventListener("change", () => { $("#photoLbl").textContent = f.photo.files[0] ? "Photo added" : "Add photo"; });
  const checkDupes = () => {
    const name = f.name.value.trim();
    const near = state.stores.filter(hasPin).map((s) => [s, milesBetween(pin, s)]).filter(([s, d]) => d < 0.05 || (d < 0.5 && name && similarName(name, s.name)))
      .sort((a, b) => a[1] - b[1]).slice(0, 3);
    const w = $("#dupWarn");
    w.hidden = !near.length;
    w.innerHTML = near.length ? `<b>Already listed?</b> ${near.map(([s, d]) => `<button type="button" class="link" data-dup="${s.id}">${esc(s.name)}</button> <small>(${(d * 5280).toFixed(0)} ft)</small>`).join(", ")}` : "";
  };
  $("#dupWarn").addEventListener("click", (e) => { const id = e.target.closest("[data-dup]")?.dataset.dup; if (id) { dlg.close(); select(id, { fly: true }); } });
  f.name.addEventListener("input", checkDupes);
  let geoT;
  const reverse = () => {
    clearTimeout(geoT);
    geoT = setTimeout(async () => {
      try {
        const r = await (await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&lat=${pin.lat}&lon=${pin.lng}`)).json();
        const a = r.address || {};
        f.address.value = [a.house_number, a.road].filter(Boolean).join(" ");
        f.city.value = a.city || a.town || a.village || a.suburb || "";
        f.zip.value = a.postcode || "";
      } catch { /* typing it in still works */ }
    }, 500);
  };
  dlg.showModal();
  addMap?.remove();
  addMap = new maplibregl.Map({ container: "addMap", style: buildStyle(theme.map), center: [pin.lng, pin.lat], zoom: 15, attributionControl: false });
  const marker = new maplibregl.Marker({ draggable: true, color: "#e4572e" }).setLngLat([pin.lng, pin.lat]).addTo(addMap);
  const moved = (ll) => { pin.lat = ll.lat; pin.lng = ll.lng; checkDupes(); reverse(); };
  marker.on("dragend", () => moved(marker.getLngLat()));
  addMap.on("click", (e) => { marker.setLngLat(e.lngLat); moved(e.lngLat); });
  checkDupes(); reverse();
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(f);
    const types = fd.getAll("types");
    if (!types.length) { toast("Pick at least one type"); return; }
    const btn = f.querySelector(".tomato"); btn.disabled = true;
    try {
      const photo = f.photo.files[0] ? (await db.uploadPhotos(state.user.id, [f.photo.files[0]]))[0] : null;
      await db.submitShop({
        name: fd.get("name").trim(), types, price_level: fd.get("price_level") || null,
        lat: +pin.lat.toFixed(6), lng: +pin.lng.toFixed(6), address: fd.get("address") || null, city: fd.get("city") || null,
        zip: fd.get("zip") || null, website: fd.get("website") || null, notes: fd.get("notes") || null, photo,
      });
      toast("Thanks! Quinn will check it soon.");
      dlg.close();
    } catch (err) { btn.disabled = false; toast(`Couldn't send: ${err.message || err}`); }
  });
}

// ---------- Me: thrifter card, badges, giving log, admin ----------
const STYLES = ["Vintage denim", "Mid-century", "Y2K", "Cottagecore", "Western", "Workwear", "Streetwear", "Granny chic", "Records & media", "Home & decor", "Kids' stuff", "Books", "Antiques", "Everything"];
const avatarHtml = (p, cls = "avatar") => p?.avatar
  ? `<img class="${cls}" src="${esc(db.photoUrl(p.avatar))}" alt="">`
  : `<span class="${cls}">${esc((p?.display_name || "?").trim()[0]?.toUpperCase() || "☻")}</span>`;
const isLocal = (s) => (s.org_type ? s.org_type.startsWith("local") : !s.tags.includes("chain"));

function computeBadges({ visitedIds, donations, finds, crawls }) {
  const vis = visitedIds.map((id) => state.byId[id]).filter(Boolean);
  const local = vis.filter(isLocal).length;
  const out = [];
  const add = (cond, label, color) => cond && out.push({ label, color });
  add(vis.length >= 1, "FIRST STOP", "#fff");
  add(vis.length >= 10, "10 SHOPS", "#c8efc0");
  add(vis.length >= 25, "25 SHOPS", "#c8efc0");
  add(vis.length >= 50, "50 SHOPS", "#f2b134");
  add(donations >= 1, "GIVER", "#e3f3ef");
  add(donations >= 5, "BIG GIVER", "#2a9d8f");
  add(local >= 10, "LOCAL HERO", "#f08aa6");
  add(finds >= 1, "FINDER", "#ffe8b3");
  add(finds >= 10, "SHARP EYE", "#ffe8b3");
  add(crawls >= 1, "CRAWLER", "#ecd3e6");
  for (const g of GUIDES) {
    const ids = new Set(shopsIn(g, state.stores).map((x) => x.id));
    if (vis.filter((x) => ids.has(x.id)).length >= 5) out.push({ label: `${g.name.toUpperCase()} REGULAR`, color: g.color });
  }
  return { badges: out, stats: { visited: vis.length, local, donations, finds, crawls } };
}
const badgeRow = (labels) => labels.length
  ? `<div class="badges">${labels.map((b) => `<span class="stk" style="background:${esc(b.color || "#fff")}">${esc(b.label)}</span>`).join("")}</div>`
  : `<p class="fine">No badges yet. Visit shops (✓), log donations and post finds to earn them.</p>`;
const badgeObjs = (arr) => (arr || []).map((x) => { const [label, color] = String(x).split("|"); return { label, color }; });

async function renderMe(dlg) {
  const p = state.profile || {};
  const admin = !!p.is_admin;
  dlg.innerHTML = `<div class="me">
    <header><span></span><button class="link" type="button" data-x="close">Close</button></header>
    <div class="tcard">${avatarHtml(p)}<div class="tmain"><h2>@${esc(p.display_name || "me")}</h2>
      <p>${p.style ? `<span class="stk">${esc(p.style.toUpperCase())}</span>` : ""}${p.home_area ? `<small>📍 ${esc(p.home_area)}</small>` : ""}</p>
      ${p.bio ? `<p class="bio">${esc(p.bio)}</p>` : ""}</div></div>
    <div class="btnrow"><button class="pill" type="button" data-x="edit">Edit profile</button><button class="pill ghost" type="button" data-x="public">View public profile</button></div>
    ${impactCard()}
    <h3 class="sub">Badges</h3><div id="meBadges"><p class="fine">Counting…</p></div>
    <h3 class="sub">Giving log</h3>
    <form id="donForm" class="donform">
      <input name="shop" list="giveNames" required placeholder="Where did you donate?">
      <datalist id="giveNames">${state.stores.filter((x) => x.give).map((x) => `<option value="${esc(x.name)}">`).join("")}</datalist>
      <input name="items" maxlength="200" placeholder="What? e.g. 2 bags of kids' clothes">
      <div class="btnrow"><input type="date" name="date" value="${new Date().toISOString().slice(0, 10)}">
        <label class="mini-sw"><input type="checkbox" name="public"> Show on my profile</label><button class="pill tomato">Log it</button></div>
    </form>
    <ul id="donList" class="donlist"></ul>
    ${state.crawl.length ? `<h3 class="sub">Your crawl</h3><button class="pill" type="button" data-x="postcrawl">🚗 Post "${esc(state.crawlMeta?.name || "my crawl")}" to my profile</button>` : ""}
    <div class="btnrow" style="margin-top:16px"><button class="pill ghost" type="button" data-x="addshop">+ Add a shop</button>${admin ? `<button class="pill" type="button" data-x="admin">🛠 Admin</button>` : ""}</div>
    <p><button class="link danger" type="button" data-x="signout">Sign out</button></p></div>`;
  dlg.onclick = async (e) => {
    if (e.target === dlg) { dlg.close(); return; }
    const x = e.target.closest("[data-x]")?.dataset.x;
    if (x === "close") dlg.close();
    else if (x === "edit") renderEditProfile(dlg);
    else if (x === "public") { dlg.close(); openProfile(state.user.id); }
    else if (x === "addshop") openAddShop();
    else if (x === "admin") openAdmin();
    else if (x === "postcrawl") postMyCrawl();
    else if (x === "signout") { await db.sb.auth.signOut(); dlg.close(); }
    const del = e.target.closest("[data-deldon]");
    if (del) { try { await db.deleteDonation(+del.dataset.deldon); refreshMe(); } catch (err) { toast(`Couldn't delete: ${err.message || err}`); } }
  };
  $("#donForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target, shop = state.stores.find((x) => x.name === f.shop.value);
    if (!shop) { toast("Pick a place from the list"); return; }
    try {
      await db.addDonation({ store_id: shop.id, items: f.items.value.trim() || null, given_on: f.date.value || undefined, public: f.public.checked });
      f.reset(); f.date.value = new Date().toISOString().slice(0, 10);
      toast("Logged. Thank you! 💛");
      refreshMe();
    } catch (err) { toast(`Couldn't log it: ${err.message || err}`); }
  });
  refreshMe();
}

async function refreshMe() {
  let card;
  try { card = await db.getProfileCard(state.user.id); } catch (err) { $("#meBadges").innerHTML = `<p class="fine">Couldn't load (${esc(err.message || err)}).</p>`; return; }
  const visitedIds = Object.entries(state.flags).filter(([, v]) => v.visited).map(([id]) => id);
  const { badges, stats } = computeBadges({ visitedIds, donations: card.donations.length, finds: card.finds.length, crawls: card.crawls.length });
  $("#meBadges").innerHTML = badgeRow(badges);
  $("#donList").innerHTML = card.donations.map((d) => `<li><b>${esc(state.byId[d.store_id]?.name || "A drop-off")}</b>
    <small>${esc(d.given_on)}${d.items ? ` · ${esc(d.items)}` : ""}${d.public ? " · 👀 on profile" : " · 🔒 private"}</small>
    <button class="link danger" type="button" data-deldon="${d.id}" aria-label="Delete">✕</button></li>`).join("") || `<li class="fine">Nothing logged yet.</li>`;
  const labels = badges.map((b) => `${b.label}|${b.color}`);
  if (state.profile?.show_extras === false) return;
  if (JSON.stringify(labels) !== JSON.stringify(state.profile?.badges || []) || JSON.stringify(stats) !== JSON.stringify(state.profile?.stats || {})) {
    try { await db.updateProfile(state.user.id, { badges: labels, stats }); Object.assign(state.profile, { badges: labels, stats }); } catch (err) { console.warn("badges not saved", err.message); }
  }
}

function renderEditProfile(dlg) {
  const p = state.profile || {};
  const favNames = (p.fav_stores || []).map((id) => state.byId[id]?.name || "");
  dlg.innerHTML = `<form id="profForm" class="me">
    <header><h2>Edit profile</h2><button class="link" type="button" data-x="back">Back</button></header>
    <div class="avrow">${avatarHtml(p)}<label class="pill" style="cursor:pointer">📷 Photo<input type="file" name="photo" accept="image/*" hidden></label></div>
    <label>Name <input name="name" maxlength="40" required value="${esc(p.display_name || "")}"></label>
    <label>Home neighborhood <select name="home"><option value="">Pick one</option>${GUIDES.map((g) => `<option ${p.home_area === g.name ? "selected" : ""}>${esc(g.name)}</option>`).join("")}</select></label>
    <label>Your style sticker <input name="style" maxlength="30" list="styleList" value="${esc(p.style || "")}" placeholder="e.g. Mid-century"></label>
    <datalist id="styleList">${STYLES.map((x) => `<option value="${esc(x)}">`).join("")}</datalist>
    <label>Bio <input name="bio" maxlength="160" value="${esc(p.bio || "")}" placeholder="One line about how you thrift"></label>
    <label>Favorite shops <small class="muted">(up to 3)</small></label>
    ${[0, 1, 2].map((i) => `<input name="fav${i}" list="allShops" value="${esc(favNames[i] || "")}" placeholder="Shop ${i + 1}">`).join("")}
    <datalist id="allShops">${state.stores.map((x) => `<option value="${esc(x.name)}">`).join("")}</datalist>
    <label>Hunting for <small class="muted">(comma separated, up to 8: friends can answer with a find)</small>
      <input name="wish" maxlength="300" value="${esc((p.wishlist || []).join(", "))}" placeholder="Pyrex bowls, Levi's 501 W32, cane chairs"></label>
    <label class="mini-sw"><input type="checkbox" name="extras" ${p.show_extras === false ? "" : "checked"}> Show my badges and neighborhood on my profile</label>
    <p class="fine">Your name, photo, style, bio, favorite shops, wishlist, finds and posted crawls are public. Donations stay private unless you tick "Show on my profile".</p>
    <button class="pill tomato">Save</button></form>`;
  dlg.onclick = (e) => { if (e.target.closest("[data-x=back]")) renderMe(dlg); else if (e.target === dlg) dlg.close(); };
  const f = $("#profForm");
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = f.querySelector(".tomato"); btn.disabled = true;
    try {
      const fields = {
        display_name: f.name.value.trim(), home_area: f.home.value || null, style: f.style.value.trim() || null, bio: f.bio.value.trim() || null,
        fav_stores: [0, 1, 2].map((i) => state.stores.find((x) => x.name === f[`fav${i}`].value)?.id).filter(Boolean),
        wishlist: f.wish.value.split(",").map((w) => w.trim()).filter(Boolean).slice(0, 8).map((w) => w.slice(0, 40)),
        show_extras: f.extras.checked,
      };
      // Private means not stored, not just hidden: drop the neighborhood and badges from the public row.
      if (!fields.show_extras) Object.assign(fields, { home_area: null, badges: [], stats: {} });
      if (f.photo.files[0]) [fields.avatar] = await db.uploadPhotos(state.user.id, [f.photo.files[0]]);
      await db.updateProfile(state.user.id, fields);
      state.profile = await db.getProfile(state.user.id);
      updateMeButtons();
      toast("Saved");
      renderMe(dlg);
    } catch (err) { btn.disabled = false; toast(`Couldn't save: ${err.message || err}`); }
  });
}

async function postMyCrawl() {
  const name = (state.crawlMeta?.name || "My thrift crawl").slice(0, 60);
  try { await db.postCrawl({ name, stops: state.crawl.slice(0, 12) }); toast("Posted to your profile"); refreshMe(); }
  catch (err) { toast(`Couldn't post: ${err.message || err}`); }
}

function updateMeButtons() {
  const p = state.profile;
  $("#acctBtn .lbl").textContent = state.user ? `@${p?.display_name || "me"}` : "Sign in";
  $("#meAv").innerHTML = state.user ? avatarHtml(p, "avsm") : `<span class="avsm">☻</span>`;
  $("#meAv").setAttribute("aria-label", state.user ? "Your profile" : "Sign in");
}

function openAdmin() {
  const dlg = $("#acctDlg");
  dlg.innerHTML = `<div class="me"><header><h2>Admin</h2><button class="link" type="button" data-x="back">Back</button></header>
    <div class="btnrow"><button class="pill" type="button" data-x="finds">Reported finds</button><button class="pill" type="button" data-x="events">Event suggestions</button></div>
    <div id="pendingShops"><p class="fine">No new shops waiting.</p></div><div id="feedbackBox"><p class="fine">No new feedback.</p></div></div>`;
  dlg.onclick = (e) => {
    const x = e.target.closest("[data-x]")?.dataset.x;
    if (x === "back") renderMe(dlg);
    else if (x === "finds") { dlg.close(); openCommunity("finds"); }
    else if (x === "events") { dlg.close(); openCommunity("events"); }
    else if (e.target === dlg) dlg.close();
  };
  if (!dlg.open) dlg.showModal();
  renderPendingShops(); renderFeedback();
}

async function renderFeedback() {
  const box = $("#feedbackBox");
  let rows = [];
  try { rows = await db.getFeedback(); } catch { return; }
  if (!box || !rows.length) return;
  const K = { idea: "💡", bug: "🐞", shop: "🏷️", other: "💬" };
  box.innerHTML = `<h3 class="sub">Feedback (${rows.length})</h3><ul class="evlist">${rows.map((r) => `<li class="pend">
    <small>${K[r.kind] || ""} ${esc(new Date(r.created_at).toLocaleDateString())}${r.email ? ` · <a href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : ""}</small>
    <p>${esc(r.message)}</p><button type="button" class="pill ghost" data-fdone="${r.id}">Done</button></li>`).join("")}</ul>`;
  box.onclick = async (e) => {
    const b = e.target.closest("[data-fdone]");
    if (!b) return;
    try { await db.setFeedbackDone(+b.dataset.fdone); renderFeedback(); } catch (err) { toast(`Couldn't update: ${err.message || err}`); }
  };
}

async function renderPendingShops() {
  const box = $("#pendingShops");
  let rows = [];
  try { rows = await db.pendingShops(); } catch { return; }
  if (!box || !rows.length) return;
  box.innerHTML = `<h3 class="sub">New shops waiting for your OK (${rows.length})</h3><ul class="evlist">${rows.map((r) => {
    const near = state.stores.filter(hasPin).map((s) => [s, milesBetween(r, s)]).filter(([s, d]) => d < 0.05 || (d < 0.5 && similarName(r.name, s.name)));
    return `<li class="pend"><b>${esc(r.name)}</b><small>${esc(r.types.map((t) => TYPE_LABELS[t] || t).join(", "))}${r.price_level ? ` · ${esc(r.price_level)}` : ""} · ${esc([r.address, r.city].filter(Boolean).join(", "))}</small>
      ${r.notes ? `<p class="fine">${esc(r.notes)}</p>` : ""}${r.photo ? `<img class="subphoto" src="${esc(db.photoUrl(r.photo))}" alt="">` : ""}
      ${near.length ? `<p class="fine">⚠️ Maybe a duplicate of ${near.map(([s]) => esc(s.name)).join(", ")}</p>` : ""}
      <p class="fine"><a href="https://www.google.com/maps/search/?api=1&query=${r.lat},${r.lng}" target="_blank" rel="noopener">See the pin</a></p>
      <div class="btnrow"><button type="button" class="pill" data-ok="${r.id}">Approve</button><button type="button" class="pill ghost" data-no="${r.id}">Reject</button></div></li>`;
  }).join("")}</ul><p class="fine">Approved shops are added to the map by the daily data job.</p>`;
  box.onclick = async (e) => {
    const b = e.target.closest("[data-ok],[data-no]");
    if (!b) return;
    try { await db.setShopStatus(+(b.dataset.ok || b.dataset.no), b.dataset.ok ? "approved" : "rejected"); toast(b.dataset.ok ? "Approved" : "Rejected"); renderPendingShops(); }
    catch (err) { toast(`Couldn't update: ${err.message || err}`); }
  };
}

function openRequest(kind, s) {
  if (!db.sb || !state.user) { openAccount(); return; }
  const dlg = $("#acctDlg");
  dlg.innerHTML = `<form id="req"><h2>${kind === "add" ? "Suggest a shop" : `Report: ${esc(s.name)}`}</h2>
    ${kind === "add" ? "" : `<div class="chips"><label class="chip"><input type="radio" name="kind" value="fix" checked><span>Info is wrong</span></label><label class="chip"><input type="radio" name="kind" value="closed"><span>It closed</span></label></div>`}
    <textarea name="message" rows="4" required minlength="3" maxlength="2000" placeholder="${kind === "add" ? "Name, address, what they sell" : "What's off? Hours, address, type…"}"></textarea>
    <div class="btnrow"><button class="pill">Send</button><button class="link" type="button" data-close>Cancel</button></div></form>`;
  $("#req").addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try { await db.submitRequest(fd.get("kind") || kind, fd.get("message"), s?.id); toast("Thanks, sent!"); dlg.close(); }
    catch (err) { toast(`Couldn't send: ${err.message || err}`); }
  });
  dlg.querySelector("[data-close]").addEventListener("click", () => dlg.close());
  if (!dlg.open) dlg.showModal();
}

async function acceptJoin(id, token) {
  try {
    if (await db.joinList(id, token)) {
      state.lists = await db.getMyLists(state.user?.id || (await db.sb.auth.getUser()).data.user.id);
      toast("You can now edit this list together");
      const l = state.lists.find((x) => x.id === id);
      if (l) { const d = $("#listsDlg"); if (!d.open) d.showModal(); openListDetail(l, true); }
    } else toast("That invite link isn't valid anymore");
  } catch (err) { toast(`Couldn't join: ${err.message || err}`); }
}

async function onAuth(session) {
  state.user = session?.user || null;
  state.profile = state.user ? await db.ensureProfile(state.user) : null;
  updateMeButtons();
  state.flags = {};
  state.lists = [];
  if (state.user) {
    try { [state.flags, state.lists] = await Promise.all([db.getFlags(), db.getMyLists(state.user.id)]); }
    catch (err) { console.warn("Couldn't load saved shops", err); }
    const pj = localStorage.getItem("tl.pendingJoin");
    if (pj) { localStorage.removeItem("tl.pendingJoin"); acceptJoin(...JSON.parse(pj)); }
  }
  renderList();
  if (state.selected) openDetail(state.byId[state.selected]);
}

// ---------- location ----------
function locate() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) { toast("Location isn't available"); return resolve(); }
    navigator.geolocation.getCurrentPosition((p) => {
      state.origin = { lat: p.coords.latitude, lng: p.coords.longitude };
      $("#locBtn").textContent = "📍 From you";
      renderList();
      updateCrawlLayer();
      resolve();
    }, () => { toast("Couldn't get your location"); resolve(); }, { enableHighAccuracy: false, timeout: 10000 });
  });
}

// ---------- wire up ----------
$("#q").addEventListener("input", (e) => { state.f.q = e.target.value.trim(); renderList(); });
$("#sort").value = state.f.sort;
document.querySelector(".modes").addEventListener("click", (e) => {
  const b = e.target.closest("[data-mode]");
  if (!b || b.dataset.mode === state.mode) return;
  setMode(b.dataset.mode);
});
function setMode(mode) {
  if (mode === state.mode) return;
  state.mode = mode;
  localStorage.setItem("tl.mode", state.mode);
  closeDetail();
  legend();
  renderList();
}
$("#sort").addEventListener("change", (e) => { state.f.sort = e.target.value; saveFilters(); renderList(); });
$("#filtersBtn").addEventListener("click", openFilters);
$("#listsBtn").addEventListener("click", openLists);
$("#listChip").addEventListener("click", (e) => {
  if (e.target.closest("#clearListView")) { state.viewList = null; renderList(); }
});
$("#acctBtn").addEventListener("click", openAccount);
$("#filtersBtn2").addEventListener("click", openFilters);
$("#list").addEventListener("click", (e) => { if (e.target.closest("#addShopLink")) openAddShop(); });
$("#eventsBtn").addEventListener("click", () => openCommunity());
// phone tab bar: Explore / Lists / Crawl / Me
const tabActions = { events: () => openCommunity(), lists: openLists, about: openAbout };
document.querySelector(".tabbar").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tab]");
  if (!b) return;
  if (b.dataset.tab === "explore") {
    document.querySelectorAll("dialog[open]").forEach((d) => d.close());
    closeDetail();
    $("#list").scrollTop = 0;
    return;
  }
  tabActions[b.dataset.tab]();
  setTab(b.dataset.tab);
});
function setTab(name) {
  document.querySelectorAll(".tabbar [data-tab]").forEach((t) => t.classList.toggle("on", t.dataset.tab === name));
}
// Phone: the tab sheets open without blocking the page, so the tab bar under them stays usable.
const phone = matchMedia("(max-width: 420px)");
const TAB_SHEETS = ["#listsDlg", "#eventsDlg", "#aboutDlg"];
for (const sel of TAB_SHEETS) {
  const d = $(sel), modal = d.showModal.bind(d);
  d.showModal = () => {
    if (!phone.matches) return modal();
    document.querySelectorAll("dialog.tabsheet[open]").forEach((o) => o !== d && o.close());
    d.classList.add("tabsheet");
    document.body.classList.add("tabsheet-open");
    d.show();
    d.focus({ preventScroll: true });
  };
  d.addEventListener("close", () => {
    d.classList.remove("tabsheet");
    if (!document.querySelector("dialog.tabsheet[open]")) document.body.classList.remove("tabsheet-open");
  });
}
document.addEventListener("click", (e) => {
  if (e.target === document.body && document.body.classList.contains("tabsheet-open")) document.querySelectorAll("dialog.tabsheet[open]").forEach((d) => d.close());
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") document.querySelectorAll("dialog.tabsheet[open]").forEach((d) => d.close()); });
// Focus the sheet itself on open, not its first button (which drew a focus box on Close).
document.querySelectorAll("dialog").forEach((d) => {
  d.tabIndex = -1;
  const open = d.showModal.bind(d);
  d.showModal = () => { open(); d.focus({ preventScroll: true }); };
});
document.querySelectorAll("dialog").forEach((d) => d.addEventListener("close", () => {
  if (!document.querySelector("dialog[open]")) setTab("explore");
}));
$("#locBtn").addEventListener("click", locate);
$("#aboutBtn").addEventListener("click", openAbout);
$("#meAv").addEventListener("click", openAccount);

// ---------- About ----------
function openAbout() {
  const dlg = $("#aboutDlg");
  dlg.innerHTML = `<form method="dialog" class="abclose"><h2>About</h2><button class="link">Close</button></form>${ABOUT_HTML}`;
  const f = dlg.querySelector("#fbForm");
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(f);
    const btn = f.querySelector("button");
    if (!db.sb) { toast("Feedback needs the database connection"); return; }
    btn.disabled = true;
    try {
      await db.sendFeedback({ kind: fd.get("kind"), message: String(fd.get("message")).trim(), email: String(fd.get("email") || "").trim() || null });
      f.innerHTML = `<p class="thanks">Thank you! 💛 Got it.</p>`;
    } catch (err) { toast(`Couldn't send: ${err.message || err}`); btn.disabled = false; }
  });
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
}
document.querySelectorAll("dialog").forEach((d) => d.addEventListener("click", (e) => { if (e.target === d) d.close(); }));
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) closeDetail(); });

// /start/ is the page to add to a Home Screen: it has no manifest, so iOS keeps the whole link, note included
// (see sharePages.js). The icon reopens that link every time, so remember here once the note has been opened.
async function showNote(note) {
  const start = location.pathname.endsWith("/start/");
  const link = location.search + location.hash;
  const seen = start && localStorage.getItem("tl.noteSeen") === link;
  if (!seen) await openNote(note, { start });
  if (start) localStorage.setItem("tl.noteSeen", link);
  history.replaceState(null, "", import.meta.env.BASE_URL + (seen ? "" : location.search));
}

async function init() {
  const note = readNote(location.hash);
  const loading = loadStores();
  if (note) await showNote(note); // before anything else, so the app does not show first
  legend();
  loadEvents();
  loadGood();
  state.stores = await loading;
  state.byId = Object.fromEntries(state.stores.map((s) => [s.id, s]));
  const shared = new URLSearchParams(location.search).get("crawl");
  if (shared) {
    state.crawl = shared.split(",").filter((id) => state.byId[id]).slice(0, MAX_STOPS);
    saveCrawl();
    state.crawlMeta = { mode: "custom", name: "Your crawl", shared: true };
    saveMeta();
    history.replaceState(null, "", location.pathname);
  }
  state.crawl = state.crawl.filter((id) => state.byId[id]);
  renderCrawlCount();
  renderList();
  updateCrawlLayer();
  if (shared && note) localStorage.setItem("tl.crawlBanner", "new"); // after a note the app comes first, then the crawl
  renderCrawlBanner();
  if (shared && !note) openCrawl();
  const sharedShop = new URLSearchParams(location.search).get("shop");
  const sharedGuide = new URLSearchParams(location.search).get("guide");
  if (sharedGuide && guideById[sharedGuide]) { history.replaceState(null, "", location.pathname); openGuide(sharedGuide); }
  const arrivedWithLink = note || shared || sharedShop || sharedGuide || new URLSearchParams(location.search).get("list");
  if (!arrivedWithLink && $("#crawlBanner").hidden && !localStorage.getItem("tl.welcomed")) openWelcome();
  if (sharedShop && state.byId[sharedShop]) {
    history.replaceState(null, "", location.pathname);
    select(sharedShop, { fly: true, scroll: true });
  }
  const sharedList = new URLSearchParams(location.search).get("list");
  const join = new URLSearchParams(location.search).get("join"), joinTok = new URLSearchParams(location.search).get("t");
  if (db.sb) {
    db.sb.auth.onAuthStateChange((_e, session) => { setTimeout(() => onAuth(session), 0); });
    state.ratings = await db.getRatings();
    renderList();
    if (join && joinTok) {
      history.replaceState(null, "", location.pathname);
      const { data } = await db.sb.auth.getSession();
      if (!data.session) { localStorage.setItem("tl.pendingJoin", JSON.stringify([join, joinTok])); toast("Sign in to start editing this list together"); openAccount(); }
      else await acceptJoin(join, joinTok);
    }
    if (sharedList) {
      history.replaceState(null, "", location.pathname);
      await db.sb.auth.getSession();
      openSharedList(sharedList);
    }
  }
}
init();
if (import.meta.env.DEV) window.__tl = { state, db, renderMe, openProfile, openAdmin, renderEditProfile, openAbout, openWelcome, openFilters, openCrawlChooser, openWizard, openCrawlResult, openLists, openEvents, openSuggestEvent, openGuide, openListDetail, openAccount, openRequest, openPostFind, select, setMode, toggleCrawl, impactCard, confetti, map, ev, openAddShop, renderPendingShops, openCommunity, openFind, openProfile, soc };

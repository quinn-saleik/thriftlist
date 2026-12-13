// Three candidate looks. Each sets page colors (CSS, keyed by data-theme), map colors and pin colors.
// Once one is picked, the others can be deleted.

export const THEMES = {
  paper: {
    name: "A · Paper Diner",
    blurb: "Cream paper, mustard and tomato, chunky offset shadows. Warm and retro.",
    kinds: { vintage: "#e4572e", thrift: "#2a9d8f", both: "#f2b134", antique: "#8e5572", resale: "#f08aa6" },
    pinStroke: "#2b1d14", pinShadow: "#2b1d14", labelHalo: "#fffaf0", labelColor: "#2b1d14", route: "#2b1d14",
    map: {
      paper: "#f6ecd6", ink: "#2b1d14", inkSoft: "#6b5444", water: "#8fd3d0", waterLine: "#5fb7b2", waterLabel: "#2f7f79",
      park: "#cfe6a8", wood: "#bfdc98", residential: "#f1e3c4", building: "#ead6b0",
      road: "#fffaf0", roadCase: "#e2cfa8", major: "#ffd789", majorCase: "#d9a441",
      motorway: "#f59d72", motorwayCase: "#b7542f", rail: "#c9b08a",
    },
  },
  night: {
    name: "B · Night Market",
    blurb: "Dark map, neon pins that glow. Feels like a late-night flea under string lights.",
    kinds: { vintage: "#ff4f9a", thrift: "#35e0e0", both: "#d8ff3e", antique: "#b98cff", resale: "#ffa24f" },
    pinStroke: "#0b0a1a", pinShadow: null, labelHalo: "#14122b", labelColor: "#f4efe6", route: "#d8ff3e",
    map: {
      paper: "#14122b", ink: "#e9e4ff", inkSoft: "#8d86b8", water: "#0d2a45", waterLine: "#1b4d73", waterLabel: "#5aa6d6",
      park: "#16302a", wood: "#142a25", residential: "#191636", building: "#221f45",
      road: "#2a2652", roadCase: "#14122b", major: "#4a3f8f", majorCase: "#14122b",
      motorway: "#ff4f9a", motorwayCase: "#14122b", rail: "#3a3570",
    },
  },
  riso: {
    name: "C · Riso Zine",
    blurb: "Two-ink risograph print: hot pink and blue on newsprint, square edges, mono type.",
    kinds: { vintage: "#ff48b0", thrift: "#1d3fbb", both: "#ffe800", antique: "#00a95c", resale: "#ff6c2f" },
    pinStroke: "#1d3fbb", pinShadow: "#ff48b0", labelHalo: "#f3f0e8", labelColor: "#1d3fbb", route: "#ff48b0",
    map: {
      paper: "#f3f0e8", ink: "#1d3fbb", inkSoft: "#5a6fbf", water: "#b9c6f2", waterLine: "#1d3fbb", waterLabel: "#1d3fbb",
      park: "#ffd1ea", wood: "#ffe3f2", residential: "#ece8df", building: "#e2ddd2",
      road: "#ffffff", roadCase: "#c9c3b6", major: "#ffe800", majorCase: "#1d3fbb",
      motorway: "#ff48b0", motorwayCase: "#1d3fbb", rail: "#9aa7d8",
    },
  },
};

export function pickTheme() {
  const q = new URLSearchParams(location.search).get("theme");
  const id = THEMES[q] ? q : THEMES[localStorage.getItem("tl.theme")] ? localStorage.getItem("tl.theme") : "paper";
  localStorage.setItem("tl.theme", id);
  document.documentElement.dataset.theme = id;
  const t = THEMES[id];
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t.map.paper);
  return { id, ...t };
}

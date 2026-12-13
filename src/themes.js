// The app's look: map colors and pin colors (page colors live in style.css).
// Quinn picked "Paper Diner" (2026-12-13). Add another entry here to try a new look via ?theme=<id>.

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

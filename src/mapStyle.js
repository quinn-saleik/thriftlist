// A custom, simple, "kitschy" MapLibre style on free OpenFreeMap vector tiles (no key, no billing).
// Palette lives in one object so the whole look can be re-themed in one place.

export const PALETTE = {
  paper: "#f6ecd6",
  ink: "#2b1d14",
  inkSoft: "#6b5444",
  water: "#8fd3d0",
  park: "#cfe6a8",
  wood: "#bfdc98",
  residential: "#f1e3c4",
  building: "#ead6b0",
  road: "#fffaf0",
  roadCase: "#e2cfa8",
  major: "#ffd789",
  majorCase: "#d9a441",
  motorway: "#f59d72",
  motorwayCase: "#b7542f",
  rail: "#c9b08a",
};

const P = PALETTE;
const OFM = "https://tiles.openfreemap.org";
const roadClass = (classes) => ["match", ["get", "class"], classes, true, false];
const w = (stops) => ["interpolate", ["exponential", 1.5], ["zoom"], ...stops];

export function buildStyle() {
  return {
    version: 8,
    name: "ThriftList Paper",
    glyphs: `${OFM}/fonts/{fontstack}/{range}.pbf`,
    sources: { omt: { type: "vector", url: `${OFM}/planet` } },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": P.paper } },
      { id: "residential", type: "fill", source: "omt", "source-layer": "landuse",
        filter: ["==", ["get", "class"], "residential"], paint: { "fill-color": P.residential, "fill-opacity": 0.7 } },
      { id: "wood", type: "fill", source: "omt", "source-layer": "landcover",
        filter: ["==", ["get", "class"], "wood"], paint: { "fill-color": P.wood, "fill-opacity": 0.5 } },
      { id: "park", type: "fill", source: "omt", "source-layer": "park", paint: { "fill-color": P.park } },
      { id: "water", type: "fill", source: "omt", "source-layer": "water",
        paint: { "fill-color": P.water, "fill-outline-color": "#5fb7b2" } },
      { id: "waterway", type: "line", source: "omt", "source-layer": "waterway",
        paint: { "line-color": P.water, "line-width": w([10, 1, 16, 4]) } },
      { id: "building", type: "fill", source: "omt", "source-layer": "building", minzoom: 14,
        paint: { "fill-color": P.building, "fill-outline-color": P.roadCase } },
      { id: "rail", type: "line", source: "omt", "source-layer": "transportation",
        filter: ["==", ["get", "class"], "rail"], minzoom: 11,
        paint: { "line-color": P.rail, "line-width": 1.2, "line-dasharray": [3, 3] } },

      { id: "minor-case", type: "line", source: "omt", "source-layer": "transportation", minzoom: 12,
        filter: roadClass(["minor", "service", "tertiary"]), layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": P.roadCase, "line-width": w([12, 1.5, 18, 22]) } },
      { id: "minor", type: "line", source: "omt", "source-layer": "transportation", minzoom: 12,
        filter: roadClass(["minor", "service", "tertiary"]), layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": P.road, "line-width": w([12, 0.8, 18, 18]) } },
      { id: "major-case", type: "line", source: "omt", "source-layer": "transportation", minzoom: 7,
        filter: roadClass(["primary", "secondary", "trunk"]), layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": P.majorCase, "line-width": w([7, 1, 18, 28]) } },
      { id: "major", type: "line", source: "omt", "source-layer": "transportation", minzoom: 7,
        filter: roadClass(["primary", "secondary", "trunk"]), layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": P.major, "line-width": w([7, 0.5, 18, 24]) } },
      { id: "motorway-case", type: "line", source: "omt", "source-layer": "transportation",
        filter: roadClass(["motorway"]), layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": P.motorwayCase, "line-width": w([5, 1.5, 18, 32]) } },
      { id: "motorway", type: "line", source: "omt", "source-layer": "transportation",
        filter: roadClass(["motorway"]), layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": P.motorway, "line-width": w([5, 0.8, 18, 26]) } },

      { id: "road-label", type: "symbol", source: "omt", "source-layer": "transportation_name", minzoom: 13,
        layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"],
          "text-size": 11 },
        paint: { "text-color": P.inkSoft, "text-halo-color": P.road, "text-halo-width": 1.5 } },
      { id: "water-label", type: "symbol", source: "omt", "source-layer": "water_name",
        layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Italic"], "text-size": 12 },
        paint: { "text-color": "#2f7f79", "text-halo-color": P.water, "text-halo-width": 1 } },
      { id: "place-small", type: "symbol", source: "omt", "source-layer": "place", minzoom: 11,
        filter: ["match", ["get", "class"], ["suburb", "neighbourhood", "quarter"], true, false],
        layout: { "text-field": ["upcase", ["get", "name"]], "text-font": ["Noto Sans Bold"], "text-size": 10,
          "text-letter-spacing": 0.15 },
        paint: { "text-color": P.inkSoft, "text-halo-color": P.paper, "text-halo-width": 2 } },
      { id: "place-town", type: "symbol", source: "omt", "source-layer": "place", minzoom: 7,
        filter: ["match", ["get", "class"], ["town", "village"], true, false],
        layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": w([8, 11, 13, 15]) },
        paint: { "text-color": P.ink, "text-halo-color": P.paper, "text-halo-width": 2 } },
      { id: "place-city", type: "symbol", source: "omt", "source-layer": "place",
        filter: ["==", ["get", "class"], "city"],
        layout: { "text-field": ["upcase", ["get", "name"]], "text-font": ["Noto Sans Bold"],
          "text-size": w([6, 13, 12, 20]), "text-letter-spacing": 0.08 },
        paint: { "text-color": P.ink, "text-halo-color": P.paper, "text-halo-width": 2.5 } },
    ],
  };
}

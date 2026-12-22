// Screenshots each theme on desktop and iPhone. Run by .github/workflows/previews.yml.
const { chromium, devices } = require("playwright");
const BASE = "http://localhost:4173/thriftlist/";
const VIEWS = { metro: "36.17,-86.78,10.2", east: "36.19,-86.745,13.2" };
(async () => {
  const b = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  for (const theme of ["paper"]) {
    for (const [dev, opts] of [["desktop", { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }], ["iphone", devices["iPhone 14"]]]) {
      const ctx = await b.newContext({ ...opts, geolocation: undefined });
      await ctx.addInitScript(() => localStorage.setItem("tl.welcomed", "1")); // skip the first-visit sheet
      const p = await ctx.newPage();
      p.on("pageerror", (e) => console.log(theme, dev, "ERR", e.message));
      for (const [vname, v] of Object.entries(VIEWS)) {
        await p.goto(`${BASE}?theme=${theme}&view=${v}`);
        await p.waitForSelector(".card");
        await p.waitForLoadState("networkidle");
        await p.waitForTimeout(2500);
        await p.screenshot({ path: `previews/${theme}-${dev}-${vname}.png` });
      }
      await p.fill("#q", "Lykke");
      await p.waitForTimeout(300);
      await p.click(".card >> nth=0");
      await p.waitForTimeout(3000);
      await p.screenshot({ path: `previews/${theme}-${dev}-detail.png` });
      await p.goto(`${BASE}?theme=${theme}&crawl=tn-0001,tn-0003,tn-0010,tn-0020`);
      await p.waitForTimeout(800);
      await p.screenshot({ path: `previews/${theme}-${dev}-crawl-route.png` });
      await p.click("#editRoute"); // shared links open the route list; the planner is one tap further
      await p.click("#opt");
      await p.waitForTimeout(3000);
      await p.screenshot({ path: `previews/${theme}-${dev}-crawl.png` });
      await ctx.close();
    }
  }
  await b.close();
})();

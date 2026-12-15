import { defineConfig } from "vite";
import sharePages from "./scripts/sharePages.js";

// GitHub Pages serves the app at /<repo>/. Override with BASE_PATH for a custom domain ("/").
const site = process.env.SITE_URL ?? "https://quinn-saleik.github.io";
export default defineConfig({
  base: process.env.BASE_PATH ?? "/thriftlist/",
  plugins: [sharePages({ site })],
});

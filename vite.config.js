import { defineConfig } from "vite";

// GitHub Pages serves the app at /<repo>/. Override with BASE_PATH for a custom domain ("/").
export default defineConfig({
  base: process.env.BASE_PATH ?? "/thriftlist/",
});

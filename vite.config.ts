import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// NeoShowcase serves this build as a static SPA with history fallback enabled.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: "dist",
  },
});

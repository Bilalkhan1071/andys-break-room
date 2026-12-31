import { defineConfig } from "vite";

export default defineConfig({
  base: "./", // works from any static host or sub-folder
  worker: { format: "es" },
  build: { target: "es2023", chunkSizeWarningLimit: 6000 },
});

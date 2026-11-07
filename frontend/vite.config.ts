import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

const api = process.env.COREX_API ?? "http://localhost:5080";

// During development Vite proxies API, uploads and SEO files to the ASP.NET Core backend.
// `npm run build` writes straight into the API's wwwroot so one deployment serves everything.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": { target: api, changeOrigin: false },
      "/uploads": { target: api, changeOrigin: false },
      "/og-image": { target: api, changeOrigin: false },
      "/sitemap.xml": { target: api, changeOrigin: false },
      "/robots.txt": { target: api, changeOrigin: false },
    },
  },
  build: {
    outDir: "../backend/CoreX.Api/wwwroot",
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
  },
});

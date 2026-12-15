import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The interface is served by the local server at http://127.0.0.1:4567/
export default defineConfig({
  plugins: [react()],
  base: "./",
  server: { proxy: { "/api": "http://127.0.0.1:4567" } },
});

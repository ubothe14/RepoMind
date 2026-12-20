import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

export default defineConfig({
  root: "apps/web",
  plugins: [react(), tailwind()],
  // Resolve lazy editor dependencies at startup to avoid reloading an open chat.
  optimizeDeps: {
    include: [
      "@xyflow/react",
      "@dagrejs/dagre",
      "monaco-editor/esm/vs/editor/editor.api",
      "monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution",
      "monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution",
    ],
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": { target: "http://127.0.0.1:4100", changeOrigin: false },
    },
  },
});

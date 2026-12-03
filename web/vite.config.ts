import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

const mod = (name: string) =>
  fileURLToPath(new URL(`./node_modules/${name}`, import.meta.url));

export default defineConfig({
  plugins: [react()],
  // The viewer reuses the desktop app's reading logic from ../src/lib.
  // Pin shared packages so that code resolves them from web/node_modules.
  resolve: {
    alias: {
      react: mod("react"),
      "react-dom": mod("react-dom"),
      "lucide-react": mod("lucide-react"),
    },
  },
  server: { proxy: { "/api": "http://127.0.0.1:3001" } },
  test: { include: ["server/**/*.test.ts", "src/**/*.test.ts"] },
  build: { target: "es2022" },
});

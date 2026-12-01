import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api/ocr/formula": { target: "https://func.hellovian.com", changeOrigin: true },
    },
  },
  test: { include: ["src/tests/**/*.test.{ts,tsx}"] },
});

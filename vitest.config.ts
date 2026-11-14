import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: ["src/lib/**"],
      exclude: [
        "src/lib/**/*.d.ts",
        "src/lib/lovable-error-reporting.ts",
        "src/lib/error-capture.ts",
      ],
      reporter: ["text-summary", "json-summary", "lcov"],
      // Ratchet: raise these when coverage improves, never lower them.
      thresholds: { lines: 65, statements: 62, branches: 55, functions: 55 },
    },
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});

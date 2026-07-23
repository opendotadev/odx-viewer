import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Unit-test config, kept separate from vite.config.ts (which carries the dev proxy). jsdom gives the
// component tests a DOM; the setup file wires in @testing-library/jest-dom matchers and auto-cleanup.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
  },
});

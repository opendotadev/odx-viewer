// Vitest setup, run before every test file (see vitest.config.ts).
// Adds @testing-library/jest-dom matchers (toBeInTheDocument, etc.) and unmounts React trees between
// tests so component tests stay isolated.
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// jsdom doesn't implement Element.scrollIntoView; the tree's reveal effect calls it, so stub it.
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = vi.fn();
}

afterEach(() => {
  cleanup();
});

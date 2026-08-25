import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

// vitest.config.ts doesn't set `test.globals: true`, so Testing Library's
// automatic afterEach(cleanup) registration (which checks for a global
// `afterEach`) never fires on its own — register it explicitly instead, so
// component tests don't leak DOM nodes between `it` blocks in the same file.
afterEach(() => {
  cleanup();
});

// jsdom implements no `window.matchMedia` at all (Batch 5A-2, Finding 4:
// investor-search-client.tsx's responsive view-mode default is the first
// thing in this codebase to need it). Defaults to `matches: false` ("not
// desktop-width") so every existing test's baseline behavior — which never
// cared about this — is completely unaffected; tests that specifically need
// to simulate a desktop-width viewport override `window.matchMedia`
// per-test via `vi.spyOn`/direct reassignment.
if (typeof window !== "undefined" && !window.matchMedia) {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, expect } from "vitest";
import { installIntersectionObserver, observers } from "./intersection-observer";

beforeEach(installIntersectionObserver);

afterEach(() => {
  cleanup();
  // Every test doubles as a leak test: after unmounting, nothing may still be observed.
  expect(observers.live).toHaveLength(0);
});

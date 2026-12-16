import { describe, expect, it, vi } from "vitest";
import { observe } from "../src/observer";
import { observers, scrollTo, settle } from "./intersection-observer";

const config = { root: null, rootMargin: "0px", threshold: 0 };

function element(top = 1000, height = 100): HTMLElement {
  const node = document.createElement("div");
  node.dataset.top = String(top);
  node.dataset.height = String(height);
  document.body.append(node);
  return node;
}

describe("observer manager", () => {
  it("shares one observer between elements with the same config", () => {
    const stops = Array.from({ length: 50 }, () => observe(element(), config, vi.fn()));
    expect(observers.created).toBe(1);
    expect(observers.watched).toBe(50);
    stops.forEach((stop) => stop());
    expect(observers.live).toHaveLength(0);
  });

  it("uses separate observers for a different margin, threshold or root", () => {
    const stops = [
      observe(element(), config, vi.fn()),
      observe(element(), { ...config, rootMargin: "10px" }, vi.fn()),
      observe(element(), { ...config, threshold: 0.5 }, vi.fn()),
      observe(element(), { ...config, root: element() }, vi.fn()),
    ];
    expect(observers.created).toBe(4);
    stops.forEach((stop) => stop());
  });

  it("disconnects only after the last element leaves, and can start again", () => {
    const first = observe(element(), config, vi.fn());
    const second = observe(element(), config, vi.fn());
    first();
    expect(observers.live).toHaveLength(1);
    second();
    expect(observers.live).toHaveLength(0);
    observe(element(), config, vi.fn())();
    expect(observers.created).toBe(2);
  });

  it("has an idempotent cleanup that does not affect a later observation", async () => {
    const node = element(0);
    const stop = observe(node, config, vi.fn());
    stop();
    const listener = vi.fn();
    const stopAgain = observe(node, config, listener);
    stop();
    await settle();
    expect(listener).toHaveBeenCalledWith(true);
    stopAgain();
  });

  it("replays the current state to late listeners on the same element", async () => {
    const node = element(0);
    const stop = observe(node, config, vi.fn());
    await settle();
    const late = vi.fn();
    const stopLate = observe(node, config, late);
    expect(late).not.toHaveBeenCalled();
    await settle();
    expect(late.mock.calls).toEqual([[true]]);
    stop();
    expect(observers.watched).toBe(1);
    stopLate();
  });

  it("does not notify listeners removed while notifying", async () => {
    const node = element(0);
    const second = vi.fn();
    const stopFirst = observe(node, config, () => stopSecond());
    const stopSecond = observe(node, config, second);
    await settle();
    expect(second).not.toHaveBeenCalled();
    stopFirst();
  });

  it("reports intersection only once the threshold is met", async () => {
    const listener = vi.fn();
    const stop = observe(element(1000, 100), { ...config, threshold: 0.5 }, listener);
    await scrollTo(220); // 20% inside: intersecting per spec, but below the threshold
    expect(listener).toHaveBeenLastCalledWith(false);
    await scrollTo(260);
    expect(listener).toHaveBeenLastCalledWith(true);
    stop();
  });

  it("leaves nothing behind when the config is invalid", () => {
    expect(() => observe(element(), { ...config, rootMargin: "2em" }, vi.fn())).toThrow(
      SyntaxError,
    );
    expect(observers.live).toHaveLength(0);
  });
});

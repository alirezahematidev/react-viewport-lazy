import { act, render } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  activateViewportTarget,
  deactivateViewportTarget,
  registerViewportTarget,
  scanViewportTargets,
  useViewportTarget,
} from "../src/dom";
import { observers, scrollTo, settle } from "./intersection-observer";

afterEach(() => document.body.replaceChildren());

function target(id: string, top = 2000): HTMLElement {
  const node = document.createElement("div");
  node.dataset.viewportLazy = id;
  node.dataset.top = String(top);
  return node;
}

function follow(id: string) {
  const seen: boolean[] = [];
  function Follower() {
    seen.push(useViewportTarget(id).isActive);
    return null;
  }
  const container = document.createElement("div");
  const view = render(<Follower />, { container, wrapper: StrictMode });
  return { seen, view, last: () => seen.at(-1) };
}

describe("named DOM targets", () => {
  it.each(["before", "after"])("can be registered %s a component subscribes", async (order) => {
    const node = target("products");
    document.body.append(node);
    let unregister = order === "before" ? registerViewportTarget("products", node) : undefined;
    const follower = follow("products");
    unregister ??= registerViewportTarget("products", node);
    await settle();
    expect(follower.last()).toBe(false);
    await scrollTo(1500);
    expect(follower.last()).toBe(true);
    unregister();
  });

  it("notifies only the followers of the target that activates", async () => {
    document.body.append(target("a", 0), target("b", 9000));
    const stop = scanViewportTargets();
    const a = follow("a");
    const b = follow("b");
    const before = b.seen.length;
    await settle();
    expect([a.last(), b.last()]).toEqual([true, false]);
    expect(b.seen).toHaveLength(before);
    expect(observers.created).toBe(1);
    stop();
  });

  it("can be activated and deactivated by name", () => {
    const stop = registerViewportTarget("x", target("x"), { timing: "manual", once: false });
    const follower = follow("x");
    act(() => void expect(activateViewportTarget("x")).toBe(true));
    expect(follower.last()).toBe(true);
    act(() => void deactivateViewportTarget("x"));
    expect(follower.last()).toBe(false);
    stop();
    follower.view.unmount();
    expect(activateViewportTarget("x")).toBe(false);
  });

  it("ignores a second element with the same name", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const first = target("dup");
    const stop = registerViewportTarget("dup", first);
    const stopSecond = registerViewportTarget("dup", target("dup"));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"dup"'));
    stopSecond();
    expect(observers.live[0]?.watched.has(first)).toBe(true);
    stop();
    warn.mockRestore();
  });

  it("does not take the name when the options are invalid", () => {
    const node = target("bad");
    expect(() => registerViewportTarget("bad", node, { rootMargin: "2em" })).toThrow(SyntaxError);
    const stop = registerViewportTarget("bad", node);
    expect(observers.watched).toBe(1);
    stop();
  });

  it("queries the document once, and only added subtrees when watching", async () => {
    document.body.append(target("a"));
    const query = vi.spyOn(Document.prototype, "querySelectorAll");
    const stop = scanViewportTargets(document, { watch: true });
    expect(observers.watched).toBe(1);

    const added = document.createElement("section");
    added.append(target("b"), target("c"));
    document.body.append(added);
    await settle();
    expect(observers.watched).toBe(3);

    added.remove();
    await settle();
    expect(observers.watched).toBe(1);

    document.body.append(document.body.firstElementChild!); // moving is not removing
    await settle();
    expect(observers.watched).toBe(1);

    const renamed = document.body.firstElementChild as HTMLElement;
    renamed.dataset.viewportLazy = "d";
    await settle();
    expect(activateViewportTarget("a")).toBe(false);
    expect(activateViewportTarget("d")).toBe(true);

    expect(query).toHaveBeenCalledTimes(1);
    query.mockRestore();
    stop();
  });

  it("lets a replacement element take over the name", async () => {
    const old = target("a");
    document.body.append(old);
    const stop = scanViewportTargets(document, { watch: true });
    const next = target("a");
    old.replaceWith(next);
    await settle();
    expect(observers.live[0]?.watched.has(next)).toBe(true);
    expect(observers.watched).toBe(1);
    stop();
  });
});

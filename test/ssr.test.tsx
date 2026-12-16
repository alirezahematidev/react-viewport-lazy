import { render } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ViewportLazy, useViewportActivation } from "../src";
import { useViewportTarget } from "../src/dom";
import { useViewportQuery } from "../src/query";
import { observers, settle } from "./intersection-observer";

const queryFn = vi.fn(async () => "data");

function Data() {
  const { status, isActive } = useViewportQuery(queryFn);
  return <i>{`${status}:${isActive}`}</i>;
}
function Named() {
  return <b>{String(useViewportTarget("ssr").isActive)}</b>;
}

const app = (
  <main>
    <ViewportLazy fallback={<span>skeleton</span>} data-top="0">
      <p>content</p>
    </ViewportLazy>
    <ViewportLazy strategy="data" data-top="0">
      <Data />
    </ViewportLazy>
    <ViewportLazy timing="immediate">
      <p>above the fold</p>
    </ViewportLazy>
    <Named />
  </main>
);

/** React separates adjacent text and marks Suspense boundaries with comments. */
const clean = (html: string) => html.replace(/<!--.*?-->/g, "");

/** Renders without any browser globals, as a server would. */
function renderOnServer() {
  for (const name of [
    "window",
    "document",
    "IntersectionObserver",
    "MutationObserver",
    "Element",
  ]) {
    vi.stubGlobal(name, undefined);
  }
  try {
    return renderToString(app);
  } finally {
    vi.unstubAllGlobals();
  }
}

afterEach(() => {
  queryFn.mockClear();
});

describe("server rendering", () => {
  it("renders fallbacks, active content, and runs no queries", () => {
    expect(clean(renderOnServer())).toBe(
      '<main><div data-top="0"><span>skeleton</span></div><div data-top="0"><i>idle:false</i></div>' +
        "<div><p>above the fold</p></div><b>false</b></main>",
    );
    expect(queryFn).not.toHaveBeenCalled();
  });

  it("hydrates without mismatches, then activates", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const onRecoverableError = vi.fn();
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = renderOnServer();
    const skeleton = container.querySelector("span");

    let root!: ReturnType<typeof hydrateRoot>;
    act(() => {
      root = hydrateRoot(container, app, { onRecoverableError });
    });
    expect(container.querySelector("span")).toBe(skeleton);

    await settle();
    expect(container.textContent).toBe("contentsuccess:trueabove the foldfalse");
    expect(queryFn).toHaveBeenCalledTimes(1);
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    act(() => root.unmount());
    container.remove();
    error.mockRestore();
  });

  it("imports without touching browser globals", async () => {
    vi.stubGlobal("window", undefined);
    vi.stubGlobal("document", undefined);
    vi.stubGlobal("IntersectionObserver", undefined);
    vi.resetModules();
    await expect(
      Promise.all([import("../src"), import("../src/query"), import("../src/dom")]),
    ).resolves.toHaveLength(3);
    vi.unstubAllGlobals();
  });
});

it("cleans up sections that mount and unmount conditionally", async () => {
  function Section() {
    const { ref } = useViewportActivation({});
    return <div ref={ref} />;
  }
  const view = render(<Section key="a" />);
  for (const key of ["b", "c", "d"]) view.rerender(<Section key={key} />);
  view.rerender(<></>);
  await settle();
  expect(observers.live).toHaveLength(0);
});

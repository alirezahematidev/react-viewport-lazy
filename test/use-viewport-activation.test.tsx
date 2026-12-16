import { act, render, screen } from "@testing-library/react";
import { StrictMode, useRef, useState, version } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  ViewportLazy,
  useViewportActivation,
  type ViewportActivation,
  type ViewportActivationOptions,
} from "../src";
import { observers, scrollThrough, scrollTo, settle } from "./intersection-observer";

function setup(
  options: ViewportActivationOptions = {},
  read: (a: ViewportActivation) => unknown = (a) => a.isActive,
) {
  const seen: unknown[] = [];
  let current!: ViewportActivation;
  function Section(props: ViewportActivationOptions) {
    const activation = useViewportActivation(props);
    current = activation;
    seen.push(read(activation));
    return <div ref={activation.ref} data-top="2000" />;
  }
  const view = render(<Section {...options} />);
  return {
    seen,
    view,
    update: (next: ViewportActivationOptions) => view.rerender(<Section {...next} />),
    get activation() {
      return current;
    },
  };
}

it("runs against the intended React version", () => {
  expect(version.split(".")[0]).toBe(process.env["EXPECTED_REACT"]);
});

describe("useViewportActivation", () => {
  it("activates within the default 200px margin, then stops observing", async () => {
    const { seen } = setup();
    await scrollTo(950);
    expect(seen).toEqual([false]);
    await scrollTo(1050);
    expect(seen).toEqual([false, true]);
    expect(observers.live).toHaveLength(0);
    await scrollTo(0);
    expect(seen).toEqual([false, true]);
  });

  it.each([
    [400, 750, 850],
    ["400px", 750, 850],
    ["50%", 750, 850],
    [0, 1150, 1250],
  ])("honours rootMargin %s", async (rootMargin, before, after) => {
    const { seen } = setup({ rootMargin });
    await scrollTo(before);
    expect(seen.at(-1)).toBe(false);
    await scrollTo(after);
    expect(seen.at(-1)).toBe(true);
  });

  it("ignores the margin with timing visible", async () => {
    const { seen } = setup({ timing: "visible" });
    await scrollTo(1150);
    expect(seen.at(-1)).toBe(false);
    await scrollTo(1250);
    expect(seen.at(-1)).toBe(true);
  });

  it("follows enter and exit when not once", async () => {
    const { seen } = setup({ once: false });
    await scrollTo(1500);
    await scrollTo(0);
    await scrollTo(1500);
    expect(seen).toEqual([false, true, false, true]);
  });

  it("keeps the last state after rapid changes", async () => {
    const { seen } = setup({ once: false });
    await settle();
    await scrollThrough(1500, 0, 1500, 0, 1500);
    expect(seen.at(-1)).toBe(true);
    await scrollThrough(0, 1500, 0);
    expect(seen.at(-1)).toBe(false);
  });

  it("activates when once even if the element has already left again", async () => {
    const { seen } = setup();
    await settle();
    await scrollThrough(1500, 0);
    expect(seen.at(-1)).toBe(true);
  });

  it("separates being visible from being in the activation area", async () => {
    const { seen } = setup({ once: false }, (a) => [a.isIntersecting, a.isVisible]);
    await scrollTo(1050);
    expect(seen.at(-1)).toEqual([true, false]);
    await scrollTo(1300);
    expect(seen.at(-1)).toEqual([true, true]);
    await scrollTo(0);
    expect(seen.at(-1)).toEqual([false, false]);
  });

  it("keeps tracking visibility after a once-only activation", async () => {
    const { seen } = setup({}, (a) => [a.isActive, a.isVisible]);
    await scrollTo(1300);
    expect(seen.at(-1)).toEqual([true, true]);
    await scrollTo(0);
    expect(seen.at(-1)).toEqual([true, false]);
  });

  it("does not render for fields that are not read", async () => {
    const { seen } = setup({ once: false }, () => "render");
    await scrollTo(1500);
    await scrollTo(0);
    expect(seen).toHaveLength(1);
  });

  it("supports manual timing, without observing anything", async () => {
    const harness = setup({ timing: "manual", once: false });
    await scrollTo(1500);
    expect(observers.created).toBe(0);
    expect(harness.seen.at(-1)).toBe(false);
    act(() => harness.activation.activate());
    expect(harness.seen.at(-1)).toBe(true);
    act(() => harness.activation.deactivate());
    expect(harness.seen.at(-1)).toBe(false);
  });

  it("activates by hand before there is an element to observe", async () => {
    let state!: ViewportActivation;
    function Section() {
      state = useViewportActivation({ once: false });
      return state.isActive ? <div ref={state.ref} data-top="2000" /> : null;
    }
    render(<Section />);
    await settle();
    act(() => state.activate());
    await settle();
    expect(state.isActive).toBe(true);
  });

  it("stays active by hand outside the area, until it has entered and left", async () => {
    const harness = setup({ once: false });
    act(() => harness.activation.activate()); // before the observer's first report
    await settle();
    expect(harness.seen.at(-1)).toBe(true);
    await scrollTo(1500);
    expect(harness.seen.at(-1)).toBe(true);
    await scrollTo(0);
    expect(harness.seen.at(-1)).toBe(false);
  });

  it("ignores deactivate while once, and says so", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const harness = setup();
    act(() => harness.activation.activate());
    act(() => harness.activation.deactivate());
    expect(harness.seen.at(-1)).toBe(true);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("deactivate()"));
    warn.mockRestore();
  });

  it("is active from the first render with timing immediate", () => {
    expect(setup({ timing: "immediate" }).seen).toEqual([true]);
    expect(observers.created).toBe(0);
  });

  it("applies options that change after mounting", async () => {
    const harness = setup({ rootMargin: 0 });
    await scrollTo(900);
    expect(harness.seen.at(-1)).toBe(false);
    harness.update({ rootMargin: 500 });
    expect(observers.live).toHaveLength(1);
    await settle();
    expect(harness.seen.at(-1)).toBe(true);
  });

  it("does not observe again when equal options are passed inline", () => {
    const harness = setup({ rootMargin: 10 });
    harness.update({ rootMargin: 10 });
    harness.update({ rootMargin: 10 });
    expect(observers.created).toBe(1);
  });

  it("returns stable ref and controls", async () => {
    const harness = setup();
    const { ref, activate, deactivate } = harness.activation;
    await scrollTo(1500);
    expect(harness.activation).toMatchObject({ isActive: true, ref, activate, deactivate });
  });

  it("observes a custom root whose ref attaches after the child's", async () => {
    let active = false;
    function Item({ root }: { root: React.RefObject<HTMLElement | null> }) {
      const { ref, isActive } = useViewportActivation({ root, rootMargin: 0 });
      active = isActive;
      return <li ref={ref} data-top="1000" />;
    }
    function List() {
      const root = useRef<HTMLUListElement>(null);
      return (
        <ul ref={root} data-testid="root">
          <Item root={root} />
        </ul>
      );
    }
    render(<List />);
    const root = screen.getByTestId("root");
    expect(observers.live.map((o) => o.root)).toEqual([root]);
    await scrollTo(900);
    expect(active).toBe(false);
    await scrollTo(900, root);
    expect(active).toBe(true);
  });

  it("observes an external target", async () => {
    const target = document.createElement("div");
    target.dataset.top = "0";
    document.body.append(target);
    let active = false;
    function Follower() {
      active = useViewportActivation({ target }).isActive;
      return null;
    }
    render(<Follower />);
    await settle();
    expect(active).toBe(true);
  });

  it("follows an element that mounts late, moves and unmounts", async () => {
    const seen: boolean[] = [];
    function Section({ show }: { show: string | null }) {
      const { ref, isActive } = useViewportActivation({ once: false });
      seen.push(isActive);
      return show ? <div key={show} ref={ref} data-top="0" /> : null;
    }
    const view = render(<Section show={null} />);
    await settle();
    expect(seen.at(-1)).toBe(false);
    view.rerender(<Section show="a" />);
    await settle();
    expect(seen.at(-1)).toBe(true);
    view.rerender(<Section show="b" />);
    await settle();
    expect(seen.at(-1)).toBe(true);
    expect(observers.watched).toBe(1);
    view.rerender(<Section show={null} />);
    await settle();
    expect(seen.at(-1)).toBe(false);
    expect(observers.live).toHaveLength(0);
  });

  it("works in Strict Mode", async () => {
    let active = false;
    function Section() {
      const activation = useViewportActivation({});
      active = activation.isActive;
      return <div ref={activation.ref} data-top="0" />;
    }
    const view = render(<Section />, { wrapper: StrictMode });
    expect(observers.watched).toBe(1);
    await settle();
    expect(active).toBe(true);
    view.unmount();
    expect(observers.live).toHaveLength(0);
  });

  it("does not re-render one section when another activates", async () => {
    const renders: Record<string, number> = { near: 0, far: 0 };
    function Content({ name }: { name: string }) {
      const { isActive } = useViewportActivation();
      renders[name]!++;
      return isActive;
    }
    render(
      <>
        <ViewportLazy strategy="data" data-top="0">
          <Content name="near" />
        </ViewportLazy>
        <ViewportLazy strategy="data" data-top="9000">
          <Content name="far" />
        </ViewportLazy>
      </>,
    );
    await settle();
    expect(renders).toEqual({ near: 2, far: 1 });
    expect(observers.created).toBe(1);
  });

  it("reads the nearest section, unless given options", async () => {
    const seen: Record<string, boolean> = {};
    function Inner() {
      seen["inherited"] = useViewportActivation().isActive;
      const own = useViewportActivation({});
      seen["own"] = own.isActive;
      return <i ref={own.ref} data-top="9000" />;
    }
    render(
      <ViewportLazy data-top="0">
        <ViewportLazy strategy="data" data-top="0">
          <Inner />
        </ViewportLazy>
      </ViewportLazy>,
    );
    await settle();
    expect(seen).toEqual({ inherited: true, own: false });
  });

  it("switches between its own and the inherited activation", async () => {
    let state!: ViewportActivation;
    let toggle!: () => void;
    function Inner() {
      const [own, setOwn] = useState(false);
      toggle = () => setOwn((v) => !v);
      state = useViewportActivation(own ? { timing: "manual" } : undefined);
      return <i>{String(state.isActive)}</i>;
    }
    render(
      <ViewportLazy data-top="0">
        <Inner />
      </ViewportLazy>,
    );
    await settle();
    expect(state.isActive).toBe(true);
    act(() => toggle());
    expect(state.isActive).toBe(false);
    act(() => toggle());
    expect(state.isActive).toBe(true);
  });

  it("keeps following after a render that also set state while rendering", async () => {
    // React 18 loses track of the snapshot here unless getSnapshot is a new function.
    const seen: boolean[] = [];
    function Section() {
      const { ref, isActive } = useViewportActivation({ once: false });
      const [previous, setPrevious] = useState(isActive);
      if (previous !== isActive) setPrevious(isActive);
      seen.push(isActive);
      return <div ref={ref} data-top="2000" />;
    }
    render(<Section />);
    await scrollTo(1500);
    expect(seen.at(-1)).toBe(true);
    await scrollTo(0);
    expect(seen.at(-1)).toBe(false);
  });

  describe("without IntersectionObserver", () => {
    const remove = () => Reflect.deleteProperty(globalThis, "IntersectionObserver");

    it("activates on mount by default", () => {
      remove();
      const { seen } = setup({}, (a) => [a.isActive, a.isVisible]);
      expect(seen.at(-1)).toEqual([true, true]);
    });

    it("waits for activate() when told to ignore it", () => {
      remove();
      const harness = setup({ whenUnsupported: "ignore" });
      expect(harness.seen.at(-1)).toBe(false);
      act(() => harness.activation.activate());
      expect(harness.seen.at(-1)).toBe(true);
    });

    it("can still be deactivated", () => {
      remove();
      const harness = setup({ once: false });
      expect(harness.seen.at(-1)).toBe(true);
      act(() => harness.activation.deactivate());
      harness.update({ once: false });
      expect(harness.seen.at(-1)).toBe(false);
    });

    it("does not override manual timing", () => {
      remove();
      expect(setup({ timing: "manual" }).seen).toEqual([false]);
    });
  });
});

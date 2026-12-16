import { act, fireEvent, render, screen } from "@testing-library/react";
import { Component, StrictMode, createRef, useState, type ReactNode } from "react";
import { describe, expect, expectTypeOf, it, vi } from "vitest";
import {
  ViewportLazy,
  lazyInViewport,
  useViewportActivation,
  type ActivationControls,
  type ViewportLazyStrategy,
} from "../src";
import { deferred } from "./helpers";
import { observers, scrollTo, settle } from "./intersection-observer";

function Greeting({ name }: { name: string }) {
  const { isActive } = useViewportActivation();
  return (
    <p>
      Hello {name}, {isActive ? "active" : "waiting"}
    </p>
  );
}
const load = () => Promise.resolve({ default: Greeting });
const text = () => document.body.textContent;

function silenceErrors() {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  return () => spy.mockRestore();
}

describe("ViewportLazy with children", () => {
  it("renders the fallback, then the children", async () => {
    const Child = vi.fn(() => <p>content</p>);
    render(
      <ViewportLazy fallback="loading" data-top="2000">
        <Child />
      </ViewportLazy>,
    );
    await settle();
    expect(text()).toBe("loading");
    expect(Child).not.toHaveBeenCalled();
    await scrollTo(1500);
    expect(text()).toBe("content");
  });

  it("calls a render function only once active, with the activation", async () => {
    const children = vi.fn(({ isActive }: { isActive: boolean }) => String(isActive));
    render(<ViewportLazy data-top="2000">{children}</ViewportLazy>);
    await settle();
    expect(children).not.toHaveBeenCalled();
    await scrollTo(1500);
    expect(text()).toBe("true");
  });

  it("passes other props to the wrapper, which stays in place", async () => {
    render(
      <ViewportLazy as="section" id="s" className="c" aria-label="Reviews" data-top="2000">
        content
      </ViewportLazy>,
    );
    const wrapper = screen.getByLabelText("Reviews");
    expect(wrapper).toMatchObject({ tagName: "SECTION", id: "s", className: "c" });
    await scrollTo(1500);
    expect(screen.getByLabelText("Reviews")).toBe(wrapper);
  });

  it("unmounts again when repeatable", async () => {
    render(
      <ViewportLazy once={false} fallback="away" data-top="2000">
        here
      </ViewportLazy>,
    );
    await scrollTo(1500);
    expect(text()).toBe("here");
    await scrollTo(0);
    expect(text()).toBe("away");
  });

  it("can be activated from the fallback and from outside", async () => {
    const controls = createRef<ActivationControls>();
    render(
      <>
        <ViewportLazy
          timing="manual"
          fallback={({ activate }) => <button onClick={activate}>Show</button>}
        >
          first
        </ViewportLazy>
        <ViewportLazy timing="manual" once={false} activationRef={controls} fallback="-">
          second
        </ViewportLazy>
      </>,
    );
    fireEvent.click(screen.getByText("Show"));
    expect(text()).toBe("first-");
    act(() => controls.current?.activate());
    expect(text()).toBe("firstsecond");
    act(() => controls.current?.deactivate());
    expect(text()).toBe("first-");
  });

  it("shares one observer across many sections", async () => {
    render(
      <>
        {Array.from({ length: 100 }, (_, i) => (
          <ViewportLazy key={i} data-top={i * 200}>
            {`[${i}]`}
          </ViewportLazy>
        ))}
      </>,
    );
    expect(observers.created).toBe(1);
    await settle();
    expect(text()).toBe("[0][1][2][3][4][5]");
    expect(observers.watched).toBe(94);
  });
});

describe("ViewportLazy with a loader", () => {
  it("imports only on activation, and only once", async () => {
    const loader = vi.fn(load);
    const ui = () => (
      // Inline, so every render passes a new function.
      <ViewportLazy
        loader={() => loader()}
        componentProps={{ name: "Ada" }}
        fallback="loading"
        data-top="2000"
      />
    );
    const view = render(ui(), { wrapper: StrictMode });
    await settle();
    expect(loader).not.toHaveBeenCalled();
    await scrollTo(1500);
    expect(text()).toBe("Hello Ada, active");
    view.rerender(ui());
    await settle();
    expect(text()).toBe("Hello Ada, active");
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("shows the fallback while importing, and survives unmounting meanwhile", async () => {
    const module = deferred<{ default: typeof Greeting }>();
    const view = render(
      <ViewportLazy
        loader={() => module.promise}
        componentProps={{ name: "Ada" }}
        fallback="loading"
        data-top="0"
      />,
    );
    await settle();
    expect(text()).toBe("loading");
    view.unmount();
    module.resolve({ default: Greeting });
    await settle();
    expect(text()).toBe("");
  });

  it("updates the props of the loaded component", async () => {
    const ui = (name: string) => (
      <ViewportLazy loader={load} componentProps={{ name }} data-top="0" />
    );
    const view = render(ui("Ada"));
    await settle();
    view.rerender(ui("Grace"));
    expect(text()).toBe("Hello Grace, active");
  });

  it("offers a retry that imports again", async () => {
    const restore = silenceErrors();
    const loader = vi.fn(load).mockRejectedValueOnce(new Error("offline"));
    const onError = vi.fn();
    render(
      <ViewportLazy
        loader={loader}
        componentProps={{ name: "Ada" }}
        onError={onError}
        errorFallback={({ error, retry }) => (
          <button onClick={retry}>{(error as Error).message}</button>
        )}
        data-top="0"
      />,
    );
    await settle();
    expect(text()).toBe("offline");
    expect(onError).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button"));
    await settle();
    expect(text()).toBe("Hello Ada, active");
    restore();
  });

  it("retries automatically", async () => {
    const loader = vi.fn(load).mockRejectedValueOnce(1).mockRejectedValueOnce(2);
    render(
      <ViewportLazy
        loader={loader}
        componentProps={{ name: "Ada" }}
        retry={2}
        retryDelay={0}
        data-top="0"
      />,
    );
    await settle();
    await vi.waitFor(async () => {
      await settle();
      expect(text()).toBe("Hello Ada, active");
    });
    expect(loader).toHaveBeenCalledTimes(3);
  });

  it("lets errors reach the app's boundary without an errorFallback", async () => {
    const restore = silenceErrors();
    class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
      override state = { failed: false };
      static getDerivedStateFromError = () => ({ failed: true });
      override render() {
        return this.state.failed ? "app boundary" : this.props.children;
      }
    }
    render(
      <Boundary>
        <ViewportLazy loader={() => Promise.reject(new Error("no"))} data-top="0" />
      </Boundary>,
    );
    await settle();
    expect(text()).toBe("app boundary");
    restore();
  });
});

describe("strategies", () => {
  const renderWith = (strategy: ViewportLazyStrategy, loader: typeof load) =>
    render(
      <ViewportLazy
        strategy={strategy}
        once={false}
        loader={loader}
        componentProps={{ name: "Ada" }}
        fallback="-"
        data-top="2000"
      />,
    );

  it.each([
    ["all", 0, "-", "Hello Ada, active", "-"],
    ["render", 1, "-", "Hello Ada, active", "-"],
    ["import", 0, "-", "Hello Ada, active", "Hello Ada, waiting"],
    ["data", 1, "Hello Ada, waiting", "Hello Ada, active", "Hello Ada, waiting"],
  ] as const)("%s", async (strategy, importsOnMount, before, during, after) => {
    const loader = vi.fn(load);
    renderWith(strategy, loader);
    await settle();
    expect(loader).toHaveBeenCalledTimes(importsOnMount);
    expect(text()).toBe(before);
    await scrollTo(1500);
    expect(text()).toBe(during);
    await scrollTo(0);
    expect(text()).toBe(after);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("tries again on activation when a render-strategy preload failed", async () => {
    const loader = vi.fn(load).mockRejectedValueOnce(new Error("offline"));
    renderWith("render", loader);
    await settle();
    await scrollTo(1500);
    expect(text()).toBe("Hello Ada, active");
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it.each(["all", "import"] as const)(
    "imports again on the next activation after a failure, with %s",
    async (strategy) => {
      const restore = silenceErrors();
      const loader = vi.fn(load).mockRejectedValueOnce(new Error("offline"));
      render(
        <ViewportLazy
          strategy={strategy}
          once={false}
          loader={loader}
          componentProps={{ name: "Ada" }}
          fallback="-"
          errorFallback="failed"
          data-top="2000"
        />,
      );
      await scrollTo(1500);
      expect(text()).toBe("failed");
      await scrollTo(0);
      expect(text()).toBe("-");
      await scrollTo(1500);
      expect(text()).toBe("Hello Ada, active");
      expect(loader).toHaveBeenCalledTimes(2);
      restore();
    },
  );

  it("keeps a module that loaded after its preload had failed", async () => {
    const loader = vi.fn(load).mockRejectedValueOnce(new Error("offline"));
    renderWith("render", loader);
    await settle();
    await scrollTo(1500);
    await scrollTo(0);
    await scrollTo(1500);
    expect(text()).toBe("Hello Ada, active");
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("activates data separately from loading", async () => {
    render(
      <ViewportLazy
        loader={load}
        componentProps={{ name: "Ada" }}
        rootMargin={600}
        dataActivation={{ timing: "visible" }}
        data-top="2000"
      />,
    );
    await scrollTo(800);
    expect(text()).toBe("Hello Ada, waiting");
    await scrollTo(1300);
    expect(text()).toBe("Hello Ada, active");
  });
});

describe("lazyInViewport", () => {
  it("takes the component's own props and defers the import", async () => {
    const loader = vi.fn(load);
    const LazyGreeting = lazyInViewport(loader, { fallback: "-" });
    const placed = lazyInViewport(loader, { fallback: "-", className: "x", timing: "immediate" });
    const Immediate = placed;
    render(<LazyGreeting name="Ada" />);
    await settle();
    expect(text()).toBe("-");
    expect(loader).not.toHaveBeenCalled();
    render(<Immediate name="Grace" />);
    await settle();
    expect(text()).toBe("-Hello Grace, active");
  });

  it("preloads, and shares the module between instances without a flash", async () => {
    const loader = vi.fn(load);
    const LazyGreeting = lazyInViewport(loader, { timing: "immediate", fallback: "-" });
    await LazyGreeting.preload();
    function App() {
      const [count, setCount] = useState(1);
      return (
        <>
          <button onClick={() => setCount(2)} />
          {Array.from({ length: count }, (_, i) => (
            <LazyGreeting key={i} name={String(i)} />
          ))}
        </>
      );
    }
    render(<App />);
    await settle();
    fireEvent.click(screen.getByRole("button"));
    expect(text()).toBe("Hello 0, activeHello 1, active");
    expect(loader).toHaveBeenCalledTimes(1);
  });
});

it("preload() does not leave an unhandled rejection, and still rejects when awaited", async () => {
  const unhandled = vi.fn();
  process.on("unhandledRejection", unhandled);
  try {
    const error = new Error("offline");
    const LazyGreeting = lazyInViewport(() => Promise.reject(error));
    void LazyGreeting.preload();
    await expect(LazyGreeting.preload()).rejects.toBe(error);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(unhandled).not.toHaveBeenCalled();
  } finally {
    process.off("unhandledRejection", unhandled);
  }
});

it("infers and checks component props", () => {
  const LazyGreeting = lazyInViewport(load);
  expectTypeOf(LazyGreeting).parameter(0).toEqualTypeOf<{ name: string }>();
  const NoProps = () => null;
  const valid = [
    <ViewportLazy loader={load} componentProps={{ name: "Ada" }} />,
    <ViewportLazy loader={async () => ({ default: NoProps })} />,
    <ViewportLazy>text</ViewportLazy>,
    // @ts-expect-error componentProps is required when the component requires props
    <ViewportLazy loader={load} />,
    // @ts-expect-error wrong prop type
    <ViewportLazy loader={load} componentProps={{ name: 1 }} />,
    // @ts-expect-error either loader or children
    <ViewportLazy loader={load} componentProps={{ name: "Ada" }}>
      text
    </ViewportLazy>,
    // @ts-expect-error one of them is needed
    <ViewportLazy />,
  ];
  expect(valid).toHaveLength(7);
});

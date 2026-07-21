import { describe, it, expect, vi } from "vitest";
import Vernier, { type Char } from "./Vernier";

// A test-only stub — real Char rows carry many more fields, but balDown only
// ever reads .id (and .bal, in the select-tool case), so a partial cast is
// the honest amount of shape to fake here.
const stubChar = (extra: Partial<Char> = {}): Char => ({ id: "c1", ...extra }) as Char;

// Regression test for: starting a canvas drag on top of a balloon hijacked
// the mousedown for EVERY tool, not just select. balDown() called
// e.stopPropagation() unconditionally, so the <svg>'s onMouseDown (which
// drives lasso/measure/pan/add) never fired when the drag began on a
// balloon — the natural way to start lassoing a cluster.
//
// balDown/onSvgDown are plain class methods with no DOM dependency until
// they read this.svgRef.current, so the gate itself is testable by
// constructing the component and calling the method directly, with no
// render and no jsdom.

function mockEvent() {
  return {
    stopPropagation: vi.fn(),
    preventDefault: vi.fn(),
    clientX: 0,
    clientY: 0,
  } as unknown as React.MouseEvent;
}

describe("balDown tool gate", () => {
  it("does NOT capture the mousedown when a non-select tool is active", () => {
    const v = new Vernier({ screen: "workspace", navigate: () => {} });
    v.state = { ...v.state, tool: "lasso" };
    const e = mockEvent();

    v.balDown(stubChar(), e);

    // Must NOT stop propagation — the event has to bubble to the <svg>'s
    // onSvgDown so the lasso drag can start from this same point.
    expect(e.stopPropagation).not.toHaveBeenCalled();
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it.each(["measure", "add", "pan"])("also lets the %s tool receive the mousedown", (tool) => {
    const v = new Vernier({ screen: "workspace", navigate: () => {} });
    v.state = { ...v.state, tool };
    const e = mockEvent();

    v.balDown(stubChar(), e);

    expect(e.stopPropagation).not.toHaveBeenCalled();
  });

  it("still captures the mousedown for the select tool (unchanged behavior)", () => {
    // balDown wires window.addEventListener for the balloon-drag path once
    // past the gate; stub it rather than pulling in a jsdom dependency for
    // one assertion — the environment is deliberately node-only (see
    // vitest.config.ts) so the OCR/search unit tests stay fast and dep-free.
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    const v = new Vernier({ screen: "workspace", navigate: () => {} });
    v.state = { ...v.state, tool: "select" };
    // svgPt() reads svgRef.current; give it a minimal stand-in.
    v.svgRef = { current: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) } } as unknown as typeof v.svgRef;
    const e = mockEvent();

    v.balDown(stubChar({ bal: [10, 10] }), e);

    expect(e.stopPropagation).toHaveBeenCalled();
    expect(e.preventDefault).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

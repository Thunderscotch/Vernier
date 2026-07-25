import { describe, it, expect } from "vitest";
import { resolveCanvasAction } from "./canvasDispatch";

// The confirmed real bug this extraction fixes: onSvgDown used to branch on
// `tool` alone and never checked `reorderMode`, so a drag on empty canvas
// during Reorder mode fell through to whatever tool (add/lasso/measure/pan)
// was active beforehand. Harmless while Reorder had no drag interactions of
// its own — load-bearing now that Draw/Resize/Split are exactly that.
describe("resolveCanvasAction", () => {
  const TOOLS = ["add", "lasso", "measure", "pan", "select", ""];

  it("reorder mode always wins, regardless of which tool was active before", () => {
    for (const tool of TOOLS) {
      expect(resolveCanvasAction(true, tool)).toBe("reorder");
    }
  });

  it("never resolves to the raw tool name while reorderMode is true — the exact bug case", () => {
    expect(resolveCanvasAction(true, "add")).not.toBe("add");
  });

  it("passes the tool through unchanged when reorderMode is false", () => {
    for (const tool of TOOLS) {
      expect(resolveCanvasAction(false, tool)).toBe(tool);
    }
  });
});

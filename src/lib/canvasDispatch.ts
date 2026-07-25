// Pure dispatch logic for onSvgDown — extracted specifically so the
// reorder-mode-first gate is unit-testable without touching Vernier.tsx's
// DOM-coupled drag handlers. Real bug this fixes: onSvgDown used to branch
// on `tool` alone and never checked `reorderMode`, so a drag on empty canvas
// during reorder mode fell through to whatever tool (add/lasso/measure) was
// active beforehand — harmless while reorder had no drag interactions of its
// own, load-bearing now that Draw/Resize/Split are exactly that.
export function resolveCanvasAction(reorderMode: boolean, tool: string): "reorder" | string {
  if (reorderMode) return "reorder";
  return tool;
}

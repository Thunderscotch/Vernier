"use client";
import React from "react";
import { DRAWING_DEFS } from "@/lib/drawing-defs";

/** Off-screen SVG holding the hand-authored drawing symbols + markers. */
export function HiddenDefs() {
  return (
    <svg aria-hidden="true" style={{ position: "absolute", width: 0, height: 0, overflow: "hidden" }}>
      <defs dangerouslySetInnerHTML={{ __html: DRAWING_DEFS }} />
    </svg>
  );
}

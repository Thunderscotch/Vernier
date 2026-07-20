import { describe, it, expect } from "vitest";
import { parseCharacteristic, parseDrawingCallout } from "./parse";

describe("counterbore / countersink / depth", () => {
  it("parses a counterbore callout", () => {
    const p = parseCharacteristic("⌴ Ø12 ×5");
    expect(p?.type).toBe("CBORE");
    expect(p?.nom).toBe("12");
    expect(p?.suf).toContain("5");
  });

  it("parses a countersink callout", () => {
    const p = parseCharacteristic("⌵ Ø12 ×90°");
    expect(p?.type).toBe("CSK");
    expect(p?.nom).toBe("12");
    expect(p?.suf).toContain("90");
  });

  it("parses DEEP and DP depth notations", () => {
    expect(parseCharacteristic("10 DEEP")?.type).toBe("DEP");
    expect(parseCharacteristic("20 DP")?.type).toBe("DEP");
    expect(parseCharacteristic("10 DEEP")?.nom).toBe("10");
  });

  it("reaches the grammar through parseDrawingCallout (the hasSymbol gate)", () => {
    // These must not fall through to "no symbol -> reject" the way ISMB400 does.
    expect(parseDrawingCallout("⌴ Ø12 ×5")?.type).toBe("CBORE");
    expect(parseDrawingCallout("⌵ Ø12 ×90°")?.type).toBe("CSK");
    expect(parseDrawingCallout("10 DEEP")?.type).toBe("DEP");
  });

  it("does not mistake ordinary text containing digits for a depth callout", () => {
    // Guards against a loose "DEEP"/"DP" match swallowing unrelated text.
    expect(parseDrawingCallout("REV DP")).toBeNull(); // no leading number
    expect(parseDrawingCallout("2 SPARE PARTS")).toBeNull(); // "PARTS" is not "DP"/"DEEP"
  });
});

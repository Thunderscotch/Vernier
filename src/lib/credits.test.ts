import { describe, it, expect } from "vitest";
import { applyLedger, type LedgerState } from "./credits";

const zero: LedgerState = { available: 0, reserved: 0, lifetimeGranted: 0, lifetimeSpent: 0 };

describe("applyLedger", () => {
  it("GRANT increases available and lifetimeGranted", () => {
    expect(applyLedger(zero, "GRANT", 100)).toEqual({ available: 100, reserved: 0, lifetimeGranted: 100, lifetimeSpent: 0 });
  });

  it("HOLD moves credits from available to reserved", () => {
    const s = { ...zero, available: 100 };
    expect(applyLedger(s, "HOLD", 30)).toEqual({ available: 70, reserved: 30, lifetimeGranted: 0, lifetimeSpent: 0 });
  });

  it("HOLD refuses to take available negative", () => {
    const s = { ...zero, available: 10 };
    expect(applyLedger(s, "HOLD", 30)).toBeNull();
  });

  it("DEBIT converts a reservation into lifetime spend", () => {
    const s = { ...zero, available: 70, reserved: 30 };
    expect(applyLedger(s, "DEBIT", 30)).toEqual({ available: 70, reserved: 0, lifetimeGranted: 0, lifetimeSpent: 30 });
  });

  it("DEBIT refuses to exceed what's reserved", () => {
    const s = { ...zero, available: 70, reserved: 30 };
    expect(applyLedger(s, "DEBIT", 31)).toBeNull();
  });

  it("RELEASE refunds a reservation back to available", () => {
    const s = { ...zero, available: 70, reserved: 30 };
    expect(applyLedger(s, "RELEASE", 30)).toEqual({ available: 100, reserved: 0, lifetimeGranted: 0, lifetimeSpent: 0 });
  });

  it("RELEASE refuses to exceed what's reserved", () => {
    const s = { ...zero, available: 70, reserved: 30 };
    expect(applyLedger(s, "RELEASE", 31)).toBeNull();
  });

  it("ADJUST adds directly to available", () => {
    const s = { ...zero, available: 10 };
    expect(applyLedger(s, "ADJUST", 5)).toEqual({ available: 15, reserved: 0, lifetimeGranted: 0, lifetimeSpent: 0 });
  });

  it("rejects zero, negative, NaN, or non-finite amounts for every kind", () => {
    for (const kind of ["GRANT", "HOLD", "DEBIT", "RELEASE", "ADJUST"] as const) {
      expect(applyLedger(zero, kind, 0)).toBeNull();
      expect(applyLedger(zero, kind, -5)).toBeNull();
      expect(applyLedger(zero, kind, NaN)).toBeNull();
      expect(applyLedger(zero, kind, Infinity)).toBeNull();
    }
  });

  it("HOLD then RELEASE round-trips back to the starting state (a refunded submission is a no-op)", () => {
    const start = { ...zero, available: 100 };
    const held = applyLedger(start, "HOLD", 40)!;
    const released = applyLedger(held, "RELEASE", 40)!;
    expect(released).toEqual(start);
  });

  it("HOLD then DEBIT spends the reservation without touching available further", () => {
    const start = { ...zero, available: 100 };
    const held = applyLedger(start, "HOLD", 40)!;
    const debited = applyLedger(held, "DEBIT", 40)!;
    expect(debited).toEqual({ available: 60, reserved: 0, lifetimeGranted: 0, lifetimeSpent: 40 });
  });
});

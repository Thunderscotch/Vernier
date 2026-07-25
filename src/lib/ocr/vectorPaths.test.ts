import { describe, it, expect, vi, beforeEach } from "vitest";

// vectorPathSegments does real IO (readUpload + unpdf's PDF parsing) — mock
// both so these tests exercise ONLY the CTM-replay + op-code walk, the
// riskiest part of this file per the Eng review (bigger risk than DBSCAN:
// getOperatorList() gives raw per-operator coordinates, not pre-transformed
// like getTextContent() is, so q/cm/Q has to be replayed by hand).

vi.mock("@/lib/storage", () => ({ readUpload: vi.fn(async () => Buffer.from([])) }));

// Fake OPS enum — the real values don't matter, only that fnArray entries
// compare === against these same constants (exactly how vectorPaths.ts uses
// them; it never hardcodes numeric op codes itself).
const OPS = { save: 1, restore: 2, transform: 3, constructPath: 4 };

function makePdfMock(opList: { fnArray: number[]; argsArray: unknown[] }, pageHeight = 1000) {
  return {
    getDocumentProxy: vi.fn(async () => ({
      getPage: vi.fn(async () => ({
        getViewport: () => ({ height: pageHeight }),
        getOperatorList: async () => opList,
      })),
    })),
    getResolvedPDFJS: vi.fn(async () => ({ OPS })),
  };
}

// constructPath's flat op array, matching the real observed shape: LOCAL
// sub-codes (0=moveTo,1=lineTo,2=curveTo,3=rect,4=closePath), NOT the
// top-level OPS enum. Wrapped one level deep like the real typed-array case
// (`raw[0]` is itself the array) — vectorPaths.ts unwraps that defensively.
const constructPathArgs = (flat: number[]) => [null, [flat], null];

beforeEach(() => {
  vi.resetModules();
});

describe("vectorPathSegments", () => {
  it("converts a simple moveTo/lineTo under the identity transform, applying the Y-flip", async () => {
    const opList = {
      fnArray: [OPS.constructPath],
      argsArray: [constructPathArgs([0, 10, 20, 1, 50, 20])], // moveTo(10,20) lineTo(50,20)
    };
    vi.doMock("unpdf", () => makePdfMock(opList, 1000));
    const { vectorPathSegments } = await import("./vectorPaths");
    const segs = await vectorPathSegments("fake.pdf", 0, 1);
    expect(segs).toEqual([{ x1: 10, y1: 980, x2: 50, y2: 980 }]); // H - y = 1000 - 20
  });

  it("applies renderScale uniformly to both axes", async () => {
    const opList = {
      fnArray: [OPS.constructPath],
      argsArray: [constructPathArgs([0, 10, 20, 1, 50, 20])],
    };
    vi.doMock("unpdf", () => makePdfMock(opList, 1000));
    const { vectorPathSegments } = await import("./vectorPaths");
    const segs = await vectorPathSegments("fake.pdf", 0, 2);
    expect(segs).toEqual([{ x1: 20, y1: 1960, x2: 100, y2: 1960 }]);
  });

  it("replays a cm transform (translate) before applying coordinates", async () => {
    const opList = {
      fnArray: [OPS.transform, OPS.constructPath],
      argsArray: [
        [1, 0, 0, 1, 200, 0], // translate x by +200 (matrix: a,b,c,d,e,f)
        constructPathArgs([0, 0, 0, 1, 10, 0]),
      ],
    };
    vi.doMock("unpdf", () => makePdfMock(opList, 1000));
    const { vectorPathSegments } = await import("./vectorPaths");
    const segs = await vectorPathSegments("fake.pdf", 0, 1);
    // point (0,0) -> translated by (200,0) -> (200,0); point (10,0) -> (210,0)
    expect(segs).toEqual([{ x1: 200, y1: 1000, x2: 210, y2: 1000 }]);
  });

  it("restores the prior CTM after Q — a cm inside q/Q must not leak to a later path", async () => {
    const opList = {
      fnArray: [OPS.save, OPS.transform, OPS.constructPath, OPS.restore, OPS.constructPath],
      argsArray: [
        undefined, // save
        [1, 0, 0, 1, 500, 0], // translate +500 x, only while saved
        constructPathArgs([0, 0, 0, 1, 10, 0]), // drawn while translated
        undefined, // restore
        constructPathArgs([0, 0, 0, 1, 10, 0]), // drawn AFTER restore — identity again
      ],
    };
    vi.doMock("unpdf", () => makePdfMock(opList, 1000));
    const { vectorPathSegments } = await import("./vectorPaths");
    const segs = await vectorPathSegments("fake.pdf", 0, 1);
    expect(segs).toEqual([
      { x1: 500, y1: 1000, x2: 510, y2: 1000 }, // inside q/Q: translated
      { x1: 0, y1: 1000, x2: 10, y2: 1000 }, // after Q: back to identity
    ]);
  });

  it("approximates a curveTo with its chord (start point to the final on-curve point)", async () => {
    const opList = {
      fnArray: [OPS.constructPath],
      argsArray: [constructPathArgs([0, 0, 0, 2, 1, 1, 2, 2, 30, 40])], // moveTo(0,0) curveTo(...,end=30,40)
    };
    vi.doMock("unpdf", () => makePdfMock(opList, 1000));
    const { vectorPathSegments } = await import("./vectorPaths");
    const segs = await vectorPathSegments("fake.pdf", 0, 1);
    expect(segs).toEqual([{ x1: 0, y1: 1000, x2: 30, y2: 960 }]);
  });

  it("closes the path back to the subpath's start point on closePath", async () => {
    const opList = {
      fnArray: [OPS.constructPath],
      argsArray: [constructPathArgs([0, 0, 0, 1, 10, 0, 1, 10, 10, 4])], // moveTo,lineTo,lineTo,closePath
    };
    vi.doMock("unpdf", () => makePdfMock(opList, 1000));
    const { vectorPathSegments } = await import("./vectorPaths");
    const segs = await vectorPathSegments("fake.pdf", 0, 1);
    expect(segs).toHaveLength(3);
    expect(segs[2]).toEqual({ x1: 10, y1: 990, x2: 0, y2: 1000 }); // back to (0,0)
  });

  it("unwraps a flat (non-nested) constructPath args array the same as the wrapped typed-array case", async () => {
    const opList = {
      fnArray: [OPS.constructPath],
      argsArray: [[null, [0, 10, 20, 1, 50, 20], null]], // args[1] itself the flat array, not wrapped
    };
    vi.doMock("unpdf", () => makePdfMock(opList, 1000));
    const { vectorPathSegments } = await import("./vectorPaths");
    const segs = await vectorPathSegments("fake.pdf", 0, 1);
    expect(segs).toEqual([{ x1: 10, y1: 980, x2: 50, y2: 980 }]);
  });

  it("returns [] for a page with no path operators", async () => {
    vi.doMock("unpdf", () => makePdfMock({ fnArray: [], argsArray: [] }, 1000));
    const { vectorPathSegments } = await import("./vectorPaths");
    expect(await vectorPathSegments("fake.pdf", 0, 1)).toEqual([]);
  });
});

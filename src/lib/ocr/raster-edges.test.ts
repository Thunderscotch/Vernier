import { describe, it, expect, vi, beforeEach } from "vitest";

// The single most important test in this file (per the Eng review): nothing
// like it exists anywhere else in the suite, and it's the whole reason
// @techstark/opencv-js (WASM) was chosen over a native binding — this
// project already hit a real Windows native-binding failure once this
// session (the Prisma engine .dll getting locked). rasterEdgeSegments must
// degrade to `[]`, never throw, if the WASM module fails to load/instantiate.

const sharpMock = () => ({
  default: () =>
    ({
      ensureAlpha: () => ({
        raw: () => ({
          toBuffer: async () => ({ data: new Uint8Array(16), info: { width: 2, height: 2 } }),
        }),
      }),
    }) as unknown,
});

beforeEach(() => {
  vi.resetModules();
  delete process.env.VERNIER_DISABLE_RASTER_CV;
});

describe("rasterEdgeSegments", () => {
  it("returns [] and never throws when the opencv dynamic import fails", async () => {
    vi.doMock("sharp", sharpMock);
    vi.doMock("@techstark/opencv-js", () => {
      throw new Error("wasm instantiate failed");
    });
    const { rasterEdgeSegments } = await import("./raster-edges");
    await expect(rasterEdgeSegments("fake.png")).resolves.toEqual([]);
  });

  it("returns [] and never throws when sharp itself fails (e.g. a bad path)", async () => {
    vi.doMock("sharp", () => ({
      default: () => {
        throw new Error("input file is missing");
      },
    }));
    vi.doMock("@techstark/opencv-js", () => {
      throw new Error("must not be reached");
    });
    const { rasterEdgeSegments } = await import("./raster-edges");
    await expect(rasterEdgeSegments("fake.png")).resolves.toEqual([]);
  });

  it("converts Hough line output into LineSegment[]", async () => {
    class FakeMat {
      data = { set: () => {} };
      rows = 0;
      data32S: number[] = [];
      delete() {}
    }
    const cv = {
      Mat: FakeMat,
      CV_8UC4: 0,
      COLOR_RGBA2GRAY: 0,
      cvtColor: () => {},
      Canny: () => {},
      HoughLinesP: (_edges: unknown, lines: FakeMat) => {
        lines.rows = 2;
        lines.data32S = [0, 0, 10, 10, 5, 5, 20, 20];
      },
    };
    vi.doMock("sharp", sharpMock);
    vi.doMock("@techstark/opencv-js", () => ({ default: cv }));
    const { rasterEdgeSegments } = await import("./raster-edges");
    const segs = await rasterEdgeSegments("fake.png");
    expect(segs).toEqual([
      { x1: 0, y1: 0, x2: 10, y2: 10 },
      { x1: 5, y1: 5, x2: 20, y2: 20 },
    ]);
  });

  it("skips extraction entirely when VERNIER_DISABLE_RASTER_CV=1, without touching sharp or opencv", async () => {
    process.env.VERNIER_DISABLE_RASTER_CV = "1";
    vi.doMock("sharp", () => ({
      default: () => {
        throw new Error("must not be reached");
      },
    }));
    vi.doMock("@techstark/opencv-js", () => {
      throw new Error("must not be reached");
    });
    const { rasterEdgeSegments } = await import("./raster-edges");
    await expect(rasterEdgeSegments("fake.png")).resolves.toEqual([]);
  });
});

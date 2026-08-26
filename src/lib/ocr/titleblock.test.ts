import { describe, it, expect } from "vitest";
import { parseTitleFields } from "./titleblock";

describe("parseTitleFields", () => {
  it("extracts label:value pairs when label and value share one OCR line", () => {
    const lines = [
      "CLIENT: MSUFINI, TANZANIA LIMITED",
      "PROJECT: 45 MTPD CHLORINE PLANT",
      "TITLE: CU-84: CAUSTIC SODA CONCENTRATION AND FLAKING",
      "PROJECT NO. 9740",
      "SCALE: 1:40",
      "DRAWING NO. 9740-00-ESF-000-0005",
      "SHEET 25",
      "REV C",
    ];
    const fields = parseTitleFields(lines);
    expect(fields.client).toBe("MSUFINI, TANZANIA LIMITED");
    expect(fields.project).toBe("45 MTPD CHLORINE PLANT");
    expect(fields.title).toContain("CAUSTIC SODA CONCENTRATION AND FLAKING");
    expect(fields.projectNo).toBe("9740");
    expect(fields.scale).toBe("1:40");
    expect(fields.drawingNo).toBe("9740-00-ESF-000-0005");
    expect(fields.sheet).toBe("25");
    expect(fields.rev).toBe("C");
  });

  it("PROJECT NO. does not get swallowed by the shorter PROJECT pattern", () => {
    const fields = parseTitleFields(["PROJECT NO. 9740", "PROJECT: 45 MTPD CHLORINE PLANT"]);
    expect(fields.projectNo).toBe("9740");
    expect(fields.project).toBe("45 MTPD CHLORINE PLANT");
  });

  it("DRAWING NO. matches the spelled-out label, not just the DRG/DWG abbreviation", () => {
    expect(parseTitleFields(["DRAWING NO. 9740-00-ESF-000-0005"]).drawingNo).toBe("9740-00-ESF-000-0005");
    expect(parseTitleFields(["DWG NO. 9740-00-ESF-000-0005"]).drawingNo).toBe("9740-00-ESF-000-0005");
  });

  it("falls back to the next line when a label sits alone (OCR split a merged cell)", () => {
    const fields = parseTitleFields(["CLIENT:", "MSUFINI, TANZANIA LIMITED", "PROJECT:", "45 MTPD CHLORINE PLANT"]);
    expect(fields.client).toBe("MSUFINI, TANZANIA LIMITED");
    expect(fields.project).toBe("45 MTPD CHLORINE PLANT");
  });

  it("does not consume the next line as a value when it is itself a recognized label (an empty field)", () => {
    const fields = parseTitleFields(["CLIENT:", "PROJECT: 45 MTPD CHLORINE PLANT"]);
    expect(fields.client).toBeUndefined();
    expect(fields.project).toBe("45 MTPD CHLORINE PLANT");
  });

  it("ignores unrecognized lines without error", () => {
    const fields = parseTitleFields(["ISSUED FOR FABRICATION", "NUBERG EPC", "", "REV C"]);
    expect(fields.rev).toBe("C");
    expect(Object.keys(fields).length).toBe(1);
  });

  it("returns an empty object for no lines", () => {
    expect(parseTitleFields([])).toEqual({});
  });
});

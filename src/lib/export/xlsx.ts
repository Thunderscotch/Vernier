/* eslint-disable @typescript-eslint/no-explicit-any */
import ExcelJS from "exceljs";
import { disp, nominal } from "@/lib/characteristic";

// Excel characteristics table: # · TYPE · NOMINAL · +TOL · -TOL · UNIT · ZONE · STATUS
export async function buildCharsXlsx(doc: any, chars: any[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Vernier";
  const ws = wb.addWorksheet("Characteristics");
  ws.columns = [
    { header: "#", key: "n", width: 6 },
    { header: "TYPE", key: "type", width: 8 },
    { header: "NOMINAL", key: "nom", width: 22 },
    { header: "+TOL", key: "tp", width: 10 },
    { header: "-TOL", key: "tm", width: 10 },
    { header: "UNIT", key: "unit", width: 8 },
    { header: "ZONE", key: "zone", width: 10 },
    { header: "STATUS", key: "st", width: 12 },
  ];
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F4F6" } };
  for (const c of chars) {
    ws.addRow({
      n: (c.n < 10 ? "0" : "") + c.n,
      type: c.type,
      nom: nominal(c),
      tp: c.disp ? "" : c.tp ? "+" + c.tp : "",
      tm: c.disp ? "" : c.tm ? "-" + c.tm : "",
      unit: c.unit,
      zone: `S${c.sheet}·${c.zone}`,
      st: String(c.st).toUpperCase(),
    });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// AS9102-style FAI Form 3 — characteristic accountability.
export async function buildFaiXlsx(doc: any, chars: any[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Vernier";
  const ws = wb.addWorksheet("Form 3");
  ws.mergeCells("A1:E1");
  ws.getCell("A1").value = `FORM 3 — CHARACTERISTIC ACCOUNTABILITY · ${doc.drgNo} ${doc.revision || ""}`.trim();
  ws.getCell("A1").font = { bold: true, size: 12 };
  ws.addRow(["CHAR NO", "REFERENCE LOCATION", "REQUIREMENT", "RESULTS", "TOOLING"]);
  ws.getRow(2).font = { bold: true };
  ws.columns = [
    { width: 10 },
    { width: 24 },
    { width: 26 },
    { width: 16 },
    { width: 14 },
  ];
  for (const c of chars) {
    ws.addRow([c.n, `SHEET ${c.sheet} · ${c.zone}`, disp(c), "", ""]);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

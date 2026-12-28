import { expect, it } from "vitest";

import { cellText } from "./cell-text";
import { openXlsxWorkbook, writeXlsxWorkbook } from "./xlsx-workbook";

it("reads back sheets, numbers and text", async () => {
  const { bytes } = await writeXlsxWorkbook([
    { name: "Sales", header: true, rows: [["Region", "Total"], ["East", 1200.5]] },
    { name: "Notes", header: false, rows: [["=not a formula"]] },
  ]);
  const workbook = await openXlsxWorkbook(bytes);
  const [sales, notes] = await Promise.all(workbook.sheets.map((sheet) => workbook.readSheet(sheet)));

  expect(workbook.sheets.map(({ name }) => name)).toEqual(["Sales", "Notes"]);
  expect(sales.cells.map((cell) => cell.displayedValue ?? cell.rawValue)).toEqual([
    "Region", "Total", "East", "1200.5",
  ]);
  expect(notes.cells[0]).toMatchObject({ displayedValue: "=not a formula" });
  expect(notes.cells[0].formula).toBeFalsy();
});

it("shows percentages and tidy numbers", () => {
  const text = (rawValue: string, numberFormat?: string) =>
    cellText({ reference: "A1", row: 1, column: 1, type: "", rawValue, numberFormat });

  expect([text("0.4", "0%"), text("0.125", "0.0%"), text("0.30000000000000004"), text("#REF!")]).toEqual([
    "40%",
    "12.5%",
    "0.3",
    "#REF!",
  ]);
});

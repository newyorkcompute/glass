import type { XlsxCell } from "./xlsx-workbook";

/** What a cell shows: percentages as percentages, and no floating-point noise. */
export function cellText(cell: XlsxCell) {
  if (cell.displayedValue !== undefined) return cell.displayedValue;
  if (cell.rawValue === undefined) return cell.formula ? `=${cell.formula}` : "";

  const value = Number(cell.rawValue);
  if (cell.rawValue.trim() === "" || !Number.isFinite(value)) return cell.rawValue;

  const percent = /^0(?:\.(0+))?%$/.exec(cell.numberFormat ?? "");
  return percent
    ? `${(value * 100).toFixed(percent[1]?.length ?? 0)}%`
    : String(Number(value.toPrecision(15)));
}

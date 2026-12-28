import { useState } from "react";

import { DataTable } from "@/components/work/data-table";
import { cn } from "@/lib/utils";
import { cellText } from "./cell-text";
import { OfficeLoading, OfficeMessage, useOfficeFile } from "./viewer";
import { openXlsxWorkbook } from "./xlsx-workbook";

const maxRows = 1000;
const maxColumns = 100;

async function readSheets(bytes: Uint8Array) {
  const workbook = await openXlsxWorkbook(bytes);

  return Promise.all(
    workbook.sheets.map(async (info) => {
      const sheet = await workbook.readSheet(info);
      const columns = Math.min(sheet.lastColumn, maxColumns);
      const rows = Array.from({ length: Math.min(sheet.lastRow, maxRows) }, () =>
        Array.from({ length: columns }, () => "")
      );

      for (const cell of sheet.cells) {
        const row = rows[cell.row - 1];
        if (row && cell.column <= columns) {
          row[cell.column - 1] = cellText(cell);
        }
      }

      return {
        name: info.name,
        rows: sheet.cells.length > 0 ? rows : [],
        truncated: sheet.lastRow > maxRows || sheet.lastColumn > maxColumns,
      };
    })
  );
}

export function XlsxPreview({ bytes }: { bytes: Uint8Array }) {
  const parsed = useOfficeFile(bytes, readSheets);
  const [selected, setSelected] = useState(0);

  if (!parsed) return <OfficeLoading />;
  const sheets = parsed.data;
  if (!sheets || sheets.length === 0) return <OfficeMessage error={parsed.error} />;
  const sheet = sheets[selected] ?? sheets[0];

  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1 overflow-auto">
        <DataTable rows={sheet.rows} truncated={sheet.truncated} />
      </div>
      {sheets.length > 1 && (
        <div
          aria-label="Sheets"
          className="flex shrink-0 gap-1 overflow-x-auto border-t border-black/6 p-1.5 dark:border-white/6"
          role="tablist"
        >
          {sheets.map((option, index) => (
            <button
              aria-selected={option === sheet}
              className={cn(
                "shrink-0 cursor-pointer rounded-md px-2.5 py-1 text-xs",
                option === sheet && "bg-black/8 font-medium dark:bg-white/10"
              )}
              key={`${index}-${option.name}`}
              onClick={() => setSelected(index)}
              role="tab"
              type="button"
            >
              {option.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** A read-only grid whose first row is the header. */
export function DataTable({ rows, truncated }: { rows: string[][]; truncated: boolean }) {
  const [header, ...body] = rows;

  if (!header) {
    return (
      <p className="p-6 text-center text-sm text-muted-foreground">
        There is nothing in this table.
      </p>
    );
  }

  return (
    <div>
      <table className="w-max min-w-full border-collapse text-xs tabular-nums">
        <thead className="sticky top-0 bg-sidebar">
          <tr>
            {header.map((cell, index) => (
              <th
                className="border-b px-3 py-2 text-left font-semibold"
                key={index}
              >
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, rowIndex) => (
            <tr className="border-b" key={rowIndex}>
              {row.map((cell, index) => (
                <td className="max-w-80 truncate px-3 py-1.5" key={index} title={cell}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {truncated && (
        <p className="p-6 text-center text-sm text-muted-foreground">
          Only the first {rows.length.toLocaleString()} rows are shown.
        </p>
      )}
    </div>
  );
}

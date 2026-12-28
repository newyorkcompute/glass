/** A read-only grid whose first row is the header. */
export function DataTable({ rows, truncated }: { rows: string[][]; truncated: boolean }) {
  const [header, ...body] = rows;

  if (!header) {
    return (
      <p className="p-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
        There is nothing in this table.
      </p>
    );
  }

  return (
    <div>
      <table className="w-max min-w-full border-collapse text-xs">
        <thead className="sticky top-0 bg-[#f3eee6] dark:bg-[#1f2025]">
          <tr>
            {header.map((cell, index) => (
              <th
                className="border-b border-black/8 px-3 py-2 text-left font-medium dark:border-white/8"
                key={index}
              >
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, rowIndex) => (
            <tr className="border-b border-black/4 dark:border-white/4" key={rowIndex}>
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
        <p className="p-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
          Only the first {rows.length.toLocaleString()} rows are shown.
        </p>
      )}
    </div>
  );
}

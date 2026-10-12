import type { ReactNode } from 'react';

export interface DataTableProps {
  /** What the table lists, for assistive technology. */
  label: string;
  /** The heads of the columns. A `numeric` column sets its figures to the
   *  right, in digits of one width. */
  columns: { label: string; numeric?: boolean }[];
  /** One row per thing listed, its cells in the order of `columns`. */
  rows: { key: string; cells: ReactNode[] }[];
  /** The words in place of the rows when there are none. */
  empty: string;
}

/**
 * A table of figures: a head row and a row per thing listed, flush with
 * the edges of the tile it stands in. With no rows it keeps its head and
 * says so in `empty`.
 * @category Dashboard
 */
export function DataTable({ label, columns, rows, empty }: DataTableProps) {
  return (
    <table className="hs-data-table" aria-label={label}>
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column.label} scope="col" data-numeric={column.numeric ? 'true' : undefined}>
              {column.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td className="hs-data-table-empty" colSpan={columns.length}>
              {empty}
            </td>
          </tr>
        ) : (
          rows.map((row) => (
            <tr key={row.key}>
              {row.cells.map((cell, index) => (
                <td
                  key={columns[index]?.label ?? index}
                  data-numeric={columns[index]?.numeric ? 'true' : undefined}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))
        )}
      </tbody>
    </table>
  );
}

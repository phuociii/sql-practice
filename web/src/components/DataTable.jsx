export default function DataTable({ columns, rows, compact = false, showIndex = false, maxHeight }) {
  if (!columns?.length) return null;
  return (
    <div className={`data-table-wrap ${compact ? 'compact' : ''}`} style={maxHeight ? { maxHeight } : undefined}>
      <table className="data-table">
        <thead>
          <tr>
            {showIndex && <th className="idx" />}
            {columns.map((c, i) => (
              <th key={i}>{c || <span className="muted">(không tên)</span>}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {showIndex && <td className="idx">{i + 1}</td>}
              {r.map((v, j) => (
                <td key={j} className={typeof v === 'number' ? 'n' : undefined}>
                  {v === null ? <span className="null">NULL</span> : String(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

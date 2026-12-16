import { useState } from 'react';
import { ChevronDown, ChevronRight, Key, LinkIcon, TableIcon } from './Icons.jsx';
import DataTable from './DataTable.jsx';

/** Danh sách bảng dạng xếp gọn: bấm tên bảng để xem cột, kiểu dữ liệu và khóa. */
export function SchemaTree({ schema, defaultOpen = 0 }) {
  const [open, setOpen] = useState(() => new Set(schema?.tables.slice(0, defaultOpen).map((t) => t.name)));
  if (!schema) return null;
  if (!schema.tables.length) return <div className="empty-note">Chưa có bảng nào.</div>;
  const toggle = (name) =>
    setOpen((s) => {
      const n = new Set(s);
      n.has(name) ? n.delete(name) : n.add(name);
      return n;
    });
  return (
    <div className="schema-tree">
      {schema.tables.map((t) => {
        const isOpen = open.has(t.name);
        return (
          <div key={t.name} className={`schema-table ${isOpen ? 'open' : ''}`}>
            <button className="schema-table-head" onClick={() => toggle(t.name)} aria-expanded={isOpen}>
              {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              <span className="schema-table-name">{t.name}</span>
              <span className="count-badge">{t.columns.length}</span>
            </button>
            {isOpen && (
              <div className="schema-cols">
                {t.columns.map((c) => (
                  <div key={c.name} className="schema-col">
                    <span className="schema-col-name">
                      {c.pk && <Key size={12} className="ico-pk" title="Khóa chính" />}
                      {c.fk && <LinkIcon size={12} className="ico-fk" title={`Khóa ngoại → ${c.fk}`} />}
                      {c.name}
                      {c.fk && <span className="fk-ref">→ {c.fk}</span>}
                    </span>
                    <span className="schema-col-type">
                      {c.type}
                      {!c.nullable && !c.pk ? ' not null' : ''}
                    </span>
                  </div>
                ))}
                {(t.uniques.length > 0 || t.checks.length > 0) && (
                  <div className="schema-extra">
                    {t.uniques.map((u) => (
                      <div key={u.join()}>UNIQUE ({u.join(', ')})</div>
                    ))}
                    {t.checks.map((c) => (
                      <div key={c}>CHECK {c}</div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
      {schema.triggers?.length > 0 && (
        <div className="schema-misc">
          <div className="label">Trigger</div>
          {schema.triggers.map((t) => (
            <div key={t.name} className="mono small">
              {t.name} <span className="muted">trên {t.table} ({t.events})</span>
            </div>
          ))}
        </div>
      )}
      {(schema.views?.length > 0 || schema.routines?.length > 0) && (
        <div className="schema-misc">
          <div className="label">View, thủ tục, hàm</div>
          {schema.views.map((v) => (
            <div key={v} className="mono small">
              {v} <span className="muted">(view)</span>
            </div>
          ))}
          {schema.routines.map((r) => (
            <div key={r.name} className="mono small">
              {r.name} <span className="muted">({r.kind.toLowerCase().replace(/_/g, ' ')})</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Dữ liệu mẫu: tối đa 3 dòng mỗi bảng. */
export function SampleData({ schema, sample }) {
  if (!schema) return null;
  return (
    <div className="sample-list">
      {schema.tables.map((t) => {
        const d = sample?.[t.name];
        if (!d) return null;
        return (
          <div key={t.name} className="sample-card">
            <div className="sample-head">
              <span>
                <TableIcon size={13} className="accent" /> {t.name}
              </span>
              <span className="muted small">
                {d.rows.length} dòng{d.total > d.rows.length ? ` / ${d.total}` : ''}
              </span>
            </div>
            <DataTable columns={d.columns} rows={d.rows} compact />
          </div>
        );
      })}
    </div>
  );
}

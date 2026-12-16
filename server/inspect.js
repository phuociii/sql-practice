// Đọc lược đồ (bảng, cột, khóa, ràng buộc, trigger) và dữ liệu của một database.
import { normalizeValue } from './db.js';

export async function readSchema(pool) {
  const cols = await pool.request().query(`
    SELECT t.name AS tbl, c.name AS col, c.column_id AS ord,
           TYPE_NAME(c.user_type_id) AS type, c.max_length, c.precision, c.scale,
           c.is_nullable, c.is_identity,
           dc.definition AS default_def
    FROM sys.tables t
    JOIN sys.columns c ON c.object_id = t.object_id
    LEFT JOIN sys.default_constraints dc ON dc.object_id = c.default_object_id
    WHERE t.is_ms_shipped = 0
    ORDER BY t.create_date, t.object_id, c.column_id`);

  const keys = await pool.request().query(`
    SELECT t.name AS tbl, kc.name AS cname, kc.type AS ktype, c.name AS col, ic.key_ordinal AS ord
    FROM sys.key_constraints kc
    JOIN sys.tables t ON t.object_id = kc.parent_object_id
    JOIN sys.index_columns ic ON ic.object_id = kc.parent_object_id AND ic.index_id = kc.unique_index_id
    JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
    ORDER BY t.name, kc.name, ic.key_ordinal`);

  const fks = await pool.request().query(`
    SELECT fk.name AS cname, tp.name AS tbl, cp.name AS col, tr.name AS ref_tbl, cr.name AS ref_col,
           fkc.constraint_column_id AS ord
    FROM sys.foreign_keys fk
    JOIN sys.foreign_key_columns fkc ON fkc.constraint_object_id = fk.object_id
    JOIN sys.tables tp ON tp.object_id = fkc.parent_object_id
    JOIN sys.columns cp ON cp.object_id = fkc.parent_object_id AND cp.column_id = fkc.parent_column_id
    JOIN sys.tables tr ON tr.object_id = fkc.referenced_object_id
    JOIN sys.columns cr ON cr.object_id = fkc.referenced_object_id AND cr.column_id = fkc.referenced_column_id
    ORDER BY fk.name, fkc.constraint_column_id`);

  const checks = await pool.request().query(`
    SELECT t.name AS tbl, cc.name AS cname, cc.definition
    FROM sys.check_constraints cc JOIN sys.tables t ON t.object_id = cc.parent_object_id
    ORDER BY t.name, cc.name`);

  const triggers = await pool.request().query(`
    SELECT tr.name, OBJECT_NAME(tr.parent_id) AS tbl,
           STUFF((SELECT ', ' + te.type_desc FROM sys.trigger_events te
                  WHERE te.object_id = tr.object_id FOR XML PATH('')), 1, 2, '') AS events
    FROM sys.triggers tr WHERE tr.parent_class = 1 ORDER BY tr.name`);

  const views = await pool.request().query(`SELECT name FROM sys.views WHERE is_ms_shipped = 0 ORDER BY name`);
  const procs = await pool.request().query(
    `SELECT name, type_desc FROM sys.objects WHERE type IN ('P','FN','IF','TF') AND is_ms_shipped = 0 ORDER BY name`,
  );

  const tables = new Map();
  for (const r of cols.recordset) {
    if (!tables.has(r.tbl)) tables.set(r.tbl, { name: r.tbl, columns: [], primaryKey: [], uniques: [], foreignKeys: [], checks: [] });
    tables.get(r.tbl).columns.push({
      name: r.col,
      type: formatType(r),
      nullable: !!r.is_nullable,
      identity: !!r.is_identity,
      default: r.default_def || null,
      pk: false,
      fk: null,
    });
  }

  const groups = groupBy(keys.recordset, (r) => r.tbl + '\u0000' + r.cname);
  for (const rows of groups.values()) {
    const t = tables.get(rows[0].tbl);
    if (!t) continue;
    const colsInKey = rows.map((r) => r.col);
    if (rows[0].ktype === 'PK') {
      t.primaryKey = colsInKey;
      t.columns.forEach((c) => (c.pk = colsInKey.includes(c.name)));
    } else {
      t.uniques.push(colsInKey);
    }
  }

  for (const rows of groupBy(fks.recordset, (r) => r.cname).values()) {
    const t = tables.get(rows[0].tbl);
    if (!t) continue;
    const fk = {
      name: rows[0].cname,
      columns: rows.map((r) => r.col),
      refTable: rows[0].ref_tbl,
      refColumns: rows.map((r) => r.ref_col),
    };
    t.foreignKeys.push(fk);
    for (const c of t.columns) if (fk.columns.includes(c.name)) c.fk = fk.refTable;
  }

  for (const r of checks.recordset) tables.get(r.tbl)?.checks.push(r.definition);

  return {
    tables: [...tables.values()],
    triggers: triggers.recordset.map((r) => ({ name: r.name, table: r.tbl, events: r.events })),
    views: views.recordset.map((r) => r.name),
    routines: procs.recordset.map((r) => ({ name: r.name, kind: r.type_desc })),
  };
}

function formatType(r) {
  const t = r.type.toLowerCase();
  if (['varchar', 'char', 'varbinary', 'binary'].includes(t)) return `${t}(${r.max_length === -1 ? 'max' : r.max_length})`;
  if (['nvarchar', 'nchar'].includes(t)) return `${t}(${r.max_length === -1 ? 'max' : r.max_length / 2})`;
  if (['decimal', 'numeric'].includes(t)) return `${t}(${r.precision},${r.scale})`;
  if (['datetime2', 'time', 'datetimeoffset'].includes(t) && r.scale !== 7) return `${t}(${r.scale})`;
  return t;
}

function groupBy(arr, keyFn) {
  const m = new Map();
  for (const x of arr) {
    const k = keyFn(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
}

/** Đọc dữ liệu các bảng. limit: số dòng tối đa mỗi bảng (null = tất cả). */
export async function readData(pool, tableNames, { limit = null } = {}) {
  const out = {};
  for (const name of tableNames) {
    const req = pool.request();
    req.arrayRowMode = true;
    const top = limit ? `TOP (${Number(limit)}) ` : '';
    const res = await req.query(`SELECT ${top}* FROM [${name.replace(/]/g, ']]')}]`);
    const count = await pool.request().query(`SELECT COUNT(*) AS n FROM [${name.replace(/]/g, ']]')}]`);
    out[name] = {
      columns: (res.columns?.[0] || []).map((c) => c.name),
      rows: res.recordset.map((r) => r.map(normalizeValue)),
      total: count.recordset[0].n,
    };
  }
  return out;
}

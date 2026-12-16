// So kết quả của người làm với kết quả của câu đáp án.
//  - query : so bảng kết quả cuối cùng (tên cột phân biệt hoa thường, giá trị, số dòng, thứ tự nếu cần)
//  - schema: so lược đồ (bảng, cột, kiểu, khóa chính, khóa ngoại, unique, check, trigger)
//  - data  : so toàn bộ dữ liệu các bảng sau khi chạy (không quan tâm thứ tự dòng)

const MAX_REASONS = 8;

export function compareResultSets(actual, expected, { orderMatters = false } = {}) {
  if (!expected) return { passed: true, reasons: [] };
  if (!actual) return { passed: false, reasons: ['Câu lệnh không trả về bảng kết quả nào (cần có câu SELECT).'] };

  const reasons = [];
  if (actual.columns.length !== expected.columns.length) {
    reasons.push(`Số cột khác: kết quả của bạn có ${actual.columns.length} cột, đáp án có ${expected.columns.length} cột.`);
  } else {
    actual.columns.forEach((c, i) => {
      if (c !== expected.columns[i]) reasons.push(`Cột thứ ${i + 1} tên là "${c}", đáp án là "${expected.columns[i]}".`);
    });
  }
  if (reasons.length) return { passed: false, reasons };

  if (actual.rows.length !== expected.rows.length) {
    return {
      passed: false,
      reasons: [`Số dòng khác: kết quả của bạn có ${actual.rows.length} dòng, đáp án có ${expected.rows.length} dòng.`],
    };
  }

  const a = actual.rows.map(rowKey);
  const e = expected.rows.map(rowKey);
  if (orderMatters) {
    const i = a.findIndex((k, idx) => k !== e[idx]);
    if (i >= 0) {
      const sameSet = sameMultiset(a, e);
      return {
        passed: false,
        reasons: [
          sameSet
            ? 'Các dòng đúng nhưng sai thứ tự (đề yêu cầu sắp xếp).'
            : `Dữ liệu khác từ dòng ${i + 1}.`,
        ],
      };
    }
  } else if (!sameMultiset(a, e)) {
    return { passed: false, reasons: ['Giá trị các dòng khác với đáp án.'] };
  }
  return { passed: true, reasons: [] };
}

function rowKey(row) {
  return JSON.stringify(row.map((v) => (typeof v === 'string' ? v.trimEnd() : v)));
}

function sameMultiset(a, b) {
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.every((k, i) => k === sb[i]);
}

const up = (s) => String(s).toUpperCase();

export function compareSchemas(actual, expected) {
  const reasons = [];
  const aT = new Map(actual.tables.map((t) => [up(t.name), t]));
  const eT = new Map(expected.tables.map((t) => [up(t.name), t]));

  for (const [k, et] of eT) if (!aT.has(k)) reasons.push(`Thiếu bảng ${et.name}.`);
  for (const [k, at] of aT) if (!eT.has(k)) reasons.push(`Thừa bảng ${at.name}.`);

  for (const [k, et] of eT) {
    const at = aT.get(k);
    if (!at) continue;
    const aC = new Map(at.columns.map((c) => [up(c.name), c]));
    const eC = new Map(et.columns.map((c) => [up(c.name), c]));
    for (const [ck, ec] of eC) {
      const ac = aC.get(ck);
      if (!ac) reasons.push(`Bảng ${et.name} thiếu cột ${ec.name}.`);
      else if (ac.type !== ec.type) reasons.push(`Cột ${et.name}.${ec.name} có kiểu ${ac.type}, đáp án là ${ec.type}.`);
    }
    for (const [ck, ac] of aC) if (!eC.has(ck)) reasons.push(`Bảng ${et.name} thừa cột ${ac.name}.`);

    if (setKey(at.primaryKey) !== setKey(et.primaryKey)) {
      reasons.push(
        `Khóa chính của ${et.name} là (${at.primaryKey.join(', ') || 'không có'}), đáp án là (${et.primaryKey.join(', ') || 'không có'}).`,
      );
    }
    const fkKey = (f) => `${setKey(f.columns)}->${up(f.refTable)}`;
    const aF = new Set(at.foreignKeys.map(fkKey));
    const eF = new Set(et.foreignKeys.map(fkKey));
    for (const f of et.foreignKeys) {
      if (!aF.has(fkKey(f))) reasons.push(`Bảng ${et.name} thiếu khóa ngoại (${f.columns.join(', ')}) tham chiếu ${f.refTable}.`);
    }
    for (const f of at.foreignKeys) {
      if (!eF.has(fkKey(f))) reasons.push(`Bảng ${et.name} có khóa ngoại thừa (${f.columns.join(', ')}) tham chiếu ${f.refTable}.`);
    }
    const aU = new Set(at.uniques.map(setKey));
    for (const u of et.uniques) if (!aU.has(setKey(u))) reasons.push(`Bảng ${et.name} thiếu ràng buộc UNIQUE (${u.join(', ')}).`);
    if (at.checks.length < et.checks.length) {
      reasons.push(`Bảng ${et.name} có ${at.checks.length} ràng buộc CHECK, đáp án có ${et.checks.length}.`);
    }
  }

  const aTr = new Set(actual.triggers.map((t) => up(t.table)));
  for (const t of expected.triggers) if (!aTr.has(up(t.table))) reasons.push(`Thiếu trigger trên bảng ${t.table}.`);

  return { passed: reasons.length === 0, reasons: trim(reasons) };
}

function setKey(cols) {
  return (cols || []).map(up).sort().join(',');
}

export function compareData(actual, expected) {
  const reasons = [];
  for (const [name, e] of Object.entries(expected)) {
    const key = Object.keys(actual).find((k) => up(k) === up(name));
    const a = key && actual[key];
    if (!a) {
      reasons.push(`Không còn bảng ${name}.`);
      continue;
    }
    if (a.rows.length !== e.rows.length) {
      reasons.push(`Bảng ${name} có ${a.rows.length} dòng, đáp án có ${e.rows.length} dòng.`);
      continue;
    }
    if (!sameMultiset(a.rows.map(rowKey), e.rows.map(rowKey))) reasons.push(`Dữ liệu bảng ${name} khác với đáp án.`);
  }
  return { passed: reasons.length === 0, reasons: trim(reasons) };
}

function trim(reasons) {
  return reasons.length > MAX_REASONS ? [...reasons.slice(0, MAX_REASONS), `… và ${reasons.length - MAX_REASONS} khác biệt khác.`] : reasons;
}

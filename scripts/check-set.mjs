#!/usr/bin/env node
// Kiểm tra một file đề (data/sets/<id>.json) trên SQL Server thật.
//   node scripts/check-set.mjs data/sets/qlbh.json [--json]
// Báo LỖI (đề chưa dùng được) và CẢNH BÁO (đề chạy được nhưng chấm có thể kém chính xác).
// Thoát với mã 1 nếu có lỗi.
import fs from 'node:fs';
import path from 'node:path';

try {
  process.loadEnvFile();
} catch {
  /* không có .env */
}

const { normalizeSet } = await import('../server/store.js');
const { initDb, withTempDb, runScript } = await import('../server/db.js');
const { expectedFor, testcasesFor, setOverview } = await import('../server/judge.js');

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const asJson = args.includes('--json');
if (!file) {
  console.error('Cách dùng: node scripts/check-set.mjs <file đề .json> [--json]');
  process.exit(2);
}

const errors = [];
const warnings = [];
const info = [];
const err = (where, msg) => errors.push({ where, msg });
const warn = (where, msg) => warnings.push({ where, msg });

let raw;
try {
  raw = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch (e) {
  console.error(`Không đọc được ${file}: ${e.message}`);
  process.exit(1);
}

// ---- 1. Kiểm tra cấu trúc ----
let set;
try {
  set = normalizeSet(raw);
} catch (e) {
  err('đề', e.message);
  finish();
}

const expectedName = path.basename(file, '.json');
if (set.id !== expectedName) err('đề', `Mã đề "${set.id}" phải trùng tên file "${expectedName}.json".`);
if (!set.description.trim()) warn('đề', 'Chưa có mô tả cơ sở dữ liệu.');
if (!set.setupSql.trim()) err('đề', 'Chưa có script tạo CSDL và dữ liệu (setupSql).');
if (!set.questions.length) err('đề', 'Đề chưa có câu hỏi nào.');
if (!set.testcases.length) warn('đề', 'Chưa có bộ test ẩn: câu trả lời chép cứng theo dữ liệu mẫu vẫn đạt.');

const rawIds = (raw.questions || []).map((q) => q.id);
const dup = rawIds.filter((id, i) => id && rawIds.indexOf(id) !== i);
if (dup.length) err('đề', `Trùng mã câu: ${[...new Set(dup)].join(', ')}.`);
for (const [i, q] of (raw.questions || []).entries()) {
  if (!q.id) err(`câu ${i + 1}`, 'Thiếu id (mỗi câu cần id cố định để lưu bài nộp).');
}

const nondeterministic = /\b(GETDATE|SYSDATETIME|CURRENT_TIMESTAMP|NEWID|RAND)\s*\(/i;
if (nondeterministic.test(set.setupSql)) err('đề', 'Script tạo dữ liệu dùng hàm cho kết quả thay đổi theo lần chạy (GETDATE, NEWID, RAND…).');

for (const [i, q] of set.questions.entries()) {
  const where = `câu ${i + 1} (${q.id})`;
  if (!q.content.trim()) err(where, 'Chưa có nội dung câu hỏi.');
  if (!q.answerSql.trim()) err(where, 'Chưa có câu đáp án.');
  if (nondeterministic.test(q.answerSql)) warn(where, 'Đáp án dùng GETDATE/NEWID/RAND: kết quả có thể thay đổi theo lần chạy.');
  if (q.points <= 0) warn(where, 'Điểm bằng 0.');
  if (q.type === 'query' && /\bORDER\s+BY\b/i.test(q.answerSql) && !q.orderMatters && !/\bTOP\b/i.test(q.answerSql)) {
    warn(where, 'Đáp án có ORDER BY nhưng orderMatters = false (không chấm thứ tự). Nếu đề yêu cầu sắp xếp, đặt orderMatters = true.');
  }
  if (q.type === 'query' && q.orderMatters && !/\bORDER\s+BY\b/i.test(q.answerSql)) {
    err(where, 'orderMatters = true nhưng đáp án không có ORDER BY.');
  }
  if (q.type === 'schema' && q.startFrom === 'empty' && /\bINSERT\b/i.test(q.answerSql)) {
    warn(where, 'Câu Lược đồ chỉ so cấu trúc; phần INSERT trong đáp án không được chấm.');
  }
}

if (errors.length) finish();

// ---- 2. Chạy trên SQL Server ----
try {
  await initDb();
} catch (e) {
  err('SQL Server', `Không kết nối được: ${e.message}. Chạy "npm run db:up" rồi đợi khoảng 30 giây.`);
  finish();
}

const overview = await setOverview(set);
if (overview.error) {
  err('setupSql', overview.error);
  finish();
}
info.push(`Script tạo dữ liệu: ${overview.schema.tables.length} bảng (${overview.schema.tables.map((t) => `${t.name} ${overview.sample[t.name]?.total ?? 0} dòng`).join(', ')}).`);
for (const t of overview.schema.tables) {
  if (!t.primaryKey.length) warn(`bảng ${t.name}`, 'Không có khóa chính.');
  if ((overview.sample[t.name]?.total ?? 0) === 0) warn(`bảng ${t.name}`, 'Không có dòng dữ liệu nào.');
}

for (const tc of set.testcases) {
  const r = await withTempDb(async ({ admin }) => {
    const a = await runScript(admin, set.setupSql);
    return a.ok ? runScript(admin, tc.sql) : a;
  });
  if (!r.ok) err(`bộ test "${tc.name}"`, `${r.error.message}${r.error.line ? ` (dòng ${r.error.line})` : ''}`);
}

for (const [i, q] of set.questions.entries()) {
  const where = `câu ${i + 1} (${q.id})`;
  const tcs = testcasesFor(set, q, 'submit');
  const results = [];
  for (const tc of tcs) {
    try {
      results.push({ tc, exp: await expectedFor(set, q, tc) });
    } catch (e) {
      err(where, `${tc.name}: ${e.message}`);
    }
  }
  if (results.length !== tcs.length) continue;

  if (q.type === 'query') {
    const rows = results.map((r) => r.exp.result?.rows.length ?? null);
    if (rows[0] === null) {
      err(where, 'Đáp án không trả về bảng kết quả nào (câu Truy vấn cần câu SELECT cuối cùng).');
      continue;
    }
    const cols = results[0].exp.result.columns;
    if (cols.some((c) => !c)) err(where, 'Có cột kết quả không tên: đặt bí danh bằng AS.');
    const dupCols = cols.filter((c, k) => cols.indexOf(c) !== k);
    if (dupCols.length) err(where, `Trùng tên cột kết quả: ${dupCols.join(', ')}.`);
    const missing = cols.filter((c) => c && !q.content.includes(c));
    if (missing.length) warn(where, `Nội dung câu hỏi chưa nêu tên cột kết quả: ${missing.join(', ')} (chấm phân biệt hoa thường).`);
    if (rows[0] === 0) warn(where, 'Trên dữ liệu mẫu, đáp án trả về 0 dòng: người làm khó tự kiểm tra. Nên thêm dữ liệu.');
    if (results.length > 1) {
      const keys = results.map((r) => JSON.stringify(r.exp.result.rows));
      if (keys.every((k) => k === keys[0])) {
        warn(where, 'Kết quả giống hệt nhau trên mọi bộ test: bộ test ẩn không bắt được câu trả lời chép cứng.');
      }
    }
    if (q.orderMatters) {
      const tie = results.find((r) => hasOrderTies(q, r.exp.result));
      if (tie) warn(where, `Có các dòng trùng giá trị trên mọi cột ở ${tie.tc.name}: thứ tự giữa chúng không xác định.`);
    }
    info.push(`${where}: ${results.map((r) => `${r.exp.result.rows.length}`).join(' / ')} dòng (mặc định / bộ ẩn).`);
  } else if (q.type === 'schema') {
    info.push(`${where}: đáp án tạo ${results[0].exp.schema.tables.length} bảng.`);
  } else {
    const before = await withTempDb(async ({ admin }) => {
      await runScript(admin, set.setupSql);
      const { readData } = await import('../server/inspect.js');
      return readData(admin, overview.schema.tables.map((t) => t.name));
    });
    if (JSON.stringify(before) === JSON.stringify(results[0].exp.data)) {
      warn(where, 'Đáp án không làm thay đổi dữ liệu nào trên dữ liệu mẫu: câu Dữ liệu sẽ cho điểm cả khi người làm không làm gì.');
    }
    info.push(`${where}: đáp án chạy được trên ${results.length} bộ test.`);
  }
}

finish();

function hasOrderTies(q, result) {
  const keys = result.rows.map((r) => JSON.stringify(r));
  return new Set(keys).size !== keys.length;
}

function finish() {
  if (asJson) {
    console.log(JSON.stringify({ ok: errors.length === 0, errors, warnings, info }, null, 2));
  } else {
    for (const l of info) console.log(`  ${l}`);
    for (const w of warnings) console.log(`CẢNH BÁO [${w.where}] ${w.msg}`);
    for (const e of errors) console.log(`LỖI [${e.where}] ${e.msg}`);
    console.log(errors.length ? `\n${errors.length} lỗi, ${warnings.length} cảnh báo.` : `\nĐề dùng được. ${warnings.length} cảnh báo.`);
  }
  process.exit(errors.length ? 1 : 0);
}

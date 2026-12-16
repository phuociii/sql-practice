#!/usr/bin/env node
// Chấm thử một lời giải cho một câu, trên mọi bộ test, không lưu bài nộp.
//   node scripts/try-answer.mjs data/sets/<id>.json <id-câu> <file.sql | ->
// Dùng "-" để đọc lời giải từ stdin.
import fs from 'node:fs';

try {
  process.loadEnvFile();
} catch {
  /* không có .env */
}

const { normalizeSet } = await import('../server/store.js');
const { submitCode } = await import('../server/judge.js');

const [file, qid, sqlFile] = process.argv.slice(2);
if (!file || !qid || !sqlFile) {
  console.error('Cách dùng: node scripts/try-answer.mjs data/sets/<id>.json <id-câu> <file.sql | ->');
  process.exit(2);
}

const set = normalizeSet(JSON.parse(fs.readFileSync(file, 'utf8')));
const q = set.questions.find((x) => x.id === qid);
if (!q) {
  console.error(`Không có câu "${qid}". Các câu: ${set.questions.map((x) => x.id).join(', ')}`);
  process.exit(2);
}
const sql = fs.readFileSync(sqlFile === '-' ? 0 : sqlFile, 'utf8');
const r = await submitCode(set, q, sql);

if (r.setupError) {
  console.log(`Đề lỗi: ${r.error.message}`);
  process.exit(1);
}
if (!r.ok) console.log(`Lỗi khi chạy: ${r.error.message}${r.error.line ? ` (dòng ${r.error.line})` : ''}`);
for (const t of r.tests) {
  console.log(`${t.passed ? 'ĐẠT ' : 'TRƯỢT'} ${t.name}${t.reasons?.length ? ': ' + t.reasons.join(' ') : ''}${t.error ? ' ' + t.error : ''}`);
}
console.log(r.passed ? `=> Đạt (${r.score}/${q.points} điểm)` : '=> Chưa đạt');
process.exit(r.passed ? 0 : 3);

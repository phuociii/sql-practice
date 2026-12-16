#!/usr/bin/env node
// Ghép một đề từ thư mục bản nháp thành data/sets/<id>.json.
//   node scripts/build-set.mjs drafts/<id>
//
// Cấu trúc thư mục bản nháp:
//   de.json          thông tin đề và danh sách câu (không chứa SQL)
//   mo-ta.md         mô tả cơ sở dữ liệu (định dạng **đậm**, __gạch chân__, *nghiêng*)
//   setup.sql        script tạo bảng và dữ liệu mẫu
//   tests/<id>.sql   mỗi bộ test ẩn một file, id khai báo trong de.json
//   answers/<id>.sql mỗi câu một file đáp án, id là id của câu
//   starters/<id>.sql (không bắt buộc) code khởi đầu của câu
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = process.argv[2];
if (!dir) {
  console.error('Cách dùng: node scripts/build-set.mjs drafts/<id>');
  process.exit(2);
}

const read = (rel, required = true) => {
  const p = path.join(dir, rel);
  if (!fs.existsSync(p)) {
    if (required) throw new Error(`Thiếu file ${p}`);
    return '';
  }
  return fs.readFileSync(p, 'utf8').replace(/\r\n?/g, '\n');
};

try {
  const meta = JSON.parse(read('de.json'));
  const set = {
    id: meta.id,
    title: meta.title,
    dbName: meta.dbName || '',
    order: meta.order || 0,
    description: read('mo-ta.md').trim(),
    setupSql: read('setup.sql').trimEnd() + '\n',
    testcases: (meta.testcases || []).map((t) => ({ id: t.id, name: t.name, sql: read(`tests/${t.id}.sql`).trimEnd() })),
    questions: (meta.questions || []).map((q) => ({
      id: q.id,
      title: q.title,
      points: q.points ?? 1,
      type: q.type || 'query',
      startFrom: q.startFrom || 'setup',
      orderMatters: !!q.orderMatters,
      content: q.content,
      starterSql: read(`starters/${q.id}.sql`, false).trimEnd(),
      answerSql: read(`answers/${q.id}.sql`).trimEnd(),
    })),
  };
  const out = path.join(ROOT, 'data', 'sets', `${set.id}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(set, null, 2) + '\n');
  console.log(`Đã ghi ${path.relative(process.cwd(), out)} (${set.questions.length} câu, ${set.testcases.length} bộ test ẩn).`);
} catch (e) {
  console.error(e.message);
  process.exit(1);
}

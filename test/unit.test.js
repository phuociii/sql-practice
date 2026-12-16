import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitBatches } from '../server/sqlsplit.js';
import { compareResultSets, compareSchemas, compareData } from '../server/grader.js';

test('tách lô lệnh theo GO và giữ số dòng bắt đầu', () => {
  const b = splitBatches("CREATE TABLE A (X INT)\nGO\n\nSELECT 'GO'\n/*\nGO\n*/\ngo -- chú thích\nSELECT 2");
  assert.equal(b.length, 3);
  assert.equal(b[0].startLine, 1);
  assert.equal(b[1].startLine, 3);
  assert.match(b[1].sql, /\/\*\nGO\n\*\//);
  assert.equal(b[2].startLine, 9);
});

test('so bảng kết quả: tên cột phân biệt hoa thường', () => {
  const e = { columns: ['MASP'], rows: [['A'], ['B']] };
  assert.equal(compareResultSets({ columns: ['MASP'], rows: [['B'], ['A']] }, e).passed, true);
  assert.equal(compareResultSets({ columns: ['masp'], rows: [['A'], ['B']] }, e).passed, false);
});

test('so bảng kết quả: thứ tự dòng khi đề yêu cầu', () => {
  const e = { columns: ['X'], rows: [[1], [2]] };
  const r = compareResultSets({ columns: ['X'], rows: [[2], [1]] }, e, { orderMatters: true });
  assert.equal(r.passed, false);
  assert.match(r.reasons[0], /sai thứ tự/);
});

test('so bảng kết quả: khác số dòng và trùng lặp', () => {
  const e = { columns: ['X'], rows: [[1], [1]] };
  assert.equal(compareResultSets({ columns: ['X'], rows: [[1]] }, e).passed, false);
  assert.equal(compareResultSets({ columns: ['X'], rows: [[1], [2]] }, e).passed, false);
});

const tbl = (name, cols, pk, fks = []) => ({
  name,
  columns: cols.map(([n, t]) => ({ name: n, type: t })),
  primaryKey: pk,
  uniques: [],
  checks: [],
  foreignKeys: fks,
});

test('so lược đồ: thiếu khóa ngoại và sai kiểu', () => {
  const expected = {
    tables: [tbl('A', [['ID', 'int']], ['ID']), tbl('B', [['ID', 'int'], ['AID', 'int']], ['ID'], [{ columns: ['AID'], refTable: 'A' }])],
    triggers: [],
  };
  assert.equal(compareSchemas(expected, expected).passed, true);
  const actual = {
    tables: [tbl('a', [['id', 'int']], ['id']), tbl('B', [['ID', 'int'], ['AID', 'bigint']], ['ID'])],
    triggers: [],
  };
  const r = compareSchemas(actual, expected);
  assert.equal(r.passed, false);
  assert.equal(r.reasons.length, 2);
});

test('so dữ liệu các bảng không phụ thuộc thứ tự dòng', () => {
  const e = { T: { columns: ['X'], rows: [[1], [2]] } };
  assert.equal(compareData({ t: { columns: ['X'], rows: [[2], [1]] } }, e).passed, true);
  assert.equal(compareData({ T: { columns: ['X'], rows: [[2], [3]] } }, e).passed, false);
});

// Chạy code của người làm và code đáp án trên các bộ test, rồi so kết quả.
import crypto from 'node:crypto';
import { withTempDb, runScript } from './db.js';
import { readSchema, readData } from './inspect.js';
import { compareResultSets, compareSchemas, compareData } from './grader.js';

const MAX_DISPLAY_ROWS = 500;
const cache = new Map(); // kết quả của đáp án và lược đồ đề, theo mã băm nội dung

function hash(...parts) {
  return crypto.createHash('sha1').update(parts.join('\u0000')).digest('hex');
}

function remember(key, compute) {
  if (!cache.has(key)) {
    const p = compute().catch((err) => {
      cache.delete(key);
      throw err;
    });
    cache.set(key, p);
    if (cache.size > 500) cache.delete(cache.keys().next().value);
  }
  return cache.get(key);
}

/** Các bộ test: bộ mặc định (chỉ dữ liệu của đề) và các bộ thêm dữ liệu ẩn. */
export function testcasesFor(set, question, mode) {
  const def = { id: 'default', name: 'Bộ test mặc định', sql: '' };
  if (mode === 'run' || question.startFrom === 'empty' || question.type === 'schema') return [def];
  return [def, ...set.testcases];
}

class SetupError extends Error {}

async function prepare(admin, set, question, tc) {
  if (question.startFrom === 'empty') return;
  for (const [label, script] of [
    ['script tạo dữ liệu của đề', set.setupSql],
    [`dữ liệu của ${tc.name}`, tc.sql],
  ]) {
    if (!script.trim()) continue;
    const r = await runScript(admin, script);
    if (!r.ok) throw new SetupError(`Lỗi trong ${label}: ${r.error.message}${r.error.line ? ` (dòng ${r.error.line})` : ''}`);
  }
}

async function capture(admin, question, run) {
  if (question.type === 'query') return { result: run.resultSets.at(-1) || null };
  const schema = await readSchema(admin);
  if (question.type === 'schema') return { schema };
  return { data: await readData(admin, schema.tables.map((t) => t.name)) };
}

/** Kết quả mong đợi của một câu trên một bộ test (chạy đáp án, có lưu tạm). */
export function expectedFor(set, question, tc) {
  const key = hash('exp', question.type, question.startFrom, question.startFrom === 'empty' ? '' : set.setupSql, tc.sql, question.answerSql);
  return remember(key, () =>
    withTempDb(async ({ admin }) => {
      await prepare(admin, set, question, tc);
      const run = await runScript(admin, question.answerSql);
      if (!run.ok) throw new SetupError(`Câu đáp án bị lỗi: ${run.error.message}${run.error.line ? ` (dòng ${run.error.line})` : ''}`);
      return capture(admin, question, run);
    }),
  );
}

function compare(question, actual, expected) {
  if (question.type === 'query') return compareResultSets(actual.result, expected.result, { orderMatters: question.orderMatters });
  if (question.type === 'schema') return compareSchemas(actual.schema, expected.schema);
  return compareData(actual.data, expected.data);
}

function hasAnswer(question) {
  return question.answerSql.trim().length > 0;
}

/**
 * Chạy code trên một bộ test.
 * Trả về thông tin hiển thị (bảng kết quả, lỗi, thời gian) và kết quả so với đáp án.
 */
async function runOne(set, question, tc, code, { lineOffset = 0, detail = false } = {}) {
  const expectedPromise = hasAnswer(question) ? expectedFor(set, question, tc) : Promise.resolve(null);
  expectedPromise.catch(() => {});
  return withTempDb(async ({ admin, runner, kill }) => {
    await prepare(admin, set, question, tc);
    const started = performance.now();
    const run = await runScript(runner, code, { lineOffset, kill });
    const timeMs = Math.round(performance.now() - started);

    const out = {
      testcase: tc.name,
      ok: run.ok,
      timeMs,
      error: run.error,
      rowsAffected: run.rowsAffected,
      messages: run.messages.slice(0, 50),
    };

    let actual = null;
    if (run.ok) actual = await capture(admin, question, run);

    if (detail) {
      out.resultSets = run.resultSets.map(limitRows);
      out.userSchema = actual?.schema || (await readSchema(admin));
    }

    let expected = null;
    try {
      expected = await expectedPromise;
    } catch (err) {
      out.test = { passed: false, configError: true, reasons: [err.message] };
      return out;
    }

    if (!run.ok) {
      out.test = { passed: false, reasons: ['Câu lệnh bị lỗi khi thực thi.'] };
    } else if (!expected) {
      out.test = { passed: true, noAnswer: true, reasons: [] };
    } else {
      out.test = compare(question, actual, expected);
    }
    if (detail && run.ok && question.type === 'query' && expected?.result && !out.test.passed) {
      out.test.expected = limitRows(expected.result);
    }
    return out;
  });
}

function limitRows(rs) {
  if (!rs) return rs;
  return rs.rows.length > MAX_DISPLAY_ROWS
    ? { ...rs, rows: rs.rows.slice(0, MAX_DISPLAY_ROWS), truncated: rs.rows.length }
    : rs;
}

/** Thực thi: chạy trên bộ test mặc định, trả đủ chi tiết để hiển thị. */
export async function runCode(set, question, code, { lineOffset = 0 } = {}) {
  try {
    return await runOne(set, question, testcasesFor(set, question, 'run')[0], code, { lineOffset, detail: true });
  } catch (err) {
    if (err instanceof SetupError) return { ok: false, setupError: true, error: { message: err.message } };
    throw err;
  }
}

/** Nộp bài: chạy trên mọi bộ test. */
export async function submitCode(set, question, code) {
  const tcs = testcasesFor(set, question, 'submit');
  let results;
  try {
    results = await Promise.all(tcs.map((tc, i) => runOne(set, question, tc, code, { detail: i === 0 })));
  } catch (err) {
    if (err instanceof SetupError) return { ok: false, setupError: true, error: { message: err.message } };
    throw err;
  }
  const first = results[0];
  const passed = results.every((r) => r.test?.passed);
  return {
    ...first,
    passed,
    score: passed ? question.points : 0,
    tests: results.map((r, i) => ({
      name: i === 0 ? r.testcase : `Bộ test ẩn ${i}`,
      passed: !!r.test?.passed,
      // Chỉ cho xem lý do sai ở bộ mặc định; bộ ẩn chỉ báo đạt/không đạt.
      reasons: i === 0 ? r.test?.reasons || [] : [],
      error: i === 0 ? null : r.error ? 'Câu lệnh bị lỗi trên bộ test này.' : null,
      timeMs: r.timeMs,
    })),
  };
}

/** Lược đồ và dữ liệu mẫu (tối đa 3 dòng mỗi bảng) của đề, hiển thị ở thẻ Lược đồ. */
export function setOverview(set) {
  return remember(hash('overview', set.setupSql), () =>
    withTempDb(async ({ admin }) => {
      const r = set.setupSql.trim() ? await runScript(admin, set.setupSql) : { ok: true };
      if (!r.ok) return { error: `Script tạo dữ liệu của đề bị lỗi: ${r.error.message}`, schema: null, sample: {} };
      const schema = await readSchema(admin);
      const sample = await readData(admin, schema.tables.map((t) => t.name), { limit: 3 });
      return { schema, sample };
    }),
  );
}

/** Kiểm tra cả đề (dùng ở trang soạn đề): script tạo dữ liệu, từng bộ test, từng câu đáp án. */
export async function checkSet(set) {
  const overview = await setOverview(set);
  const questions = [];
  for (const q of set.questions) {
    const tcs = testcasesFor(set, q, 'submit');
    const entry = { id: q.id, title: q.title, ok: true, messages: [], preview: null };
    if (!hasAnswer(q)) {
      entry.ok = false;
      entry.messages.push('Chưa có câu đáp án: mọi câu chạy được sẽ được tính là đúng.');
    }
    for (const tc of tcs) {
      if (!hasAnswer(q)) break;
      try {
        const exp = await expectedFor(set, q, tc);
        if (tc.id === 'default') {
          if (q.type === 'query') {
            entry.preview = exp.result ? limitRows(exp.result) : null;
            if (!exp.result) {
              entry.ok = false;
              entry.messages.push('Câu đáp án không trả về bảng kết quả nào.');
            } else entry.messages.push(`Bộ mặc định: đáp án trả về ${exp.result.rows.length} dòng.`);
          } else if (q.type === 'schema') {
            entry.messages.push(`Đáp án tạo ra ${exp.schema.tables.length} bảng.`);
          } else {
            entry.messages.push('Đáp án chạy được trên bộ mặc định.');
          }
        } else if (q.type === 'query') {
          entry.messages.push(`${tc.name}: đáp án trả về ${exp.result?.rows.length ?? 0} dòng.`);
        }
      } catch (err) {
        entry.ok = false;
        entry.messages.push(`${tc.name}: ${err.message}`);
      }
    }
    questions.push(entry);
  }
  return { overviewError: overview.error || null, tables: overview.schema?.tables.length ?? 0, questions };
}

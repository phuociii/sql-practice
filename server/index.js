import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

try {
  process.loadEnvFile();
} catch {
  /* không có .env: dùng giá trị mặc định */
}

const express = (await import('express')).default;
const { initDb, adminPool } = await import('./db.js');
const store = await import('./store.js');
const judge = await import('./judge.js');

const app = express();
app.use(express.json({ limit: '2mb' }));

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function findQuestion(set, qid) {
  const q = set.questions.find((x) => x.id === qid);
  if (!q) throw store.httpError(404, 'Không tìm thấy câu hỏi.');
  return q;
}

function codeFrom(req) {
  const sql = String(req.body?.sql ?? '');
  if (!sql.trim()) throw store.httpError(400, 'Chưa có câu lệnh SQL nào để chạy.');
  if (sql.length > 200_000) throw store.httpError(400, 'Câu lệnh quá dài.');
  return sql;
}

// ---- Trạng thái ----
app.get('/api/health', wrap(async (req, res) => {
  const started = performance.now();
  try {
    const pool = await adminPool();
    await pool.request().query('SELECT 1');
    res.json({ ok: true, db: true, latencyMs: Math.round(performance.now() - started) });
  } catch (err) {
    res.json({ ok: true, db: false, error: err.message });
  }
}));

// ---- Làm bài ----
app.get('/api/sets', wrap(async (req, res) => {
  const sets = await store.listSets();
  const out = [];
  for (const s of sets) {
    const subs = await store.getSubmissions(s.id);
    const done = s.questions.filter((q) => subs.questions[q.id]);
    out.push({
      id: s.id,
      title: s.title,
      dbName: s.dbName,
      questionCount: s.questions.length,
      totalPoints: s.questions.reduce((a, q) => a + q.points, 0),
      submittedCount: done.length,
      score: s.questions.reduce((a, q) => a + (subs.questions[q.id]?.score || 0), 0),
      finishedAt: subs.finishedAt,
    });
  }
  res.json(out);
}));

app.get('/api/sets/:id', wrap(async (req, res) => {
  res.json(store.publicSet(await store.getSet(req.params.id)));
}));

app.get('/api/sets/:id/overview', wrap(async (req, res) => {
  res.json(await judge.setOverview(await store.getSet(req.params.id)));
}));

app.post('/api/sets/:id/questions/:qid/run', wrap(async (req, res) => {
  const set = await store.getSet(req.params.id);
  const q = findQuestion(set, req.params.qid);
  const lineOffset = Math.max(0, Number(req.body?.lineOffset) || 0);
  res.json(await judge.runCode(set, q, codeFrom(req), { lineOffset }));
}));

app.post('/api/sets/:id/questions/:qid/submit', wrap(async (req, res) => {
  const set = await store.getSet(req.params.id);
  const q = findQuestion(set, req.params.qid);
  const sql = codeFrom(req);
  const result = await judge.submitCode(set, q, sql);
  if (!result.setupError) {
    await store.saveSubmission(set.id, q.id, {
      sql,
      submittedAt: new Date().toISOString(),
      passed: result.passed,
      score: result.score,
      tests: result.tests.map(({ name, passed }) => ({ name, passed })),
    });
  }
  res.json(result);
}));

app.get('/api/sets/:id/submissions', wrap(async (req, res) => {
  res.json(await store.getSubmissions(req.params.id));
}));

// Nộp bài thi: chấm thêm các câu có code nhưng chưa từng nộp, rồi đánh dấu đã hoàn thành.
app.post('/api/sets/:id/finish', wrap(async (req, res) => {
  const set = await store.getSet(req.params.id);
  const drafts = req.body?.drafts || {};
  const subs = await store.getSubmissions(set.id);
  for (const q of set.questions) {
    const draft = String(drafts[q.id] ?? '');
    if (subs.questions[q.id] || !draft.trim()) continue;
    const r = await judge.submitCode(set, q, draft);
    if (r.setupError) continue;
    await store.saveSubmission(set.id, q.id, {
      sql: draft,
      submittedAt: new Date().toISOString(),
      passed: r.passed,
      score: r.score,
      tests: r.tests.map(({ name, passed }) => ({ name, passed })),
      autoSubmitted: true,
    });
  }
  res.json(await store.updateSubmissions(set.id, { finishedAt: new Date().toISOString() }));
}));

// Làm lại từ đầu: xóa bài nộp của đề.
app.delete('/api/sets/:id/submissions', wrap(async (req, res) => {
  await store.getSet(req.params.id);
  res.json(await store.updateSubmissions(req.params.id, { questions: {}, finishedAt: null }));
}));

app.get('/api/sets/:id/download', wrap(async (req, res) => {
  const set = await store.getSet(req.params.id);
  const subs = await store.getSubmissions(set.id);
  const lines = [
    `-- ${set.title}`,
    `-- Tải lúc ${formatTime(new Date().toISOString())}`,
    '',
  ];
  set.questions.forEach((q, i) => {
    const s = subs.questions[q.id];
    lines.push(`-- ===== Câu ${i + 1}. ${q.title} (${q.points} điểm) =====`);
    if (!s) {
      lines.push('-- Chưa nộp câu này.', '');
      return;
    }
    lines.push(`-- Nộp lúc ${formatTime(s.submittedAt)} · ${s.passed ? 'Đạt' : 'Chưa đạt'} · ${s.score} điểm`);
    lines.push(s.sql.trimEnd(), 'GO', '');
  });
  res.setHeader('Content-Type', 'application/sql; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${set.id}-bai-lam.sql"`);
  res.send(lines.join('\n'));
}));

function formatTime(iso) {
  return new Date(iso).toLocaleString('vi-VN', { hour12: false });
}

// ---- Soạn đề ----
app.get('/api/admin/sets/:id', wrap(async (req, res) => {
  res.json(await store.getSet(req.params.id));
}));

app.post('/api/admin/sets', wrap(async (req, res) => {
  const body = req.body || {};
  let id = body.id || store.slugify(body.title);
  if (await store.setExists(id)) id = `${id}-${store.newId()}`.slice(0, 60);
  res.status(201).json(await store.saveSet({ ...body, id }));
}));

app.put('/api/admin/sets/:id', wrap(async (req, res) => {
  await store.getSet(req.params.id);
  res.json(await store.saveSet({ ...req.body, id: req.params.id }));
}));

app.delete('/api/admin/sets/:id', wrap(async (req, res) => {
  await store.deleteSet(req.params.id);
  res.json({ ok: true });
}));

// Kiểm tra đề chưa lưu: chạy script tạo dữ liệu, các bộ test và đáp án.
app.post('/api/admin/check', wrap(async (req, res) => {
  const set = store.normalizeSet({ ...req.body, id: req.body?.id || 'draft' });
  res.json(await judge.checkSet(set));
}));

// ---- Giao diện đã build (npm run build) ----
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
if (fs.existsSync(DIST)) {
  app.use(express.static(DIST));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(DIST, 'index.html')));
}

app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  const dbDown = /ECONNREFUSED|ESOCKET|Failed to connect|ELOGIN/i.test(`${err.code} ${err.message}`);
  res.status(dbDown ? 503 : status).json({
    error: dbDown
      ? 'Không kết nối được SQL Server. Hãy chạy "npm run db:up" và đợi khoảng 20 giây cho SQL Server khởi động.'
      : err.message,
  });
});

const PORT = Number(process.env.PORT || 3001);
app.listen(PORT, '127.0.0.1', () => {
  console.log(`API đang chạy ở http://localhost:${PORT}`);
  initDb()
    .then(() => console.log('Đã kết nối SQL Server.'))
    .catch((err) => console.warn('Chưa kết nối được SQL Server:', err.message, '(sẽ thử lại khi có yêu cầu)'));
});

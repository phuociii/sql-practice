// Lưu đề và bài nộp dưới dạng file JSON trong thư mục data/.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const SETS_DIR = path.join(DATA_DIR, 'sets');
const SUBS_DIR = path.join(DATA_DIR, 'submissions');

const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

export function newId(prefix = '') {
  return prefix + crypto.randomBytes(4).toString('hex');
}

export function slugify(title) {
  const s = String(title || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return s || newId('de-');
}

function setFile(id) {
  if (!ID_RE.test(id)) throw httpError(400, 'Mã đề không hợp lệ.');
  return path.join(SETS_DIR, `${id}.json`);
}

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

export async function listSets() {
  await fs.mkdir(SETS_DIR, { recursive: true });
  const files = (await fs.readdir(SETS_DIR)).filter((f) => f.endsWith('.json'));
  const sets = await Promise.all(files.map((f) => readJson(path.join(SETS_DIR, f))));
  return sets.filter(Boolean).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.title.localeCompare(b.title));
}

export async function getSet(id) {
  const set = await readJson(setFile(id));
  if (!set) throw httpError(404, 'Không tìm thấy đề.');
  return set;
}

export async function saveSet(set) {
  const clean = normalizeSet(set);
  await fs.mkdir(SETS_DIR, { recursive: true });
  await writeJson(setFile(clean.id), clean);
  return clean;
}

export async function deleteSet(id) {
  await fs.rm(setFile(id), { force: true });
  await fs.rm(path.join(SUBS_DIR, `${id}.json`), { force: true });
}

export async function setExists(id) {
  try {
    await fs.access(setFile(id));
    return true;
  } catch {
    return false;
  }
}

const TYPES = ['query', 'schema', 'data'];

export function normalizeSet(s) {
  if (!s || typeof s !== 'object') throw httpError(400, 'Dữ liệu đề không hợp lệ.');
  const id = String(s.id || '');
  if (!ID_RE.test(id)) throw httpError(400, 'Mã đề chỉ gồm chữ thường, số và dấu gạch ngang.');
  if (!String(s.title || '').trim()) throw httpError(400, 'Đề cần có tên.');
  const questions = (Array.isArray(s.questions) ? s.questions : []).map((q, i) => ({
    id: String(q.id || newId('q-')),
    title: String(q.title || `Câu ${i + 1}`).trim(),
    points: Math.max(0, Number(q.points) || 0),
    type: TYPES.includes(q.type) ? q.type : 'query',
    startFrom: q.startFrom === 'empty' ? 'empty' : 'setup',
    orderMatters: !!q.orderMatters,
    content: String(q.content || ''),
    answerSql: String(q.answerSql || ''),
    starterSql: String(q.starterSql || ''),
  }));
  const ids = new Set();
  for (const q of questions) {
    if (ids.has(q.id)) q.id = newId('q-');
    ids.add(q.id);
  }
  return {
    id,
    title: String(s.title).trim(),
    dbName: String(s.dbName || '').trim(),
    order: Number(s.order) || 0,
    description: String(s.description || ''),
    setupSql: String(s.setupSql || ''),
    testcases: (Array.isArray(s.testcases) ? s.testcases : []).map((t, i) => ({
      id: String(t.id || newId('t-')),
      name: String(t.name || `Bộ test ${i + 2}`).trim(),
      sql: String(t.sql || ''),
    })),
    questions,
  };
}

/** Bản đề gửi cho người làm bài: bỏ câu đáp án và dữ liệu các bộ test ẩn. */
export function publicSet(set) {
  return {
    id: set.id,
    title: set.title,
    dbName: set.dbName,
    description: set.description,
    testCount: 1 + set.testcases.length,
    questions: set.questions.map(({ answerSql, ...q }) => q),
  };
}

// ---- Bài nộp ----

function subsFile(setId) {
  setFile(setId); // kiểm tra id
  return path.join(SUBS_DIR, `${setId}.json`);
}

export async function getSubmissions(setId) {
  return (await readJson(subsFile(setId))) || { questions: {}, finishedAt: null };
}

export async function saveSubmission(setId, questionId, entry) {
  const subs = await getSubmissions(setId);
  subs.questions[questionId] = entry;
  await fs.mkdir(SUBS_DIR, { recursive: true });
  await writeJson(subsFile(setId), subs);
  return subs;
}

export async function updateSubmissions(setId, patch) {
  const subs = { ...(await getSubmissions(setId)), ...patch };
  await fs.mkdir(SUBS_DIR, { recursive: true });
  await writeJson(subsFile(setId), subs);
  return subs;
}

async function readJson(file) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

async function writeJson(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2) + '\n');
  await fs.rename(tmp, file);
}

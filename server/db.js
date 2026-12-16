// Kết nối SQL Server, tạo database tạm cho mỗi lần chạy và thực thi script của người dùng.
import sql from 'mssql';
import crypto from 'node:crypto';
import { splitBatches } from './sqlsplit.js';

const HOST = process.env.DB_HOST || 'localhost';
const PORT = Number(process.env.DB_PORT || 1433);
const SA_PASSWORD = process.env.SA_PASSWORD || 'SqlPractice#2026';

// Code của người dùng chạy bằng tài khoản riêng, chỉ có quyền trong database tạm của lần chạy đó.
const RUNNER_LOGIN = 'sqlp_runner';
const RUNNER_PASSWORD = 'Rn#' + crypto.randomBytes(18).toString('base64url');
const TMP_PREFIX = 'sqlp_tmp_';

export const USER_TIMEOUT_MS = Number(process.env.USER_TIMEOUT_MS || 5000);

const baseOptions = {
  server: HOST,
  port: PORT,
  options: { encrypt: false, trustServerCertificate: true, useUTC: true },
  connectionTimeout: 10000,
};

let adminPoolPromise = null;

export function adminPool() {
  if (!adminPoolPromise) {
    adminPoolPromise = new sql.ConnectionPool({
      ...baseOptions,
      user: 'sa',
      password: SA_PASSWORD,
      database: 'master',
      requestTimeout: 60000,
      pool: { max: 10 },
    })
      .connect()
      .catch((err) => {
        adminPoolPromise = null;
        throw err;
      });
  }
  return adminPoolPromise;
}

let initPromise = null;

/** Tạo login cho người chạy code và dọn các database tạm còn sót từ lần trước. */
export function initDb() {
  if (!initPromise) {
    initPromise = (async () => {
      const pool = await adminPool();
      await pool.request().batch(`
        IF EXISTS (SELECT 1 FROM sys.server_principals WHERE name = '${RUNNER_LOGIN}')
          ALTER LOGIN [${RUNNER_LOGIN}] WITH PASSWORD = '${RUNNER_PASSWORD}', CHECK_POLICY = OFF;
        ELSE
          CREATE LOGIN [${RUNNER_LOGIN}] WITH PASSWORD = '${RUNNER_PASSWORD}', CHECK_POLICY = OFF, DEFAULT_DATABASE = [tempdb];
        DENY VIEW ANY DATABASE TO [${RUNNER_LOGIN}];
      `);
      const old = await pool
        .request()
        .query(`SELECT name FROM sys.databases WHERE name LIKE '${TMP_PREFIX}%'`);
      for (const { name } of old.recordset) await dropDatabase(name).catch(() => {});
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

async function dropDatabase(name) {
  const pool = await adminPool();
  await pool.request().batch(`
    IF DB_ID('${name}') IS NOT NULL
    BEGIN
      ALTER DATABASE [${name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
      DROP DATABASE [${name}];
    END`);
}

/**
 * Tạo một database tạm, gọi fn(ctx) rồi xóa database.
 * ctx.runner: pool đăng nhập bằng tài khoản ít quyền (db_owner trong database tạm).
 * ctx.admin: pool sa trỏ vào database tạm, dùng để đọc lược đồ và dữ liệu.
 */
export async function withTempDb(fn) {
  await initDb();
  const name = TMP_PREFIX + crypto.randomBytes(6).toString('hex');
  const pool = await adminPool();
  await pool.request().batch(`CREATE DATABASE [${name}]`);
  let runner, admin;
  try {
    await pool.request().batch(`
      USE [${name}];
      ALTER DATABASE [${name}] SET RECOVERY SIMPLE;
      CREATE USER [${RUNNER_LOGIN}] FOR LOGIN [${RUNNER_LOGIN}];
      ALTER ROLE db_owner ADD MEMBER [${RUNNER_LOGIN}];
      USE master;`);
    runner = await new sql.ConnectionPool({
      ...baseOptions,
      user: RUNNER_LOGIN,
      password: RUNNER_PASSWORD,
      database: name,
      requestTimeout: USER_TIMEOUT_MS,
      pool: { max: 1, min: 0 },
    }).connect();
    admin = await new sql.ConnectionPool({
      ...baseOptions,
      user: 'sa',
      password: SA_PASSWORD,
      database: name,
      requestTimeout: 30000,
      pool: { max: 1, min: 0 },
    }).connect();
    return await fn({ runner, admin, name, kill: () => killRunnerSessions(name) });
  } finally {
    await runner?.close().catch(() => {});
    await admin?.close().catch(() => {});
    await dropDatabase(name).catch((err) => console.error('Không xóa được database tạm', name, err.message));
  }
}

// Vòng lặp vô hạn (WHILE 1=1 ...) có thể không dừng khi hết thời gian chờ, nên cần KILL phiên của người chạy.
async function killRunnerSessions(dbName) {
  const pool = await adminPool();
  const r = await pool.request().query(
    `SELECT session_id FROM sys.dm_exec_sessions WHERE login_name = '${RUNNER_LOGIN}' AND database_id = DB_ID('${dbName}')`,
  );
  for (const { session_id } of r.recordset) await pool.request().batch(`KILL ${Number(session_id)}`).catch(() => {});
}

/** Đổi giá trị trả về từ SQL Server sang dạng dễ hiển thị và dễ so sánh. */
export function normalizeValue(v) {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return String(v);
    const iso = v.toISOString(); // useUTC: true nên giờ UTC chính là giờ lưu trong database
    const [d, t] = iso.split('T');
    const time = t.replace('Z', '').replace(/\.000$/, '');
    return time === '00:00:00' ? d : `${d} ${time}`;
  }
  if (Buffer.isBuffer(v)) return '0x' + v.toString('hex').toUpperCase();
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number') return Number.isInteger(v) ? v : Number(v.toPrecision(15));
  return v;
}

const MAX_KEEP_ROWS = 20000; // tránh hết bộ nhớ khi câu lệnh trả về quá nhiều dòng

/** Chạy một batch ở chế độ stream để lấy được cả tên cột của từng bảng kết quả. */
function execBatch(pool, text, out, kill) {
  return new Promise((resolve, reject) => {
    let killed = false;
    const watchdog = kill
      ? setTimeout(() => {
          killed = true;
          kill().catch(() => {});
        }, USER_TIMEOUT_MS + 1500)
      : null;
    const req = pool.request();
    req.stream = true;
    req.arrayRowMode = true;
    let current = null;
    let error = null;
    req.on('recordset', (cols) => {
      current = { columns: cols.map((c) => c.name), rows: [] };
      out.resultSets.push(current);
    });
    req.on('row', (row) => {
      if (!current) return;
      if (current.rows.length < MAX_KEEP_ROWS) current.rows.push(row.map(normalizeValue));
      else current.truncated = (current.truncated || MAX_KEEP_ROWS) + 1;
    });
    req.on('rowsaffected', (n) => (out.rowsAffected += n));
    req.on('info', (info) => out.messages.push(info.message));
    req.on('error', (err) => (error ??= err));
    req.on('done', () => {
      clearTimeout(watchdog);
      if (killed) reject(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' }));
      else if (error) reject(error);
      else resolve();
    });
    req.batch(text);
  });
}

/**
 * Chạy một script (có thể có nhiều batch tách bằng GO) trên pool.
 * kill: hàm dừng hẳn phiên đang chạy nếu quá thời gian mà câu lệnh vẫn chưa dừng.
 * lineOffset: số dòng phía trên đoạn code (khi chạy đoạn được chọn) để báo đúng số dòng lỗi.
 * Trả về { ok, resultSets, rowsAffected, messages, error }.
 */
export async function runScript(pool, text, { lineOffset = 0, kill = null } = {}) {
  const out = { ok: true, resultSets: [], rowsAffected: 0, messages: [], error: null };
  for (const batch of splitBatches(text)) {
    try {
      await execBatch(pool, batch.sql, out, kill);
    } catch (err) {
      out.ok = false;
      out.error = describeError(err, batch.startLine + lineOffset);
      break;
    }
  }
  return out;
}

function describeError(err, batchStartLine) {
  if (err.code === 'ETIMEOUT') {
    return { message: `Câu lệnh chạy quá ${USER_TIMEOUT_MS / 1000} giây nên đã bị dừng (Execution Timeout).`, line: null };
  }
  const original = err.originalError?.info || err.originalError || err;
  const number = original.number ?? err.number;
  const lineNumber = original.lineNumber ?? err.lineNumber;
  return {
    message: (original.message || err.message || String(err)).trim(),
    number: number ?? null,
    line: lineNumber ? lineNumber + batchStartLine - 1 : null,
  };
}

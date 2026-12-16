#!/usr/bin/env node
// Cài Luyện SQL thành dịch vụ chạy ngầm trên macOS (launchd): tự bật khi đăng nhập, tự chạy lại nếu lỗi.
//   npm run service:install     build giao diện, cài và bật dịch vụ (chạy lại lệnh này sau mỗi lần cập nhật code)
//   npm run service:uninstall   tắt và gỡ dịch vụ
//   npm run service:stop        tạm dừng (đến khi chạy service:start hoặc đăng nhập lại máy)
//   npm run service:start       bật lại sau khi tạm dừng
//   npm run service:status      xem dịch vụ có đang chạy không
//   npm run service:logs        xem log
// Thêm --dry-run để chỉ in ra file cấu hình, không cài.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LABEL = 'com.sqlpractice.server';
const HOME = os.homedir();
const PLIST = path.join(HOME, 'Library', 'LaunchAgents', `${LABEL}.plist`);
const LOG = path.join(HOME, 'Library', 'Logs', 'sql-practice.log');

try {
  process.loadEnvFile(path.join(ROOT, '.env'));
} catch {
  /* không có .env */
}
const PORT = Number(process.env.PORT || 3001);
const URL = `http://localhost:${PORT}`;

const [cmd = 'status', ...flags] = process.argv.slice(2);
const dryRun = flags.includes('--dry-run');
const uid = typeof process.getuid === 'function' ? process.getuid() : 0;
const domain = `gui/${uid}`;

if (process.platform !== 'darwin' && !dryRun) {
  console.error('Lệnh này chỉ dùng trên macOS. Trên máy khác hãy chạy "npm run build" rồi "npm start".');
  process.exit(1);
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function plist() {
  const env = {
    PATH: `${path.dirname(process.execPath)}:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin`,
    PORT: String(PORT),
  };
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${esc(process.execPath)}</string>
    <string>${esc(path.join(ROOT, 'server', 'index.js'))}</string>
  </array>
  <key>WorkingDirectory</key>
  <string>${esc(ROOT)}</string>
  <key>EnvironmentVariables</key>
  <dict>
${Object.entries(env)
  .map(([k, v]) => `    <key>${k}</key>\n    <string>${esc(v)}</string>`)
  .join('\n')}
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ThrottleInterval</key>
  <integer>10</integer>
  <key>StandardOutPath</key>
  <string>${esc(LOG)}</string>
  <key>StandardErrorPath</key>
  <string>${esc(LOG)}</string>
</dict>
</plist>
`;
}

function launchctl(...args) {
  return execFileSync('launchctl', args, { stdio: 'pipe' }).toString();
}

function stopService() {
  try {
    launchctl('bootout', `${domain}/${LABEL}`);
  } catch {
    /* chưa chạy */
  }
}

async function health() {
  try {
    const res = await fetch(`${URL}/api/health`, { signal: AbortSignal.timeout(3000) });
    return await res.json();
  } catch {
    return null;
  }
}

async function waitHealthy(ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const h = await health();
    if (h) return h;
    await new Promise((r) => setTimeout(r, 500));
  }
  return null;
}

if (cmd === 'install') {
  if (dryRun) {
    console.log(`# ${PLIST}\n${plist()}`);
    process.exit(0);
  }
  const protectedDirs = ['Downloads', 'Desktop', 'Documents'].map((d) => path.join(HOME, d) + path.sep);
  const inProtected = protectedDirs.find((d) => (ROOT + path.sep).startsWith(d));
  if (inProtected) {
    console.error(
      `Thư mục dự án đang nằm trong ${inProtected.replace(HOME, '~')}. macOS không cho chương trình chạy ngầm đọc thư mục này.\n` +
        `Hãy chuyển dự án ra thư mục nhà rồi chạy lại, ví dụ:\n\n` +
        `  mv "${ROOT}" ~/sql-practice\n  cd ~/sql-practice\n  npm run service:install\n`,
    );
    process.exit(1);
  }

  console.log('1/3 Build giao diện…');
  execSync('npm run build', { cwd: ROOT, stdio: 'inherit' });

  console.log('2/3 Cài dịch vụ…');
  fs.mkdirSync(path.dirname(PLIST), { recursive: true });
  fs.mkdirSync(path.dirname(LOG), { recursive: true });
  stopService();
  fs.writeFileSync(PLIST, plist());
  launchctl('bootstrap', domain, PLIST);

  console.log('3/3 Đợi server khởi động…');
  const h = await waitHealthy();
  if (!h) {
    console.error(`Server chưa trả lời. Xem log: npm run service:logs (file ${LOG})`);
    process.exit(1);
  }
  console.log(`\nXong! Luyện SQL đang chạy ngầm ở ${URL}`);
  console.log('Từ giờ dịch vụ tự bật mỗi khi bạn đăng nhập máy, không cần mở Terminal.');
  if (!h.db) console.log('Lưu ý: chưa kết nối được SQL Server. Mở OrbStack/Docker Desktop (và chạy "npm run db:up" nếu chưa từng chạy).');
  try {
    execFileSync('open', [URL]);
  } catch {
    /* không mở được trình duyệt */
  }
} else if (cmd === 'uninstall') {
  stopService();
  fs.rmSync(PLIST, { force: true });
  console.log('Đã tắt và gỡ dịch vụ Luyện SQL. Bài làm và đề vẫn còn nguyên trong thư mục data/.');
} else if (cmd === 'stop') {
  if (!fs.existsSync(PLIST)) {
    console.error('Dịch vụ chưa được cài.');
    process.exit(1);
  }
  stopService();
  console.log('Đã tạm dừng web. Bật lại: npm run service:start (lần đăng nhập máy sau cũng tự bật lại).');
  console.log('Muốn dừng cả SQL Server: docker stop sql-practice-db (hoặc thoát hẳn OrbStack/Docker Desktop).');
} else if (cmd === 'start') {
  if (!fs.existsSync(PLIST)) {
    console.error('Dịch vụ chưa được cài. Chạy: npm run service:install');
    process.exit(1);
  }
  stopService();
  launchctl('bootstrap', domain, PLIST);
  const h = await waitHealthy();
  console.log(h ? `Đã bật web ở ${URL}` : 'Đã bật nhưng server chưa trả lời. Xem: npm run service:logs');
  if (h && !h.db) console.log('SQL Server chưa chạy: mở OrbStack/Docker Desktop rồi chạy npm run db:up.');
} else if (cmd === 'restart') {
  try {
    launchctl('kickstart', '-k', `${domain}/${LABEL}`);
    console.log((await waitHealthy()) ? `Đã khởi động lại. Mở ${URL}` : 'Đã khởi động lại nhưng server chưa trả lời. Xem: npm run service:logs');
  } catch {
    console.error('Dịch vụ chưa được cài. Chạy: npm run service:install');
    process.exit(1);
  }
} else if (cmd === 'logs') {
  if (!fs.existsSync(LOG)) console.log('Chưa có log.');
  else console.log(fs.readFileSync(LOG, 'utf8').split('\n').slice(-40).join('\n'));
} else {
  const installed = fs.existsSync(PLIST);
  const h = await health();
  console.log(`Dịch vụ: ${installed ? 'đã cài' : 'chưa cài (chạy: npm run service:install)'}`);
  console.log(`Server: ${h ? `đang chạy ở ${URL}` : 'không trả lời'}`);
  if (h) console.log(`SQL Server: ${h.db ? `đã kết nối (${h.latencyMs} ms)` : 'chưa kết nối, hãy mở OrbStack/Docker Desktop'}`);
}

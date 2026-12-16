// Tách script thành các batch theo dòng "GO", giống SSMS/sqlcmd.
// Bỏ qua "GO" nằm trong chuỗi '...' hoặc trong chú thích /* ... */.

/** @returns {{ sql: string, startLine: number }[]} startLine tính từ 1 */
export function splitBatches(text) {
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  const batches = [];
  let current = [];
  let startLine = 1;
  let inString = false;
  let inBlockComment = false;

  lines.forEach((line, idx) => {
    const isGo = !inString && !inBlockComment && /^\s*GO\s*(--.*)?$/i.test(line);
    if (isGo) {
      push();
      startLine = idx + 2;
      return;
    }
    current.push(line);
    ({ inString, inBlockComment } = scanState(line, inString, inBlockComment));
  });
  push();
  return batches;

  function push() {
    const sql = current.join('\n');
    if (sql.trim()) batches.push({ sql, startLine });
    current = [];
  }
}

function scanState(line, inString, inBlockComment) {
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    const n = line[i + 1];
    if (inBlockComment) {
      if (c === '*' && n === '/') {
        inBlockComment = false;
        i++;
      }
    } else if (inString) {
      if (c === "'") {
        if (n === "'") i++;
        else inString = false;
      }
    } else if (c === '-' && n === '-') {
      break;
    } else if (c === '/' && n === '*') {
      inBlockComment = true;
      i++;
    } else if (c === "'") {
      inString = true;
    }
  }
  return { inString, inBlockComment };
}

// Định dạng đơn giản cho đề bài:
//   **đậm**   __gạch chân__ (khóa chính)   *nghiêng*   `code`
//   Dòng trống tách đoạn; xuống dòng trong đoạn giữ nguyên.
import { Fragment } from 'react';

const TOKEN = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*\s][^*]*\*|`[^`]+`)/g;

function inline(text, keyBase) {
  return text.split(TOKEN).map((part, i) => {
    const k = `${keyBase}-${i}`;
    if (/^\*\*[^*]+\*\*$/.test(part)) return <strong key={k}>{part.slice(2, -2)}</strong>;
    if (/^__[^_]+__$/.test(part)) return <u key={k}>{part.slice(2, -2)}</u>;
    if (/^`[^`]+`$/.test(part)) return <code key={k}>{part.slice(1, -1)}</code>;
    if (/^\*[^*\s][^*]*\*$/.test(part)) return <em key={k}>{part.slice(1, -1)}</em>;
    return <Fragment key={k}>{part}</Fragment>;
  });
}

export default function RichText({ text, className = '' }) {
  const paragraphs = String(text || '').replace(/\r\n?/g, '\n').split(/\n\s*\n/);
  return (
    <div className={`rich ${className}`}>
      {paragraphs.map((p, i) => (
        <p key={i}>
          {p.split('\n').map((line, j) => (
            <Fragment key={j}>
              {j > 0 && <br />}
              {inline(line, `${i}-${j}`)}
            </Fragment>
          ))}
        </p>
      ))}
    </div>
  );
}

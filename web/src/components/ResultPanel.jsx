import { useState } from 'react';
import DataTable from './DataTable.jsx';
import { Clock, X, Sparkles, Frown, CheckCircle, XCircle, Loader, Database } from './Icons.jsx';

// Gợi ý sửa theo mã lỗi của SQL Server.
const HINTS = {
  102: 'Sai cú pháp: kiểm tra dấu phẩy, dấu ngoặc đóng mở và từ khóa (SELECT, FROM, WHERE…) gần vị trí báo lỗi.',
  156: 'Sai cú pháp gần một từ khóa: kiểm tra thứ tự các mệnh đề và dấu phẩy phía trước.',
  208: 'Tên bảng không tồn tại hoặc viết sai. Xem lại tên bảng ở thẻ Lược đồ.',
  207: 'Tên cột không có trong bảng hoặc viết sai. Nếu đặt bí danh cho bảng (ví dụ SANPHAM S), hãy viết S.TENCOT.',
  209: 'Tên cột có ở nhiều bảng trong phép nối. Ghi rõ tên bảng trước tên cột, ví dụ HOADON.MAKH.',
  4104: 'Tên bảng hoặc bí danh đứng trước dấu chấm không đúng, hoặc bảng đó chưa có trong FROM.',
  245: 'Sai kiểu dữ liệu khi so sánh (số với chuỗi…). Ngày tháng nên viết dạng \'YYYY-MM-DD\'.',
  241: 'Chuỗi ngày tháng không đúng định dạng. Nên viết dạng \'YYYY-MM-DD\'.',
  295: 'Chuỗi ngày tháng không đúng định dạng. Nên viết dạng \'YYYY-MM-DD\'.',
  8114: 'Sai kiểu dữ liệu khi chuyển đổi giá trị.',
  512: 'Truy vấn con sau dấu = trả về nhiều dòng. Dùng IN thay cho =, hoặc lọc để truy vấn con chỉ trả 1 dòng.',
  8120: 'Cột trong SELECT phải nằm trong GROUP BY hoặc nằm trong hàm gộp (SUM, COUNT, MAX…).',
  2714: 'Đối tượng (bảng, ràng buộc…) đã tồn tại. Ở câu này CSDL của đề đã có sẵn bảng đó.',
  2627: 'Trùng khóa chính hoặc trùng giá trị UNIQUE.',
  2601: 'Trùng giá trị trong chỉ mục UNIQUE.',
  547: 'Dữ liệu vi phạm ràng buộc khóa ngoại hoặc CHECK.',
  515: 'Không được để NULL ở cột NOT NULL.',
  8152: 'Chuỗi dài hơn độ dài cột cho phép.',
  2628: 'Chuỗi dài hơn độ dài cột cho phép.',
  262: 'Thao tác này cần quyền mà tài khoản làm bài không có.',
  229: 'Thao tác này cần quyền mà tài khoản làm bài không có.',
  916: 'Chỉ được làm việc trên CSDL của bài, không truy cập được CSDL khác.',
};

function hintFor(error) {
  if (!error) return null;
  if (error.number == null && /Timeout/i.test(error.message)) return 'Kiểm tra lại điều kiện nối (JOIN) giữa các bảng, điều kiện WHERE và các vòng lặp WHILE.';
  return HINTS[error.number] || null;
}

const TYPE_LABEL = { query: 'Truy vấn', schema: 'Lược đồ', data: 'Dữ liệu' };

export default function ResultPanel({ state, question, onClose, onShowSchema }) {
  const [showExpected, setShowExpected] = useState(false);
  const [tab, setTab] = useState(null);
  if (!state) {
    return (
      <div className="result-panel">
        <div className="result-empty">
          Nhấn <kbd>Ctrl</kbd> + <kbd>Enter</kbd> hoặc chọn <b>Thực thi</b> để chạy thử. Bôi đen một đoạn để chỉ chạy đoạn đó.
        </div>
      </div>
    );
  }
  const { status, kind, data, selected, error: requestError } = state;

  return (
    <div className="result-panel">
      <div className="result-head">
        <span className="result-meta">
          <Clock size={13} />
          {status === 'running' ? '…' : data?.timeMs != null ? `${data.timeMs}ms` : '—'}
          {selected && <span className="muted">(đoạn mã được chọn)</span>}
          {kind === 'submit' && <span className="tag tag-purple">Nộp bài</span>}
        </span>
        <button className="icon-btn small" onClick={onClose} aria-label="Đóng kết quả">
          <X size={14} />
        </button>
      </div>
      <div className="result-body">
        {status === 'running' && (
          <div className="running">
            <Loader className="spin" /> {kind === 'submit' ? 'Đang chấm trên các bộ test…' : 'Đang thực thi…'}
          </div>
        )}
        {status === 'done' && requestError && (
          <Status tone="red" title="Không chạy được" subtitle={requestError} icon={<Frown size={18} />} />
        )}
        {status === 'done' && data && <ResultBody />}
      </div>
    </div>
  );

  function ResultBody() {
    if (data.setupError) {
      return <Status tone="red" title="Đề bài đang bị lỗi" subtitle={data.error.message} icon={<Frown size={18} />} />;
    }
    const test = data.test;
    const isQuery = question.type === 'query';
    const sets = data.resultSets || [];
    const shownIndex = tab ?? sets.length - 1;
    const shown = sets[shownIndex];

    return (
      <>
        {kind === 'submit' && <SubmitSummary data={data} question={question} />}

        {!data.ok ? (
          <>
            <Status tone="red" title="Thực thi thất bại" subtitle="Đọc thông báo lỗi bên dưới, sửa câu lệnh rồi chạy lại." icon={<Frown size={18} />} />
            <div className="error-box">
              <div className="mono">
                {data.error.number != null && <b>Msg {data.error.number}</b>}
                {data.error.line != null && <b>{data.error.number != null ? ', ' : ''}Dòng {data.error.line}</b>}
                {(data.error.number != null || data.error.line != null) && ': '}
                {data.error.message}
              </div>
              {hintFor(data.error) && <div className="error-hint">💡 {hintFor(data.error)}</div>}
            </div>
          </>
        ) : test?.configError ? (
          <Status tone="red" title="Đáp án của đề đang bị lỗi" subtitle={test.reasons.join(' ')} icon={<Frown size={18} />} />
        ) : test?.noAnswer ? (
          <Status
            tone="green"
            title="Thực thi thành công"
            subtitle="Câu này chưa có đáp án để so, hãy tự đối chiếu kết quả với đề bài."
            icon={<Sparkles size={18} />}
          />
        ) : test?.passed ? (
          <Status
            tone="green"
            title="Test thành công"
            subtitle={isQuery ? 'Kết quả khớp với đáp án mong đợi.' : `${TYPE_LABEL[question.type]} sau khi chạy khớp với đáp án mong đợi.`}
            icon={<Sparkles size={18} />}
          />
        ) : (
          <>
            <Status
              tone="red"
              title="Test thất bại"
              subtitle={isQuery ? 'Kết quả không khớp với đáp án mong đợi.' : `${TYPE_LABEL[question.type]} sau khi chạy khác với đáp án mong đợi.`}
              icon={<Frown size={18} />}
            />
            {test?.reasons?.length > 0 && (
              <ul className="reasons">
                {test.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            )}
          </>
        )}

        {data.messages?.length > 0 && (
          <div className="messages mono">
            {data.messages.map((m, i) => (
              <div key={i}>{m}</div>
            ))}
          </div>
        )}

        {data.ok && !isQuery && (
          <div className="affected">
            ~ {data.rowsAffected} dòng bị ảnh hưởng ~
            {onShowSchema && (
              <button className="link-btn" onClick={onShowSchema}>
                <Database size={13} /> Xem lược đồ của bạn
              </button>
            )}
          </div>
        )}

        {sets.length > 0 && (
          <div className="your-result">
            <div className="your-result-head">
              <span className="label">Kết quả của bạn</span>
              {sets.length > 1 && (
                <div className="mini-tabs">
                  {sets.map((_, i) => (
                    <button key={i} className={i === shownIndex ? 'active' : ''} onClick={() => setTab(i)}>
                      {i + 1}
                    </button>
                  ))}
                </div>
              )}
              {shown && <span className="muted small">{shown.truncated ?? shown.rows.length} dòng</span>}
            </div>
            {shown && shown.columns.length > 0 && shown.rows.length === 0 && (
              <>
                <DataTable columns={shown.columns} rows={[]} showIndex />
                <div className="empty-note">Không có dữ liệu trả về.</div>
              </>
            )}
            {shown && shown.rows.length > 0 && <DataTable columns={shown.columns} rows={shown.rows} showIndex />}
            {shown?.truncated && <div className="muted small">Chỉ hiện {shown.rows.length} dòng đầu.</div>}
            {sets.length > 1 && isQuery && shownIndex !== sets.length - 1 && (
              <div className="muted small">Hệ thống chấm theo bảng kết quả cuối cùng ({sets.length}).</div>
            )}
          </div>
        )}
        {isQuery && data.ok && sets.length === 0 && <div className="empty-note">Câu lệnh không trả về bảng kết quả nào.</div>}

        {test?.expected && (
          <div className="your-result">
            <button className="link-btn" onClick={() => setShowExpected((v) => !v)}>
              {showExpected ? 'Ẩn kết quả mong đợi' : 'Xem kết quả mong đợi'}
            </button>
            {showExpected && <DataTable columns={test.expected.columns} rows={test.expected.rows} showIndex />}
          </div>
        )}
      </>
    );
  }
}

function Status({ tone, title, subtitle, icon }) {
  return (
    <div className={`status status-${tone}`}>
      <div className="status-title">
        {title} {icon}
      </div>
      {subtitle && <div className="status-sub">{subtitle}</div>}
    </div>
  );
}

function SubmitSummary({ data, question }) {
  if (!data.tests) return null;
  const passedCount = data.tests.filter((t) => t.passed).length;
  return (
    <div className={`submit-summary ${data.passed ? 'ok' : 'fail'}`}>
      <div className="submit-summary-title">
        {data.passed ? <CheckCircle size={16} /> : <XCircle size={16} />}
        Đã nộp · Đạt {passedCount}/{data.tests.length} bộ test · {data.score}/{question.points} điểm
      </div>
      <div className="test-chips">
        {data.tests.map((t, i) => (
          <span key={i} className={`chip ${t.passed ? 'chip-ok' : 'chip-fail'}`} title={t.error || ''}>
            {t.passed ? '✓' : '✗'} {t.name}
          </span>
        ))}
      </div>
    </div>
  );
}

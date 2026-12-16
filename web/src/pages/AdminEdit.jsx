import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import { api } from '../api.js';
import { useTheme } from '../theme.jsx';
import TopNav from '../components/TopNav.jsx';
import DataTable from '../components/DataTable.jsx';
import RichText from '../components/RichText.jsx';
import { useToast } from '../components/Toast.jsx';
import * as I from '../components/Icons.jsx';

const rid = (p) => p + Math.random().toString(16).slice(2, 10);

const blankQuestion = () => ({
  id: rid('q-'),
  title: '',
  points: 1,
  type: 'query',
  startFrom: 'setup',
  orderMatters: false,
  content: '',
  starterSql: '',
  answerSql: '',
});

const NEW_SET = () => ({
  id: '',
  title: '',
  dbName: '',
  order: 0,
  description:
    'Cơ sở dữ liệu ... gồm có các quan hệ sau:\n\n**TENBANG** (__KHOACHINH__, COT1, COT2)\n*Tân từ:* Mô tả ý nghĩa của bảng.',
  setupSql: '-- Tạo bảng\nCREATE TABLE TENBANG (\n    KHOACHINH CHAR(4) PRIMARY KEY,\n    COT1 VARCHAR(40),\n    COT2 INT\n);\nGO\n\n-- Thêm dữ liệu\nINSERT INTO TENBANG VALUES (\'A001\', \'Gia tri\', 1);\n',
  testcases: [],
  questions: [blankQuestion()],
});

function SqlField({ value, onChange, height = 180 }) {
  const { theme } = useTheme();
  return (
    <div className="sql-field" style={{ height }}>
      <Editor
        language="sql"
        value={value}
        onChange={(v) => onChange(v ?? '')}
        theme={theme === 'dark' ? 'vs-dark' : 'light'}
        options={{
          fontSize: 13,
          minimap: { enabled: false },
          scrollBeyondLastLine: false,
          automaticLayout: true,
          tabSize: 4,
          lineNumbersMinChars: 3,
        }}
      />
    </div>
  );
}

export default function AdminEdit() {
  const { id } = useParams();
  const isNew = id === 'new';
  const navigate = useNavigate();
  const toast = useToast();
  const [set, setSet] = useState(isNew ? NEW_SET() : null);
  const [error, setError] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState(null);
  const [openQ, setOpenQ] = useState(() => new Set());
  const [previewDesc, setPreviewDesc] = useState(false);

  useEffect(() => {
    if (isNew) {
      setSet(NEW_SET());
      return;
    }
    api.admin
      .get(id)
      .then(setSet)
      .catch((e) => setError(e.message));
  }, [id, isNew]);

  useEffect(() => {
    if (!dirty) return;
    const h = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const patch = (p) => {
    setSet((s) => ({ ...s, ...p }));
    setDirty(true);
  };
  const patchQ = (i, p) => patch({ questions: set.questions.map((q, j) => (j === i ? { ...q, ...p } : q)) });
  const patchT = (i, p) => patch({ testcases: set.testcases.map((t, j) => (j === i ? { ...t, ...p } : t)) });
  const moveQ = (i, d) => {
    const qs = [...set.questions];
    const j = i + d;
    if (j < 0 || j >= qs.length) return;
    [qs[i], qs[j]] = [qs[j], qs[i]];
    patch({ questions: qs });
  };
  const toggleQ = (qid) =>
    setOpenQ((s) => {
      const n = new Set(s);
      n.has(qid) ? n.delete(qid) : n.add(qid);
      return n;
    });

  const save = async () => {
    if (!set.title.trim()) {
      toast('Đề cần có tên.', 'error');
      return;
    }
    setSaving(true);
    try {
      const saved = isNew ? await api.admin.create(set) : await api.admin.save(set);
      setSet(saved);
      setDirty(false);
      toast('Đã lưu đề.');
      if (isNew) navigate(`/admin/${saved.id}`, { replace: true });
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const runCheck = async () => {
    setChecking(true);
    setCheck(null);
    try {
      setCheck(await api.admin.check({ ...set, id: set.id || 'draft' }));
    } catch (e) {
      setCheck({ error: e.message });
    } finally {
      setChecking(false);
    }
  };

  if (error)
    return (
      <div className="page">
        <TopNav />
        <main className="container">
          <div className="alert">{error}</div>
        </main>
      </div>
    );
  if (!set) return <div className="center-page muted">Đang tải…</div>;

  const checkById = Object.fromEntries((check?.questions || []).map((q) => [q.id, q]));

  return (
    <div className="page">
      <TopNav />
      <main className="container narrow">
        <div className="page-head">
          <div>
            <Link to="/admin" className="muted small">
              ← Danh sách đề
            </Link>
            <h1>{isNew ? 'Tạo đề mới' : set.title || 'Sửa đề'}</h1>
          </div>
          {!isNew && (
            <Link to={`/sets/${set.id}`} className="btn">
              <I.Play size={13} /> Mở trang làm bài
            </Link>
          )}
        </div>

        <section className="form-card">
          <h3>Thông tin chung</h3>
          <div className="form-grid">
            <label>
              Tên đề
              <input value={set.title} onChange={(e) => patch({ title: e.target.value })} placeholder="Ví dụ: Quản lý bán hàng" />
            </label>
            <label>
              Tên CSDL (hiển thị)
              <input value={set.dbName} onChange={(e) => patch({ dbName: e.target.value })} placeholder="Ví dụ: QLBH" />
            </label>
            <label>
              Mã đề {isNew && <span className="muted">(để trống sẽ tự tạo từ tên)</span>}
              <input
                value={set.id}
                disabled={!isNew}
                onChange={(e) => patch({ id: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })}
                placeholder="qlbh"
              />
            </label>
            <label>
              Thứ tự hiển thị
              <input type="number" value={set.order} onChange={(e) => patch({ order: Number(e.target.value) })} />
            </label>
          </div>
        </section>

        <section className="form-card">
          <div className="form-card-head">
            <h3>Mô tả cơ sở dữ liệu</h3>
            <button className="text-btn" onClick={() => setPreviewDesc((v) => !v)}>
              {previewDesc ? 'Sửa' : 'Xem trước'}
            </button>
          </div>
          <p className="muted small">
            Định dạng: <code>**đậm**</code>, <code>__gạch chân__</code> (khóa chính), <code>*nghiêng*</code>, <code>`code`</code>. Dòng trống để tách
            đoạn.
          </p>
          {previewDesc ? (
            <div className="card-soft">
              <RichText text={set.description} />
            </div>
          ) : (
            <textarea rows={10} value={set.description} onChange={(e) => patch({ description: e.target.value })} />
          )}
        </section>

        <section className="form-card">
          <h3>Script tạo CSDL và dữ liệu mẫu</h3>
          <p className="muted small">
            Chạy trước code của người làm ở mọi câu (trừ câu “bắt đầu từ CSDL rỗng”). Thẻ Lược đồ hiển thị các bảng và 3 dòng đầu của mỗi bảng tạo
            từ script này. Dùng <code>GO</code> để tách lô lệnh.
          </p>
          <SqlField value={set.setupSql} onChange={(v) => patch({ setupSql: v })} height={340} />
        </section>

        <section className="form-card">
          <div className="form-card-head">
            <h3>Bộ test ẩn</h3>
            <button className="btn" onClick={() => patch({ testcases: [...set.testcases, { id: rid('t-'), name: '', sql: '' }] })}>
              <I.Plus size={14} /> Thêm bộ test
            </button>
          </div>
          <p className="muted small">
            Mỗi bộ là một script chạy <b>sau</b> script tạo dữ liệu (thêm, sửa, xóa dòng) để kiểm tra code có đúng tổng quát không. Chỉ dùng khi{' '}
            <b>Nộp bài</b>, người làm không xem được dữ liệu này. Không áp dụng cho câu loại Lược đồ.
          </p>
          {set.testcases.length === 0 && <div className="empty-note">Chưa có bộ test ẩn. Khi nộp bài chỉ chấm trên dữ liệu mẫu.</div>}
          {set.testcases.map((t, i) => (
            <div key={t.id} className="subcard">
              <div className="subcard-head">
                <input value={t.name} onChange={(e) => patchT(i, { name: e.target.value })} placeholder={`Bộ test ${i + 2}`} />
                <button
                  className="icon-btn danger"
                  onClick={() => patch({ testcases: set.testcases.filter((_, j) => j !== i) })}
                  aria-label="Xóa bộ test"
                >
                  <I.Trash size={15} />
                </button>
              </div>
              <SqlField value={t.sql} onChange={(v) => patchT(i, { sql: v })} height={150} />
            </div>
          ))}
        </section>

        <section className="form-card">
          <div className="form-card-head">
            <h3>Câu hỏi ({set.questions.length})</h3>
            <button
              className="btn"
              onClick={() => {
                const q = blankQuestion();
                patch({ questions: [...set.questions, q] });
                setOpenQ((s) => new Set(s).add(q.id));
              }}
            >
              <I.Plus size={14} /> Thêm câu
            </button>
          </div>
          {set.questions.map((q, i) => {
            const open = openQ.has(q.id) || isNew;
            const c = checkById[q.id];
            return (
              <div key={q.id} className={`subcard ${c ? (c.ok ? 'check-ok' : 'check-fail') : ''}`}>
                <div className="subcard-head">
                  <button className="q-toggle" onClick={() => toggleQ(q.id)}>
                    {open ? <I.ChevronDown size={14} /> : <I.ChevronRight size={14} />}
                    <span className="num-badge">{i + 1}</span>
                    <span>{q.title || <span className="muted">(chưa đặt tên)</span>}</span>
                    <span className="muted small">
                      · {q.points} điểm · {{ query: 'Truy vấn', schema: 'Lược đồ', data: 'Dữ liệu' }[q.type]}
                    </span>
                    {c && (c.ok ? <I.CheckCircle size={15} className="ok-text" /> : <I.XCircle size={15} className="fail-text" />)}
                  </button>
                  <div className="row-actions">
                    <button className="icon-btn" onClick={() => moveQ(i, -1)} disabled={i === 0} aria-label="Lên">
                      <I.ArrowUp size={14} />
                    </button>
                    <button className="icon-btn" onClick={() => moveQ(i, 1)} disabled={i === set.questions.length - 1} aria-label="Xuống">
                      <I.ArrowDown size={14} />
                    </button>
                    <button
                      className="icon-btn danger"
                      onClick={() => patch({ questions: set.questions.filter((_, j) => j !== i) })}
                      aria-label="Xóa câu"
                    >
                      <I.Trash size={15} />
                    </button>
                  </div>
                </div>
                {c && (
                  <div className="check-msgs">
                    {c.messages.map((m, k) => (
                      <div key={k}>{m}</div>
                    ))}
                    {c.preview && <DataTable columns={c.preview.columns} rows={c.preview.rows} compact showIndex maxHeight={180} />}
                  </div>
                )}
                {open && (
                  <div className="q-form">
                    <div className="form-grid">
                      <label>
                        Tên câu
                        <input value={q.title} onChange={(e) => patchQ(i, { title: e.target.value })} placeholder="Ví dụ: Sản phẩm Trung Quốc" />
                      </label>
                      <label>
                        Điểm
                        <input type="number" min={0} step={0.25} value={q.points} onChange={(e) => patchQ(i, { points: Number(e.target.value) })} />
                      </label>
                      <label>
                        Loại câu (cách chấm)
                        <select value={q.type} onChange={(e) => patchQ(i, { type: e.target.value })}>
                          <option value="query">Truy vấn (DQL): so bảng kết quả cuối cùng</option>
                          <option value="schema">Lược đồ (DDL): so bảng, cột, kiểu, khóa</option>
                          <option value="data">Dữ liệu (DML): so dữ liệu các bảng sau khi chạy</option>
                        </select>
                      </label>
                      <label>
                        Bắt đầu từ
                        <select value={q.startFrom} onChange={(e) => patchQ(i, { startFrom: e.target.value })}>
                          <option value="setup">CSDL của đề (đã có bảng và dữ liệu)</option>
                          <option value="empty">CSDL rỗng (ví dụ câu tạo bảng)</option>
                        </select>
                      </label>
                    </div>
                    {q.type === 'query' && (
                      <label className="check">
                        <input type="checkbox" checked={q.orderMatters} onChange={(e) => patchQ(i, { orderMatters: e.target.checked })} />
                        Kết quả phải đúng thứ tự dòng (đề có yêu cầu ORDER BY)
                      </label>
                    )}
                    <label>
                      Nội dung câu hỏi
                      <textarea rows={4} value={q.content} onChange={(e) => patchQ(i, { content: e.target.value })} />
                    </label>
                    <div className="field-label">Câu đáp án (người làm không thấy)</div>
                    <SqlField value={q.answerSql} onChange={(v) => patchQ(i, { answerSql: v })} height={170} />
                    <div className="field-label">
                      Code khởi đầu <span className="muted">(không bắt buộc, hiện sẵn trong trình soạn thảo)</span>
                    </div>
                    <SqlField value={q.starterSql} onChange={(v) => patchQ(i, { starterSql: v })} height={90} />
                  </div>
                )}
              </div>
            );
          })}
        </section>

        {check?.error && <div className="alert">{check.error}</div>}
        {check?.overviewError && <div className="alert">{check.overviewError}</div>}
      </main>

      <div className="savebar">
        <div className="container narrow savebar-inner">
          <span className="muted small">
            {dirty ? 'Có thay đổi chưa lưu.' : 'Đã lưu.'}
            {check && !check.error && (
              <>
                {' '}
                Kiểm tra: {check.tables} bảng, {check.questions.filter((q) => q.ok).length}/{check.questions.length} câu ổn.
              </>
            )}
          </span>
          <div className="actionbar-btns">
            <button className="btn" onClick={runCheck} disabled={checking}>
              {checking ? <I.Loader className="spin" size={14} /> : <I.CheckCircle size={14} />} Kiểm tra đề
            </button>
            <button className="btn btn-primary" onClick={save} disabled={saving}>
              {saving ? <I.Loader className="spin" size={14} /> : <I.Save size={14} />} Lưu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

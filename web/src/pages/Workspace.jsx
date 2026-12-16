import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import { api, drafts } from '../api.js';
import { useTheme } from '../theme.jsx';
import { useToast } from '../components/Toast.jsx';
import Modal from '../components/Modal.jsx';
import RichText from '../components/RichText.jsx';
import ResultPanel from '../components/ResultPanel.jsx';
import { SchemaTree, SampleData } from '../components/SchemaView.jsx';
import * as I from '../components/Icons.jsx';

const TYPE_INFO = {
  query: { label: 'Truy vấn dữ liệu (DQL)', note: 'Hệ thống so bảng kết quả cuối cùng với đáp án: tên cột (phân biệt hoa thường), giá trị và số dòng.' },
  schema: { label: 'Định nghĩa dữ liệu (DDL)', note: 'Hệ thống so lược đồ sau khi chạy với đáp án: bảng, cột, kiểu dữ liệu, khóa chính, khóa ngoại.' },
  data: { label: 'Thao tác dữ liệu (DML)', note: 'Hệ thống so toàn bộ dữ liệu các bảng sau khi chạy với đáp án.' },
};

const FONT_SIZES = [13, 14, 15, 16, 18];

export default function Workspace() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { theme, toggle: toggleTheme } = useTheme();

  const [set, setSet] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [overview, setOverview] = useState(null);
  const [subs, setSubs] = useState({ questions: {}, finishedAt: null });
  const [codes, setCodes] = useState({});
  const [results, setResults] = useState({});
  const [leftTab, setLeftTab] = useState('problem');
  const [modal, setModal] = useState(null); // 'picker' | 'submitted' | 'guide' | 'schema' | 'finish' | 'reset'
  const [busy, setBusy] = useState(false);
  const [leftPct, setLeftPct] = useState(() => Number(localStorage.getItem('sqlp:leftPct')) || 40);
  const [resultH, setResultH] = useState(() => Number(localStorage.getItem('sqlp:resultH')) || 260);
  const [fontSize, setFontSize] = useState(() => Number(localStorage.getItem('sqlp:font')) || 14);
  const [health, setHealth] = useState(null);
  const [savedAt, setSavedAt] = useState(null);

  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const mainRef = useRef(null);
  const rightRef = useRef(null);

  // ---- Tải đề ----
  useEffect(() => {
    let alive = true;
    Promise.all([api.set(id), api.submissions(id)])
      .then(([s, sb]) => {
        if (!alive) return;
        setSet(s);
        setSubs(sb);
        const initial = {};
        for (const q of s.questions) initial[q.id] = drafts.get(id, q.id) ?? q.starterSql ?? '';
        setCodes(initial);
        if (!localStorage.getItem(`sqlp:start:${id}`)) localStorage.setItem(`sqlp:start:${id}`, String(Date.now()));
      })
      .catch((e) => alive && setLoadError(e.message));
    api
      .overview(id)
      .then((o) => alive && setOverview(o))
      .catch((e) => alive && setOverview({ error: e.message }));
    return () => {
      alive = false;
    };
  }, [id]);

  // ---- Kiểm tra kết nối ----
  useEffect(() => {
    let alive = true;
    const ping = () =>
      api
        .health()
        .then((h) => alive && setHealth(h))
        .catch(() => alive && setHealth({ ok: false, db: false }));
    ping();
    const t = setInterval(ping, 20000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const qIndex = useMemo(() => {
    if (!set) return 0;
    const i = set.questions.findIndex((q) => q.id === params.get('q'));
    return i >= 0 ? i : 0;
  }, [set, params]);
  const question = set?.questions[qIndex];
  const submission = question ? subs.questions[question.id] : null;
  const result = question ? results[question.id] : null;

  const goTo = (i) => {
    if (!set || i < 0 || i >= set.questions.length) return;
    setParams({ q: set.questions[i].id }, { replace: true });
    setModal(null);
  };

  // ---- Chạy và nộp ----
  const clearMarkers = () => {
    const model = editorRef.current?.getModel();
    if (model && monacoRef.current) monacoRef.current.editor.setModelMarkers(model, 'sqlp', []);
  };

  const execute = useCallback(
    async (kind) => {
      const ed = editorRef.current;
      if (!ed || !question || busy) return;
      const model = ed.getModel();
      let sql = model.getValue();
      let lineOffset = 0;
      let selected = false;
      if (kind === 'run') {
        const sel = ed.getSelection();
        if (sel && !sel.isEmpty()) {
          sql = model.getValueInRange(sel);
          lineOffset = sel.startLineNumber - 1;
          selected = true;
        }
      }
      if (!sql.trim()) {
        toast('Chưa có câu lệnh SQL nào để chạy.', 'error');
        return;
      }
      drafts.set(id, question.id, model.getValue());
      clearMarkers();
      const qid = question.id;
      const runId = Date.now();
      setBusy(true);
      setResults((r) => ({ ...r, [qid]: { id: runId, status: 'running', kind, selected } }));
      try {
        const data = kind === 'run' ? await api.run(id, qid, sql, lineOffset) : await api.submit(id, qid, sql);
        setResults((r) => ({ ...r, [qid]: { id: runId, status: 'done', kind, selected, data } }));
        if (data.error?.line && monacoRef.current && editorRef.current?.getModel() === model) {
          const line = Math.min(data.error.line, model.getLineCount());
          monacoRef.current.editor.setModelMarkers(model, 'sqlp', [
            {
              startLineNumber: line,
              endLineNumber: line,
              startColumn: 1,
              endColumn: model.getLineMaxColumn(line),
              message: data.error.message,
              severity: monacoRef.current.MarkerSeverity.Error,
            },
          ]);
        }
        if (kind === 'submit' && !data.setupError) {
          setSubs(await api.submissions(id));
          toast(data.passed ? `Nộp bài thành công: đạt ${data.score} điểm.` : 'Đã nộp bài, nhưng chưa đạt hết các bộ test.', data.passed ? 'success' : 'error');
        }
      } catch (e) {
        setResults((r) => ({ ...r, [qid]: { id: runId, status: 'done', kind, selected, error: e.message } }));
      } finally {
        setBusy(false);
      }
    },
    [id, question, busy, toast],
  );

  const saveDraft = useCallback(() => {
    const ed = editorRef.current;
    if (!ed || !question) return;
    drafts.set(id, question.id, ed.getValue());
    setSavedAt(new Date());
    toast('Đã lưu bản nháp vào trình duyệt.');
  }, [id, question, toast]);

  // Phím tắt của Monaco luôn gọi bản mới nhất của các hàm.
  const actions = useRef({});
  actions.current = { execute, saveDraft };

  const onMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => actions.current.execute('run'));
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => actions.current.saveDraft());
    editor.focus();
  };

  const onChange = (value) => {
    if (!question) return;
    setCodes((c) => ({ ...c, [question.id]: value }));
    drafts.set(id, question.id, value ?? '');
  };

  // Ctrl+S ngoài trình soạn thảo cũng không mở hộp lưu trang của trình duyệt.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        actions.current.saveDraft();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const resetCode = () => {
    const ed = editorRef.current;
    if (ed && question) {
      ed.getModel().setValue(question.starterSql || '');
      clearMarkers();
    }
    setModal(null);
  };

  // ---- Kéo thả chia khung ----
  const dragLeft = (e) => {
    e.preventDefault();
    const rect = mainRef.current.getBoundingClientRect();
    const move = (ev) => {
      const pct = Math.min(65, Math.max(22, ((ev.clientX - rect.left) / rect.width) * 100));
      setLeftPct(pct);
      localStorage.setItem('sqlp:leftPct', String(Math.round(pct)));
    };
    drag(move, 'col-resize');
  };
  const dragResult = (e) => {
    e.preventDefault();
    const rect = rightRef.current.getBoundingClientRect();
    const move = (ev) => {
      const h = Math.min(rect.height - 160, Math.max(90, rect.bottom - 52 - ev.clientY));
      setResultH(h);
      localStorage.setItem('sqlp:resultH', String(Math.round(h)));
    };
    drag(move, 'row-resize');
  };

  const cycleFont = () => {
    const next = FONT_SIZES[(FONT_SIZES.indexOf(fontSize) + 1) % FONT_SIZES.length];
    setFontSize(next);
    localStorage.setItem('sqlp:font', String(next));
  };

  // ---- Nộp bài thi ----
  const finish = async () => {
    setBusy(true);
    try {
      const pending = {};
      for (const q of set.questions) if (!subs.questions[q.id] && codes[q.id]?.trim()) pending[q.id] = codes[q.id];
      await api.finish(id, pending);
      toast('Đã nộp bài thi.');
      navigate('/');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (loadError) {
    return (
      <div className="center-page">
        <p>{loadError}</p>
        <button className="btn" onClick={() => navigate('/')}>
          Về trang chủ
        </button>
      </div>
    );
  }
  if (!set || !question) return <div className="center-page muted">Đang tải đề…</div>;

  const info = TYPE_INFO[question.type];
  const editedAfterSubmit = submission && (codes[question.id] ?? '').trim() && codes[question.id] !== submission.sql;

  return (
    <div className="ws">
      <header className="ws-top">
        <div className="ws-top-left">
          <button className="icon-btn" onClick={() => goTo(qIndex - 1)} disabled={qIndex === 0} aria-label="Câu trước">
            <I.ChevronLeft />
          </button>
          <button className="icon-btn" onClick={() => goTo(qIndex + 1)} disabled={qIndex === set.questions.length - 1} aria-label="Câu sau">
            <I.ChevronRight />
          </button>
          <div className="picker-wrap">
            <button className="picker-btn" onClick={() => setModal(modal === 'picker' ? null : 'picker')}>
              <span className="num-badge">{qIndex + 1}</span>
              <span className="picker-title">
                {qIndex + 1}. {question.title}
              </span>
              <I.ChevronDown size={14} />
            </button>
            {modal === 'picker' && (
              <>
                <div className="popover-backdrop" onClick={() => setModal(null)} />
                <div className="popover picker-list">
                  {set.questions.map((q, i) => {
                    const s = subs.questions[q.id];
                    return (
                      <button key={q.id} className={`picker-item ${i === qIndex ? 'active' : ''}`} onClick={() => goTo(i)}>
                        <span className={`num-badge ${s ? (s.passed ? 'ok' : 'fail') : ''}`}>{i + 1}</span>
                        <span className="picker-item-text">
                          <span className="picker-item-title">
                            {i + 1}. {q.title}
                          </span>
                          <span className="muted small">
                            {q.points} điểm
                            {s ? (s.passed ? ' · Đã nộp, đạt' : ' · Đã nộp, chưa đạt') : codes[q.id]?.trim() ? ' · Có bản nháp' : ''}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
          <span className="pill pill-purple">{question.points} điểm</span>
        </div>
        <div className="ws-top-right">
          <Elapsed setId={id} finishedAt={subs.finishedAt} />
          <button className="btn btn-primary" onClick={() => setModal('finish')}>
            <I.Send size={15} /> Nộp bài thi
          </button>
          <button className="btn btn-ghost-red" onClick={() => navigate('/')}>
            <I.LogOut size={15} /> Thoát
          </button>
          <button className="icon-btn" onClick={toggleTheme} aria-label="Đổi giao diện sáng/tối" title="Đổi giao diện sáng/tối">
            {theme === 'light' ? <I.Sun /> : <I.Moon />}
          </button>
        </div>
      </header>

      {subs.finishedAt && (
        <div className="banner">
          Bạn đã nộp bài thi lúc {new Date(subs.finishedAt).toLocaleString('vi-VN')}. Vẫn có thể luyện tiếp; để làm lại từ đầu, chọn
          <b> Làm lại</b> ở trang chủ.
        </div>
      )}

      <div className="ws-main" ref={mainRef}>
        <section className="ws-left" style={{ width: `${leftPct}%` }}>
          <div className="seg">
            <button className={leftTab === 'problem' ? 'active' : ''} onClick={() => setLeftTab('problem')}>
              Đề bài
            </button>
            <button className={leftTab === 'schema' ? 'active' : ''} onClick={() => setLeftTab('schema')}>
              Lược đồ
            </button>
          </div>
          <div className="ws-left-scroll">
            {leftTab === 'problem' ? (
              <>
                <div className="section-label">Nội dung câu hỏi</div>
                <div className="card-soft">
                  <RichText text={question.content} />
                  <div className="q-meta">
                    <span className="tag">{info.label}</span>
                    {question.type === 'query' && question.orderMatters && <span className="tag tag-amber">Kết quả cần đúng thứ tự</span>}
                    {question.startFrom === 'empty' && <span className="tag tag-blue">Bắt đầu từ CSDL rỗng</span>}
                  </div>
                </div>
                <div className="section-label">Mô tả cơ sở dữ liệu</div>
                <div className="card-soft">
                  <RichText text={set.description || '*Chưa có mô tả.*'} />
                </div>
              </>
            ) : (
              <>
                <div className="section-label">
                  Lược đồ cơ sở dữ liệu {set.dbName && <span className="accent">· {set.dbName}</span>}
                </div>
                {!overview && <div className="muted small">Đang tải lược đồ…</div>}
                {overview?.error && <div className="error-box">{overview.error}</div>}
                {overview?.schema && <SchemaTree schema={overview.schema} defaultOpen={1} />}
                {overview?.schema && (
                  <>
                    <div className="section-label">Dữ liệu mẫu</div>
                    <SampleData schema={overview.schema} sample={overview.sample} />
                  </>
                )}
              </>
            )}
          </div>
        </section>

        <div className="splitter-v" onPointerDown={dragLeft} role="separator" aria-orientation="vertical">
          <span />
        </div>

        <section className="ws-right" ref={rightRef}>
          <div className="toolbar">
            <div className="toolbar-left">
              <span
                className={`conn ${health == null ? '' : health.db ? 'ok' : 'bad'}`}
                title={
                  health == null
                    ? 'Đang kiểm tra kết nối'
                    : health.db
                      ? `Đã kết nối SQL Server (${health.latencyMs} ms)`
                      : 'Không kết nối được SQL Server. Chạy "npm run db:up" rồi đợi khoảng 20 giây.'
                }
              >
                <I.Wifi size={14} />
              </span>
              <button
                className="icon-btn"
                onClick={saveDraft}
                title={savedAt ? `Đã lưu vào trình duyệt lúc ${savedAt.toLocaleTimeString('vi-VN')} (Ctrl + S)` : 'Bản nháp được tự lưu vào trình duyệt (Ctrl + S)'}
                aria-label="Lưu bản nháp"
              >
                <I.Save size={15} />
              </button>
              <button className="icon-btn" onClick={() => setModal('submitted')} title="Code đã nộp" aria-label="Code đã nộp">
                <I.FileCheck size={15} />
              </button>
              <span className="divider" />
              <button className="link-btn" onClick={() => setModal('schema')}>
                <I.Database size={14} /> Xem lược đồ của bạn
              </button>
            </div>
            <div className="toolbar-right">
              <button className="text-btn" onClick={() => setModal('guide')}>
                <I.Help size={14} /> Hướng dẫn
              </button>
              <button className="text-btn" onClick={() => setModal('reset')}>
                <I.Reset size={14} /> Đặt lại
              </button>
              <button className="icon-btn" onClick={cycleFont} title={`Cỡ chữ: ${fontSize}px (bấm để đổi)`} aria-label="Đổi cỡ chữ">
                <I.Sliders size={15} />
              </button>
            </div>
          </div>

          <div className="editor-area">
            <Editor
              path={`${id}/${question.id}.sql`}
              defaultLanguage="sql"
              defaultValue={codes[question.id] ?? ''}
              theme={theme === 'dark' ? 'vs-dark' : 'light'}
              onMount={onMount}
              onChange={onChange}
              options={{
                fontSize,
                fontFamily: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
                minimap: { enabled: false },
                scrollBeyondLastLine: false,
                automaticLayout: true,
                tabSize: 4,
                renderLineHighlight: 'line',
                padding: { top: 12 },
                wordWrap: 'on',
              }}
            />
          </div>

          <div className="splitter-h" onPointerDown={dragResult} role="separator" aria-orientation="horizontal">
            <span />
          </div>

          <div className="result-area" style={{ height: resultH }}>
            <ResultPanel
              key={result?.id || 'none'}
              state={result}
              question={question}
              onClose={() => setResults((r) => ({ ...r, [question.id]: null }))}
              onShowSchema={() => setModal('schema')}
            />
          </div>

          <div className="actionbar">
            <span className="muted small">
              <kbd>Ctrl</kbd> + <kbd>Enter</kbd> để thực thi
              {editedAfterSubmit && <span className="warn"> · Code đã sửa sau lần nộp gần nhất</span>}
            </span>
            <div className="actionbar-btns">
              <button className="btn" onClick={() => execute('run')} disabled={busy}>
                {busy && result?.status === 'running' && result.kind === 'run' ? <I.Loader className="spin" size={14} /> : <I.Play size={13} />} Thực thi
              </button>
              <button className="btn btn-primary" onClick={() => execute('submit')} disabled={busy}>
                {busy && result?.status === 'running' && result.kind === 'submit' ? <I.Loader className="spin" size={14} /> : <I.Send size={14} />}
                {submission ? ' Nộp lại' : ' Nộp bài'}
              </button>
            </div>
          </div>
        </section>
      </div>

      {modal === 'submitted' && (
        <Modal title={`Code đã nộp · Câu ${qIndex + 1}`} onClose={() => setModal(null)} width={640}>
          {submission ? (
            <>
              <p className="muted small">
                Nộp lúc {new Date(submission.submittedAt).toLocaleString('vi-VN')} · {submission.passed ? 'Đạt' : 'Chưa đạt'} · {submission.score}/
                {question.points} điểm
              </p>
              <pre className="code-view">{submission.sql}</pre>
            </>
          ) : (
            <p>Câu này chưa được nộp.</p>
          )}
        </Modal>
      )}

      {modal === 'schema' && (
        <Modal title="Lược đồ của bạn" onClose={() => setModal(null)} width={560}>
          {result?.data?.userSchema ? (
            <>
              <p className="muted small">
                Lược đồ sau lần thực thi gần nhất của câu này
                {question.startFrom === 'empty' ? ' (bắt đầu từ CSDL rỗng).' : ' (bắt đầu từ CSDL của đề).'}
              </p>
              <SchemaTree schema={result.data.userSchema} defaultOpen={99} />
            </>
          ) : (
            <p>Hãy chọn Thực thi trước để xem lược đồ do code của bạn tạo ra.</p>
          )}
        </Modal>
      )}

      {modal === 'guide' && (
        <Modal title="Hướng dẫn" onClose={() => setModal(null)} width={600}>
          <div className="guide">
            <h4>Phím tắt</h4>
            <table className="kv">
              <tbody>
                <tr>
                  <td>
                    <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Enter</kbd>
                  </td>
                  <td>Thực thi (bôi đen để chỉ chạy đoạn được chọn)</td>
                </tr>
                <tr>
                  <td>
                    <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>S</kbd>
                  </td>
                  <td>Lưu bản nháp vào trình duyệt</td>
                </tr>
                <tr>
                  <td>
                    <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>/</kbd>
                  </td>
                  <td>Bật/tắt chú thích dòng</td>
                </tr>
                <tr>
                  <td>
                    <kbd>F1</kbd>
                  </td>
                  <td>Mở bảng lệnh của trình soạn thảo</td>
                </tr>
              </tbody>
            </table>
            <h4>Cách chấm</h4>
            <ul>
              <li>Mỗi lần chạy, code của bạn được chạy trên một bản CSDL mới của đề (hoặc CSDL rỗng nếu đề ghi vậy), nên không cần xóa bảng cũ.</li>
              <li>Dùng dòng <code>GO</code> để tách các lô lệnh, như trong SQL Server Management Studio.</li>
              <li>{TYPE_INFO.query.note}</li>
              <li>{TYPE_INFO.schema.note}</li>
              <li>{TYPE_INFO.data.note}</li>
              <li>
                <b>Thực thi</b> chỉ chạy trên dữ liệu mẫu của đề. <b>Nộp bài</b> chạy thêm trên các bộ test ẩn có dữ liệu khác, nên code phải đúng
                tổng quát chứ không chỉ khớp dữ liệu mẫu.
              </li>
              <li>
                <b>Nộp bài thi</b> tự nộp các câu có code nhưng chưa từng nộp. Câu đã nộp rồi sửa thì phải tự bấm <b>Nộp lại</b>.
              </li>
            </ul>
          </div>
        </Modal>
      )}

      {modal === 'reset' && (
        <Modal
          title="Đặt lại code?"
          onClose={() => setModal(null)}
          width={420}
          footer={
            <>
              <button className="btn" onClick={() => setModal(null)}>
                Hủy
              </button>
              <button className="btn btn-danger" onClick={resetCode}>
                Đặt lại
              </button>
            </>
          }
        >
          <p>Xóa nội dung đang soạn của câu {qIndex + 1}. Bản đã nộp (nếu có) không bị ảnh hưởng.</p>
        </Modal>
      )}

      {modal === 'finish' && (
        <Modal
          title="Nộp bài thi"
          onClose={() => !busy && setModal(null)}
          width={600}
          footer={
            <>
              <button className="btn" onClick={() => setModal(null)} disabled={busy}>
                Làm tiếp
              </button>
              <button className="btn btn-primary" onClick={finish} disabled={busy}>
                {busy ? <I.Loader className="spin" size={14} /> : <I.Send size={14} />} Nộp bài
              </button>
            </>
          }
        >
          <FinishSummary set={set} subs={subs} codes={codes} />
        </Modal>
      )}
    </div>
  );
}

function FinishSummary({ set, subs, codes }) {
  const total = set.questions.reduce((a, q) => a + q.points, 0);
  const score = set.questions.reduce((a, q) => a + (subs.questions[q.id]?.score || 0), 0);
  return (
    <>
      <table className="finish-table">
        <thead>
          <tr>
            <th>Câu</th>
            <th>Trạng thái</th>
            <th className="num">Điểm</th>
          </tr>
        </thead>
        <tbody>
          {set.questions.map((q, i) => {
            const s = subs.questions[q.id];
            const code = codes[q.id] ?? '';
            let status;
            if (s) {
              status = s.passed ? <span className="ok-text">Đã nộp · đạt</span> : <span className="fail-text">Đã nộp · chưa đạt</span>;
              if (code.trim() && code !== s.sql) status = <>{status} <span className="warn">· đã sửa sau khi nộp, phần sửa sẽ không được nộp</span></>;
            } else if (code.trim()) status = <span className="warn">Chưa nộp · sẽ tự nộp code hiện tại</span>;
            else status = <span className="muted">Chưa làm</span>;
            return (
              <tr key={q.id}>
                <td>
                  {i + 1}. {q.title}
                </td>
                <td>{status}</td>
                <td className="num">
                  {s ? s.score : '–'}/{q.points}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="small">
        Điểm hiện tại: <b>{score}</b>/{total}. Sau khi nộp, bạn có thể tải bài làm (.sql) ở trang chủ.
      </p>
    </>
  );
}

function Elapsed({ setId, finishedAt }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const start = Number(localStorage.getItem(`sqlp:start:${setId}`)) || now;
  const end = finishedAt ? new Date(finishedAt).getTime() : now;
  const s = Math.max(0, Math.floor((end - start) / 1000));
  const pad = (n) => String(n).padStart(2, '0');
  return (
    <span className="pill pill-clock" title="Thời gian làm bài">
      <I.Clock size={15} /> {pad(Math.floor(s / 3600))}:{pad(Math.floor((s % 3600) / 60))}:{pad(s % 60)}
    </span>
  );
}

function drag(onMove, cursor) {
  document.body.style.cursor = cursor;
  document.body.classList.add('dragging');
  const up = () => {
    document.body.style.cursor = '';
    document.body.classList.remove('dragging');
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', up);
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', up);
}

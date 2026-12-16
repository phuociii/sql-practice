import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, drafts } from '../api.js';
import TopNav from '../components/TopNav.jsx';
import Modal from '../components/Modal.jsx';
import { useToast } from '../components/Toast.jsx';
import * as I from '../components/Icons.jsx';

export default function Home() {
  const [sets, setSets] = useState(null);
  const [error, setError] = useState(null);
  const [health, setHealth] = useState(null);
  const [confirmReset, setConfirmReset] = useState(null);
  const navigate = useNavigate();
  const toast = useToast();

  const load = () =>
    api
      .sets()
      .then(setSets)
      .catch((e) => setError(e.message));

  useEffect(() => {
    load();
    api
      .health()
      .then(setHealth)
      .catch(() => setHealth({ ok: false, db: false }));
  }, []);

  const doReset = async (s) => {
    try {
      await api.resetSubmissions(s.id);
      drafts.clearSet(s.id);
      toast(`Đã xóa bài làm của "${s.title}".`);
      setConfirmReset(null);
      load();
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  return (
    <div className="page">
      <TopNav>
        <span className={`conn-pill ${health == null ? '' : health.db ? 'ok' : 'bad'}`}>
          <I.Wifi size={13} />
          {health == null ? 'Đang kiểm tra…' : health.db ? `SQL Server · ${health.latencyMs} ms` : 'Chưa kết nối SQL Server'}
        </span>
      </TopNav>
      <main className="container">
        {health && !health.db && (
          <div className="alert">
            <b>Chưa kết nối được SQL Server.</b> Mở Terminal trong thư mục dự án, chạy <code>npm run db:up</code> rồi đợi khoảng 20 giây và tải lại
            trang. Xem README nếu cần cài Docker.
          </div>
        )}
        <div className="page-head">
          <div>
            <h1>Bài tập</h1>
            <p className="muted">Chọn một đề để bắt đầu. Mỗi đề gồm nhiều câu, làm bằng SQL Server.</p>
          </div>
          <Link to="/admin/new" className="btn">
            <I.Plus size={15} /> Tạo đề mới
          </Link>
        </div>

        {error && <div className="alert">{error}</div>}
        {!sets && !error && <p className="muted">Đang tải…</p>}
        {sets?.length === 0 && (
          <div className="empty-card">
            Chưa có đề nào. <Link to="/admin/new">Tạo đề đầu tiên</Link>.
          </div>
        )}

        <div className="set-grid">
          {sets?.map((s) => {
            const started = s.submittedCount > 0 || !!localStorage.getItem(`sqlp:start:${s.id}`);
            const pct = s.questionCount ? Math.round((s.submittedCount / s.questionCount) * 100) : 0;
            return (
              <div key={s.id} className="set-card">
                <div className="set-card-top">
                  <span className="tag">Bài tập</span>
                  {s.finishedAt && <span className="tag tag-green">Đã nộp bài thi</span>}
                </div>
                <h2>{s.title}</h2>
                <div className="muted small">
                  {s.dbName && (
                    <>
                      CSDL <b>{s.dbName}</b> ·{' '}
                    </>
                  )}
                  {s.questionCount} câu · {s.totalPoints} điểm
                </div>
                <div className="progress">
                  <div style={{ width: `${pct}%` }} />
                </div>
                <div className="small">
                  Đã nộp {s.submittedCount}/{s.questionCount} câu · Điểm <b>{s.score}</b>/{s.totalPoints}
                  {s.finishedAt && <span className="muted"> · nộp bài thi lúc {new Date(s.finishedAt).toLocaleString('vi-VN')}</span>}
                </div>
                <div className="set-card-actions">
                  <button className="btn btn-primary" onClick={() => navigate(`/sets/${s.id}`)}>
                    {started ? 'Tiếp tục làm bài' : 'Bắt đầu làm bài'}
                  </button>
                  {s.submittedCount > 0 && (
                    <a className="btn" href={api.downloadUrl(s.id)} download>
                      <I.Download size={14} /> Tải bài làm (.sql)
                    </a>
                  )}
                  <div className="spacer" />
                  {started && (
                    <button className="icon-btn" title="Làm lại từ đầu" aria-label="Làm lại từ đầu" onClick={() => setConfirmReset(s)}>
                      <I.Reset size={15} />
                    </button>
                  )}
                  <Link className="icon-btn" to={`/admin/${s.id}`} title="Sửa đề" aria-label="Sửa đề">
                    <I.Pencil size={15} />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </main>

      {confirmReset && (
        <Modal
          title="Làm lại từ đầu?"
          onClose={() => setConfirmReset(null)}
          width={440}
          footer={
            <>
              <button className="btn" onClick={() => setConfirmReset(null)}>
                Hủy
              </button>
              <button className="btn btn-danger" onClick={() => doReset(confirmReset)}>
                Xóa bài làm
              </button>
            </>
          }
        >
          <p>
            Xóa mọi bài đã nộp, bản nháp và thời gian làm bài của đề <b>{confirmReset.title}</b>. Không hoàn tác được.
          </p>
        </Modal>
      )}
    </div>
  );
}

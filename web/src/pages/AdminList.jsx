import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import TopNav from '../components/TopNav.jsx';
import Modal from '../components/Modal.jsx';
import { useToast } from '../components/Toast.jsx';
import * as I from '../components/Icons.jsx';

export default function AdminList() {
  const [sets, setSets] = useState(null);
  const [error, setError] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const toast = useToast();

  const load = () =>
    api
      .sets()
      .then(setSets)
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);

  const remove = async (s) => {
    try {
      await api.admin.remove(s.id);
      toast(`Đã xóa đề "${s.title}".`);
      setConfirm(null);
      load();
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  return (
    <div className="page">
      <TopNav />
      <main className="container">
        <div className="page-head">
          <div>
            <h1>Soạn đề</h1>
            <p className="muted">Mỗi đề gồm một CSDL (script tạo bảng và dữ liệu), các bộ test ẩn và danh sách câu hỏi kèm đáp án.</p>
          </div>
          <Link to="/admin/new" className="btn btn-primary">
            <I.Plus size={15} /> Tạo đề mới
          </Link>
        </div>
        {error && <div className="alert">{error}</div>}
        {sets && (
          <table className="list-table">
            <thead>
              <tr>
                <th>Tên đề</th>
                <th>Mã</th>
                <th className="num">Số câu</th>
                <th className="num">Tổng điểm</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {sets.map((s) => (
                <tr key={s.id}>
                  <td>
                    <Link to={`/admin/${s.id}`}>{s.title}</Link>
                  </td>
                  <td className="mono small">{s.id}</td>
                  <td className="num">{s.questionCount}</td>
                  <td className="num">{s.totalPoints}</td>
                  <td className="row-actions">
                    <Link className="icon-btn" to={`/admin/${s.id}`} title="Sửa" aria-label="Sửa">
                      <I.Pencil size={15} />
                    </Link>
                    <button className="icon-btn danger" onClick={() => setConfirm(s)} title="Xóa" aria-label="Xóa">
                      <I.Trash size={15} />
                    </button>
                  </td>
                </tr>
              ))}
              {sets.length === 0 && (
                <tr>
                  <td colSpan={5} className="muted">
                    Chưa có đề nào.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </main>
      {confirm && (
        <Modal
          title="Xóa đề?"
          onClose={() => setConfirm(null)}
          width={420}
          footer={
            <>
              <button className="btn" onClick={() => setConfirm(null)}>
                Hủy
              </button>
              <button className="btn btn-danger" onClick={() => remove(confirm)}>
                Xóa
              </button>
            </>
          }
        >
          <p>
            Xóa đề <b>{confirm.title}</b> và toàn bộ bài đã nộp của đề này. Không hoàn tác được.
          </p>
        </Modal>
      )}
    </div>
  );
}

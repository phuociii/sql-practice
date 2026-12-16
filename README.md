# Luyện SQL

Trang luyện và thi thực hành SQL chạy trên máy của bạn: bên trái là đề bài và lược đồ, bên phải là trình soạn SQL. Có nút **Thực thi** để chạy thử, **Nộp bài** để chấm trên các bộ test ẩn, và **Nộp bài thi** để kết thúc cả đề. SQL chạy trên **SQL Server** thật, nên cú pháp T-SQL (`MONEY`, `SMALLDATETIME`, `TOP`, `GO`…) và các thông báo lỗi giống hệt khi thi.

## Cài đặt lần đầu (macOS, chip Apple)

1. **Node.js 20 trở lên**: `brew install node`, hoặc tải ở nodejs.org.
2. **Docker**: cài [Docker Desktop](https://www.docker.com/products/docker-desktop/) hoặc [OrbStack](https://orbstack.dev) (nhẹ hơn trên Mac).
   - SQL Server chỉ có bản cho chip Intel/AMD. Trên Mac chip Apple, Docker chạy nó qua Rosetta. Với Docker Desktop, kiểm tra **Settings → General → "Use Rosetta for x86_64/amd64 emulation on Apple Silicon"** đang bật (mặc định đã bật). OrbStack tự lo phần này.
3. Trong thư mục dự án:

```bash
npm install
npm run db:up      # tải và chạy SQL Server trong Docker (lần đầu tải khoảng 1,5 GB)
```

Đợi khoảng 20–30 giây cho SQL Server khởi động xong.

## Chạy hằng ngày

```bash
npm run db:up      # nếu SQL Server chưa chạy (Docker Desktop/OrbStack cần đang mở)
npm run dev
```

Mở <http://localhost:5173>.

- `npm run db:down` tắt SQL Server.
- Cách khác: chạy `npm run build` một lần, sau đó dùng `npm start` rồi mở <http://localhost:3001> (không cần Vite).

## Cách dùng

- **Trang chủ** liệt kê các đề. Có sẵn một đề mẫu *Quản lý bán hàng (QLBH)* gồm 8 câu.
- **Trang làm bài**
  - `Ctrl/⌘ + Enter` để thực thi. Bôi đen một đoạn để chỉ chạy đoạn đó.
  - `Ctrl/⌘ + S` để lưu nháp vào trình duyệt (nháp cũng được tự lưu khi gõ).
  - Thẻ **Lược đồ** hiển thị các bảng, kiểu dữ liệu, khóa và 3 dòng dữ liệu mẫu mỗi bảng.
  - **Xem lược đồ của bạn** hiển thị lược đồ sau lần thực thi gần nhất.
  - Biểu tượng tờ giấy có dấu kiểm cho xem code đã nộp gần nhất của câu.
- **Tải bài làm (.sql)** ở trang chủ gom code đã nộp của các câu vào một file.
- **Làm lại** (biểu tượng mũi tên vòng) xóa bài nộp, bản nháp và thời gian làm của một đề.

## Cách chấm

Mỗi lần chạy, hệ thống tạo một database tạm, chạy script tạo dữ liệu của đề, chạy code của bạn rồi xóa database đó. Vì vậy bạn không cần `DROP TABLE` trước khi chạy lại. Code chạy bằng một tài khoản riêng chỉ có quyền trong database tạm, và bị dừng nếu chạy quá 5 giây.

| Loại câu | So với đáp án |
|---|---|
| Truy vấn (DQL) | Bảng kết quả **cuối cùng**: tên cột (phân biệt hoa thường), số dòng, giá trị; thứ tự dòng nếu đề yêu cầu |
| Lược đồ (DDL) | Bảng, cột, kiểu dữ liệu, khóa chính, khóa ngoại, UNIQUE, số CHECK, trigger |
| Dữ liệu (DML) | Toàn bộ dữ liệu các bảng sau khi chạy (không quan tâm thứ tự dòng) |

**Thực thi** chỉ chạy trên dữ liệu mẫu. **Nộp bài** chạy thêm trên các *bộ test ẩn* (dữ liệu được thêm, sửa, xóa), nên câu trả lời "chép cứng" theo dữ liệu mẫu sẽ không đạt.

## Soạn đề

Vào **Soạn đề**, rồi tạo đề mới hoặc sửa đề có sẵn. Mỗi đề gồm:

- **Mô tả CSDL**: viết `**đậm**`, `__gạch chân__` (cho khóa chính), `*nghiêng*`.
- **Script tạo CSDL và dữ liệu mẫu** (T-SQL, có thể dùng `GO`).
- **Bộ test ẩn**: các script chạy sau script tạo dữ liệu để thay đổi dữ liệu.
- **Câu hỏi**: tên, điểm, loại câu, bắt đầu từ CSDL của đề hay CSDL rỗng, nội dung và câu đáp án.

Bấm **Kiểm tra đề** để chạy thử toàn bộ đáp án trên mọi bộ test trước khi lưu. Đề được lưu thành file JSON trong `data/sets/`, nên có thể chép sang máy khác. Bài nộp nằm trong `data/submissions/`.

## Cấu hình

Sao chép `.env.example` thành `.env` nếu muốn đổi mật khẩu SQL Server, cổng hoặc thời gian chờ (`USER_TIMEOUT_MS`).

## Cấu trúc

```
server/   API Express: chạy SQL (db.js), đọc lược đồ (inspect.js), chấm (grader.js, judge.js), lưu file (store.js)
web/      Giao diện React + Monaco Editor
data/     Đề (sets/) và bài nộp (submissions/)
test/     Kiểm thử đơn vị (npm test)
```

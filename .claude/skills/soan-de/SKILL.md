---
name: soan-de
description: Soạn đề cho web Luyện SQL từ file PDF (hoặc ảnh, Word, link Google Drive) bài tập/đề thi cơ sở dữ liệu. Đọc lược đồ, dữ liệu và câu hỏi trong tài liệu, viết script SQL Server, câu đáp án, bộ test ẩn, ghép thành data/sets/<id>.json và chạy kiểm tra trên SQL Server thật cho đến khi không còn lỗi. Dùng khi người dùng đưa tài liệu bài tập SQL và muốn "soạn đề", "tạo đề", "nhập đề", "thêm bài tập" vào web.
---

# Soạn đề từ tài liệu bài tập

Mục tiêu: từ tài liệu người dùng đưa, tạo một đề **dùng được ngay** trên web: mọi đáp án chạy đúng trên SQL Server, chấm đúng câu đúng và bắt được câu sai.

Đọc `reference.md` (cùng thư mục) trước khi viết: nó mô tả định dạng đề, cách web chấm từng loại câu và các lỗi hay gặp. Đề mẫu chuẩn: `data/sets/qlbh.json`. Bản nháp mẫu đầy đủ (đủ các loại câu, 2 bộ test ẩn): `drafts/qltv/`.

## Quy trình

### 1. Chuẩn bị
- Chạy ở thư mục gốc repo (có `package.json`, `server/`, `data/sets/`).
- Kiểm tra SQL Server: `node scripts/check-set.mjs data/sets/qlbh.json`. Nếu báo không kết nối được thì chạy `npm run db:up`, đợi khoảng 30 giây rồi thử lại. Nếu không có lệnh `docker compose`, chạy thẳng:
  `docker run -d --name sql-practice-db -e ACCEPT_EULA=Y -e MSSQL_SA_PASSWORD='SqlPractice#2026' -p 1433:1433 mcr.microsoft.com/mssql/server:2022-latest`.
  Nếu vẫn không có SQL Server, vẫn soạn đề nhưng phải nói rõ với người dùng là **chưa kiểm tra được**.

### 2. Đọc tài liệu
- File PDF: đọc bằng Read (tham số `pages` cho file dài). Nếu là bản scan hoặc chữ bị vỡ dấu tiếng Việt, dựng ảnh trang bằng `pdftoppm -r 110 -png` (ra thư mục tạm) rồi xem ảnh. Với bảng dữ liệu, có thể dùng `pdftotext -layout` để giữ cột.
- Link Google Drive: tải bằng connector Google Drive rồi đọc như trên.
- Ghi ra (chưa viết SQL):
  - **Lược đồ**: các quan hệ, thuộc tính, khóa chính, khóa ngoại, kiểu dữ liệu, ràng buộc. Nếu tài liệu không ghi kiểu thì tự chọn kiểu SQL Server hợp lý và nói với người dùng.
  - **Tân từ**: ý nghĩa từng quan hệ, để đưa vào phần mô tả.
  - **Dữ liệu mẫu**: nếu tài liệu có bảng dữ liệu thì chép **đúng từng dòng**.
  - **Câu hỏi**: giữ đúng số thứ tự và lời văn. Câu có ý a, b, c thì tách thành các câu riêng.

### 3. Hỏi người dùng nếu chưa rõ (một lần, gộp các câu hỏi)
Chỉ hỏi khi tài liệu không trả lời được và lựa chọn làm đề khác đi. Ví dụ: điểm từng câu (mặc định 1 điểm/câu), có lấy hết các câu hay chỉ một phần, tên đề. Phần còn lại tự quyết định theo `reference.md` rồi báo lại ở bước cuối.

### 4. Viết bản nháp trong `drafts/<id>/`
`<id>`: chữ thường không dấu, số, gạch ngang, ví dụ `qlgv`, `qlbh-de-2`. Không được trùng với file đã có trong `data/sets/`, trừ khi người dùng muốn sửa đề đó.

```
drafts/<id>/
  de.json            id, title, dbName, order, testcases[{id,name}], questions[{id,title,points,type,startFrom,orderMatters,content}]
  mo-ta.md           mô tả CSDL
  setup.sql          tạo bảng + dữ liệu mẫu
  tests/<tid>.sql    mỗi bộ test ẩn một file
  answers/<qid>.sql  đáp án từng câu
  starters/<qid>.sql (tuỳ chọn) code khởi đầu
```

Thứ tự viết: `setup.sql` → `mo-ta.md` → từng câu (phân loại, viết `content`, viết đáp án) → bộ test ẩn. Các quy tắc cho từng phần nằm trong `reference.md`. Quan trọng nhất:
- Câu Truy vấn: `content` phải nêu **chính xác tên cột kết quả** (in đậm), vì web chấm tên cột phân biệt hoa thường. Cột tính toán phải có bí danh.
- Mỗi câu chạy độc lập trên một bản CSDL mới, không thấy thay đổi của câu khác.
- Dữ liệu mẫu phải làm mọi câu truy vấn trả về **ít nhất 1 dòng**. Nếu dữ liệu chép từ tài liệu không đủ, thêm vào bộ test ẩn chứ đừng sửa dữ liệu gốc.

### 5. Ghép và kiểm tra, lặp đến khi sạch
```bash
node scripts/build-set.mjs drafts/<id>
node scripts/check-set.mjs data/sets/<id>.json
```
- **LỖI**: phải sửa trong `drafts/<id>/` rồi chạy lại cả hai lệnh.
- **CẢNH BÁO**: sửa nếu sửa được. Ví dụ "kết quả giống nhau trên mọi bộ test" thì viết lại bộ test ẩn để đổi kết quả câu đó. Cảnh báo nào cố ý giữ lại thì ghi lý do vào báo cáo.

Sau khi sạch lỗi, tự kiểm tra thêm vài câu khó (phép chia, GROUP BY/HAVING, truy vấn con, NOT EXISTS) bằng cách viết **một lời giải đúng khác cách** và **một lời giải sai phổ biến**, rồi chấm qua API. Cách gọi nằm trong `reference.md`, mục "Thử chấm một lời giải". Lời giải đúng phải đạt, lời giải sai phải trượt ít nhất một bộ test. Nếu không như vậy, sửa đáp án hoặc bộ test.

### 6. Báo cáo cho người dùng
Ngắn gọn, gồm:
- Tên đề, đường dẫn file, số câu, tổng điểm, số bộ test ẩn.
- Những gì đã **tự quyết định** mà tài liệu không ghi: kiểu dữ liệu tự chọn, dữ liệu tự thêm, câu bị tách hoặc gộp, câu bỏ qua kèm lý do.
- Kết quả `check-set` (sạch, hoặc các cảnh báo còn lại và lý do).
- Cách xem: chạy `npm run dev` rồi mở http://localhost:5173. Đề nằm ở trang chủ, và sửa được trong **Soạn đề**.

Giữ lại thư mục `drafts/<id>/` để sau này sửa và ghép lại. Đừng xóa đề có sẵn trong `data/sets/`.

# Tham chiếu soạn đề

## 1. `de.json`

```json
{
  "id": "qlgv",
  "title": "Quản lý giáo vụ (QLGV)",
  "dbName": "QLGV",
  "order": 2,
  "testcases": [
    { "id": "t-them", "name": "Thêm học viên và kết quả thi" },
    { "id": "t-doi", "name": "Đổi điểm, xóa lớp" }
  ],
  "questions": [
    {
      "id": "tao-schema",
      "title": "Tạo schema",
      "points": 2,
      "type": "schema",
      "startFrom": "empty",
      "orderMatters": false,
      "content": "Tạo các quan hệ và khai báo khóa chính, khóa ngoại (kiểu dữ liệu xem ở thẻ **Lược đồ**)."
    }
  ]
}
```

| Trường | Ý nghĩa |
|---|---|
| `id` của đề | Trùng tên file `data/sets/<id>.json`. Chỉ gồm `a-z 0-9 -`. |
| `title` | Tên hiển thị, nên kèm tên viết tắt của CSDL: "Quản lý giáo vụ (QLGV)". |
| `dbName` | Tên CSDL hiển thị ở thẻ Lược đồ. |
| `order` | Thứ tự trên trang chủ (lấy số lớn nhất hiện có cộng 1). |
| `testcases[].id` | Tên file `tests/<id>.sql`. |
| `questions[].id` | Cố định, không dấu, có nghĩa (`sp-trung-quoc`, `cau-12`). Bài nộp lưu theo id này, nên **không đổi id** khi sửa đề đã có người làm. |
| `title` của câu | Ngắn (≤ 40 ký tự). Hiện trong danh sách chọn câu dưới dạng "3. <title>". |
| `points` | Mặc định 1. Câu tạo cả schema thường 2. Nếu tài liệu ghi điểm thì theo tài liệu. |
| `type` | `query` \| `schema` \| `data`, xem mục 4. |
| `startFrom` | `setup`: bắt đầu từ CSDL đã có bảng và dữ liệu. `empty`: CSDL rỗng (chỉ dùng cho câu tự tạo bảng). |
| `orderMatters` | Chỉ có nghĩa với `query`: `true` khi đề yêu cầu sắp xếp. |
| `content` | Nội dung câu hỏi, dùng định dạng như mô tả CSDL. |

## 2. `mo-ta.md`: mô tả CSDL

Định dạng: `**đậm**`, `__gạch chân__`, `*nghiêng*`, `` `code` ``. Dòng trống để tách đoạn. Theo mẫu:

```
Cơ sở dữ liệu quản lý bán hàng gồm có các quan hệ sau:

**KHACHHANG** (__MAKH__, HOTEN, DCHI, SODT, NGSINH, DOANHSO, NGDK)
*Tân từ:* Quan hệ khách hàng lưu thông tin của khách hàng thành viên gồm ...

**CTHD** (__SOHD__, __MASP__, SL)
*Tân từ:* ...
```

- Mỗi quan hệ là một đoạn: tên in đậm, khóa chính gạch chân, rồi tân từ.
- Giữ lời văn của tài liệu. Nếu tài liệu ghi chú thích cho thuộc tính (ví dụ "TRIGIA: tổng trị giá hóa đơn"), đưa vào tân từ.
- Ràng buộc toàn vẹn chung của đề (nếu có) đặt thành một đoạn ở cuối.

## 3. `setup.sql`: tạo bảng và dữ liệu

- Viết theo **T-SQL (SQL Server 2022)**.
- **Kiểu dữ liệu**: theo tài liệu. Nếu tài liệu không ghi:
  - mã: `CHAR(n)` vừa độ dài mã;
  - tên, địa chỉ: `VARCHAR(40..50)`;
  - ngày: `SMALLDATETIME`;
  - tiền: `MONEY`;
  - số lượng: `INT`;
  - điểm: `NUMERIC(4,2)`.
- Dữ liệu tiếng Việt **có dấu**: dùng `NVARCHAR` và chuỗi `N'...'`. Nếu tài liệu ghi không dấu (thường gặp: `'Nguyen Van A'`) thì giữ nguyên, dùng `VARCHAR`.
- **Ngày tháng**: viết `'YYYYMMDD'`, ví dụ `'20061023'`. Dạng này không phụ thuộc cài đặt ngôn ngữ của máy. Tài liệu kiểu Việt Nam ghi `23/10/2006` nghĩa là ngày 23 tháng 10.
- **Thứ tự**: bảng cha tạo trước bảng con, dữ liệu cha chèn trước dữ liệu con.
- **Khóa ngoại vòng** (ví dụ `KHOA.TRGKHOA → GIAOVIEN` và `GIAOVIEN.MAKHOA → KHOA`): tạo bảng không kèm khóa ngoại đó, chèn dữ liệu, rồi `ALTER TABLE ... ADD CONSTRAINT FK_... FOREIGN KEY ...` ở cuối script.
- Thuộc tính tính toán (TRIGIA, DOANHSO, SISO…): nếu tài liệu không cho giá trị thì tính bằng `UPDATE ... SET ... = (SELECT SUM ...)` sau khi chèn dữ liệu, để dữ liệu nhất quán.
- Dùng `GO` giữa phần tạo bảng và phần dữ liệu, và trước mọi lệnh cần đứng đầu lô (CREATE VIEW, TRIGGER, FUNCTION, PROCEDURE).
- **Không** dùng `GETDATE()`, `NEWID()`, `RAND()`, `IDENTITY` cho khóa xuất hiện trong đáp án (giá trị phải cố định).
- **Không** `USE`, `CREATE DATABASE`, `DROP DATABASE`: mỗi lần chạy đã có sẵn một database tạm.
- **Lượng dữ liệu**: chép đúng dữ liệu của tài liệu. Nếu tài liệu không có dữ liệu, tự tạo 5–15 dòng mỗi bảng, chọn giá trị sao cho **mọi câu truy vấn có kết quả khác rỗng** và có cả dòng thỏa lẫn không thỏa điều kiện. Ghi chú trong báo cáo là dữ liệu tự tạo.
- Câu "Tạo schema" (`startFrom: empty`) dùng đáp án **giống hệt** phần CREATE TABLE của `setup.sql`, cùng kiểu và cùng khóa.

## 4. Phân loại câu và cách chấm

Mỗi câu chạy độc lập: một CSDL mới, chạy `setup.sql` (trừ `startFrom: empty`), chạy code người làm, rồi so với đáp án chạy trong cùng điều kiện. Câu sau **không** thấy thay đổi do câu trước gây ra.

| Dạng câu trong tài liệu | type | startFrom | Web so gì |
|---|---|---|---|
| Tạo các quan hệ, khai báo khóa chính/ngoại | `schema` | `empty` | Bảng, cột, kiểu, khóa chính, khóa ngoại |
| Thêm/xóa/sửa thuộc tính, đổi kiểu, thêm khóa | `schema` | `setup` | như trên |
| Thêm ràng buộc UNIQUE / CHECK | `schema` | `setup` | UNIQUE theo cột; CHECK **chỉ so số lượng** |
| Viết trigger | `schema` | `setup` | Chỉ kiểm tra **có trigger trên đúng bảng** |
| INSERT / UPDATE / DELETE, SELECT INTO | `data` | `setup` | Toàn bộ dữ liệu mọi bảng sau khi chạy |
| SELECT | `query` | `setup` | Bảng kết quả **cuối cùng** |
| Tạo view / hàm / thủ tục | `query` | `setup` | Bảng kết quả cuối cùng, nên content phải yêu cầu gọi thử (xem dưới) |

Khi chấm `query`:
- **Tên cột so chính xác, phân biệt hoa thường.** Vì vậy `content` phải nêu rõ từng tên cột kết quả, in đậm: "In ra **MASP**, **TENSP** của …". Cột tính toán phải có bí danh và tên bí danh nêu trong đề: "… đặt tên cột là **SOLUONG**".
- Số cột, thứ tự cột, số dòng và giá trị phải khớp. Chuỗi được bỏ khoảng trắng cuối, nên `CHAR` hay `VARCHAR` không quan trọng.
- **Dòng trùng được tính riêng.** Nếu kết quả tự nhiên có thể trùng (JOIN qua bảng chi tiết, "hoặc mua X hoặc mua Y"), đáp án dùng `DISTINCT` và `content` ghi "(không lặp lại)". Nếu không, người làm đúng ý nhưng thiếu DISTINCT sẽ bị trượt, hoặc ngược lại.
- `orderMatters: true` chỉ khi đề nói "sắp xếp", "theo thứ tự", "tăng/giảm dần". Khi đó ORDER BY của đáp án phải tạo **thứ tự toàn phần** trên dữ liệu mọi bộ test. Nếu có thể hòa, thêm khóa phụ và nêu trong đề ("nếu bằng nhau thì tăng dần theo MANV").
- "Cao nhất", "nhiều nhất", "3 sản phẩm đắt nhất": dùng `TOP n WITH TIES` hoặc `= (SELECT MAX…)`. Nêu rõ trong đề khi có hòa thì lấy hết. Chỉ đặt `orderMatters` nếu đề yêu cầu sắp xếp.
- Khi đề hỏi "danh sách X" mà không nêu cột: chọn khóa và tên (ví dụ MAKH, HOTEN), viết rõ vào content. "Toàn bộ thông tin" thì đáp án `SELECT X.*`, content ghi "(tất cả các cột của bảng X)".
- View, hàm, thủ tục: content yêu cầu tạo đối tượng **rồi kết thúc bằng lệnh gọi thử** (cho sẵn lệnh, ví dụ `SELECT * FROM V_KH_TPHCM` hoặc `EXEC sp_TongTien 'KH01'`). Đáp án gồm cả lệnh tạo, `GO`, và lệnh gọi. Có thể đặt sẵn khung trong `starters/<qid>.sql`.

Khi chấm `data`: so dữ liệu mọi bảng (không theo thứ tự dòng). Nếu đề không làm thay đổi gì trên dữ liệu mẫu, sửa dữ liệu mẫu hoặc báo người dùng, vì khi đó câu trả lời rỗng cũng đạt.

**Bỏ qua và báo lại** những câu không chấm tự động được:
- đại số quan hệ hoặc phép tính quan hệ (đề nghị người dùng: chuyển thành câu SQL cùng nghĩa, chỉ làm nếu họ đồng ý);
- câu lý thuyết;
- câu "nhập dữ liệu cho các quan hệ" (dữ liệu đã có trong setup);
- câu phân quyền, sao lưu.

**Câu phụ thuộc câu trước** (ví dụ câu 3 "đổi kiểu GHICHU" cần câu 2 "thêm GHICHU"): mỗi câu chạy trên CSDL gốc, nên chọn một trong hai cách:
- viết đáp án gồm cả bước phụ thuộc, và content ghi "(câu này chạy trên CSDL gốc: hãy viết cả lệnh thêm thuộc tính GHICHU ở câu 2 trước)";
- nếu thay đổi đó cần cho nhiều câu sau, đưa nó vào `setup.sql` và ghi chú trong báo cáo.

## 5. Bộ test ẩn `tests/<tid>.sql`

Chạy **sau** `setup.sql`, chỉ khi Nộp bài, áp dụng cho câu `query` và `data` (không áp dụng câu `schema`). Mục đích là bắt câu trả lời chép cứng giá trị từ dữ liệu mẫu, hoặc chỉ đúng với dữ liệu mẫu.

Viết 2 bộ (3 nếu đề dài):
1. **Thêm dữ liệu**: dòng mới vừa thỏa vừa không thỏa từng điều kiện lọc.
   - giá trị nằm ngay biên khoảng ngày hoặc khoảng số;
   - thêm phần tử cho cả hai nhánh của phép chia hoặc phép hiệu;
   - thực thể không có dòng con (cho LEFT JOIN, NOT EXISTS, COUNT = 0);
   - giá trị hòa cho các câu MAX hoặc TOP;
   - NULL ở thuộc tính cho phép NULL.
2. **Đổi và xóa dữ liệu**: UPDATE thuộc tính dùng trong điều kiện (đổi nước sản xuất, đổi điểm…) và DELETE vài dòng, xóa bảng con trước bảng cha, để tập kết quả thay đổi.

Bắt buộc:
- Tôn trọng khóa chính (mã mới không trùng) và khóa ngoại (chèn cha trước con, xóa con trước cha).
- Nếu có thuộc tính tính toán (TRIGIA…) thì cập nhật lại cho nhất quán.
- Mỗi câu `query` phải có kết quả **khác** bộ mặc định ở ít nhất một bộ ẩn (`check-set` sẽ cảnh báo nếu không).
- Không được làm đáp án nào lỗi (ví dụ truy vấn con `=` bỗng trả nhiều dòng). Nếu đáp án dựa vào giả định "duy nhất", hoặc giữ giả định đó, hoặc sửa đáp án.
- Đặt tên bộ test mô tả nội dung: "Thêm học viên và kết quả thi". Người làm chỉ thấy "Bộ test ẩn 1, 2".

## 6. Lệnh

```bash
node scripts/build-set.mjs drafts/<id>               # ghép ra data/sets/<id>.json
node scripts/check-set.mjs data/sets/<id>.json       # kiểm tra trên SQL Server (LỖI / CẢNH BÁO)
node scripts/check-set.mjs data/sets/<id>.json --json
```

### Thử chấm một lời giải

```bash
node scripts/try-answer.mjs data/sets/<id>.json <id-câu> loi-giai.sql
printf "%s" "SELECT ..." | node scripts/try-answer.mjs data/sets/<id>.json <id-câu> -
```

Lệnh in ĐẠT/TRƯỢT cho từng bộ test, không lưu bài nộp. Mã thoát: 0 nếu đạt, 3 nếu chưa đạt. Dùng nó để:
- kiểm tra **lời giải đúng khác cách** (JOIN thay vì truy vấn con, NOT EXISTS thay vì EXCEPT…): phải ĐẠT;
- kiểm tra **lời giải sai phổ biến** (quên DISTINCT, dùng IN thay cho "cả hai", quên điều kiện năm, chép cứng mã): phải TRƯỢT ít nhất một bộ.

Nếu lời giải đúng khác cách bị trượt, thường là do dòng trùng (xem DISTINCT) hoặc tên cột. Khi đó sửa đáp án hoặc ghi rõ yêu cầu trong content.

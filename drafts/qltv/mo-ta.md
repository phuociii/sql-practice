Cơ sở dữ liệu quản lý thư viện gồm có các quan hệ sau:

**DOCGIA** (__MADG__, HOTEN, NGSINH, LOAI)
*Tân từ:* Mỗi độc giả có mã, họ tên, ngày sinh và loại (SV: sinh viên, GV: giảng viên).

**SACH** (__MASACH__, TENSACH, TACGIA, NAMXB, SOLUONG)
*Tân từ:* Mỗi đầu sách có mã, tên, tác giả, năm xuất bản và số lượng bản trong kho.

**PHIEUMUON** (__MAPM__, MADG, MASACH, NGMUON, NGTRA)
*Tân từ:* Mỗi phiếu mượn ghi độc giả (MADG) mượn một đầu sách (MASACH) vào ngày nào và ngày trả (NULL nếu chưa trả).

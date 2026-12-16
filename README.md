# Ôn thi Mạng máy tính (Computer & Internet Quiz)

Ứng dụng web luyện tập trắc nghiệm và ôn thi môn **Mạng máy tính** với giao diện hiện đại, hoạt động mượt mà trên trình duyệt (máy tính và điện thoại), tích hợp hệ thống lý thuyết tổng hợp từ tài liệu Word theo từng chuyên đề, ngân hàng **500 câu hỏi** chia thành **10 chủ đề**, chế độ **Luyện đề thi cuối kì 80 câu**, theo dõi **Những câu hỏi bạn thường sai** và **Lịch sử luyện đề thi**.

---

## Tính năng nổi bật

- **10 Chủ đề ôn tập kèm Nhắc nhở kiến thức (Word)**
  - Trước khi vào làm bài ở bất kỳ chuyên đề nào, ứng dụng hiển thị phần **Tổng hợp kiến thức cốt lõi** trích trực tiếp từ tệp `.docx` tương ứng (đầy đủ tiêu đề, danh sách ghi nhớ, công thức, bảng so sánh) và hỗ trợ tải file Word gốc.
  - Người học bấm xác nhận **“Tôi đã đọc xong lý thuyết”** để mở bộ 50 câu hỏi trắc nghiệm của chuyên đề.
  - Phản hồi tức thì khi chọn đáp án: chọn **đúng** hiện màu xanh lá kèm hiệu ứng âm thanh (Web Audio API); chọn **sai** hiện màu đỏ, đánh dấu đáp án đúng, hiển thị lời giải thích chi tiết bên dưới và tự động lưu vào mục ôn câu sai.

- **Những câu hỏi bạn thường sai**
  - Tự động ghi nhận các câu trả lời sai (ưu tiên các câu sai nhiều lần lên trước) trong `localStorage` để người dùng ôn lại trọng tâm.
  - Hỗ trợ đánh dấu **“Đã nhớ — Gỡ khỏi câu hay sai”** khi trả lời đúng trong lúc ôn lại hoặc xóa toàn bộ danh sách.

- **Luyện đề thi cuối kì (80 câu · 1 giờ 30 phút · Hệ điểm 10)**
  - Chọn ngẫu nhiên **80 câu hỏi** từ toàn bộ ngân hàng 10 chuyên đề (500 câu).
  - Bộ đếm ngược thời gian **90 phút (`90:00`)**, tự động nộp bài khi hết giờ.
  - Ẩn đáp án và giải thích trong suốt quá trình làm bài; sau khi nộp bài sẽ thống kê số câu đúng, **quy đổi sang thang điểm 10 làm tròn tới 2 chữ số thập phân**, hiển thị vòng tròn phần trăm điểm và xem lại chi tiết từng câu.

- **Lịch sử luyện đề thi**
  - Tự động lưu kết quả mỗi lần hoàn thành đề thi cuối kì: thời điểm nộp, thời gian làm bài, số câu đúng trên 80 và điểm quy đổi hệ 10.
  - Hiển thị thống kê tổng số đề đã luyện, điểm cao nhất và điểm trung bình.

- **Góp ý & Báo lỗi qua Email**
  - Cho phép gửi phản hồi trực tiếp tới `khanhnguyen06112007@gmail.com` thông qua Gmail Web, ứng dụng Email mặc định (`mailto:`) hoặc sao chép nhanh nội dung.
  - Hỗ trợ nút **Góp ý câu này** ngay trong màn hình làm bài (tự động điền sẵn số câu, chuyên đề và nội dung câu hỏi).

- **Tiện ích hỗ trợ học tập**
  - Đăng nhập tài khoản qua Supabase Edge Function hoặc vào ngay bằng chế độ **Khách** (không cần tài khoản).
  - Hỗ trợ phím tắt khi làm bài (`←` / `→` chuyển câu, phím số `1`–`9` chọn đáp án), bật/tắt âm thanh, bảng điều hướng câu hỏi và nạp bộ câu hỏi `.json` tùy chỉnh từ thiết bị.

---

## Nội dung 10 Chuyên đề (500 câu hỏi)

| STT | Chuyên đề | Số câu | Tài liệu Word đi kèm |
| :-: | :--- | :-: | :--- |
| 01 | Tổng quan Mạng máy tính & Cấu trúc Internet | 50 | `docs/tong_hop_kien_thuc_va_50_cau_trac_nghiem_chu_de_01.docx` |
| 02 | Địa chỉ IPv4, MAC & Kỹ thuật chia Subnet | 50 | `docs/tong_hop_kien_thuc_va_50_cau_trac_nghiem_chu_de_02.docx` |
| 03 | Dịch vụ mạng cốt lõi (DHCP & DNS) | 50 | `docs/tong_hop_kien_thuc_va_50_cau_trac_nghiem_chu_de_03.docx` |
| 04 | Mô hình OSI & Bộ giao thức TCP/IP | 50 | `docs/tong_hop_kien_thuc_va_50_cau_trac_nghiem_chu_de_04.docx` |
| 05 | Tầng Ứng dụng & Lập trình Socket | 50 | `docs/tong_hop_kien_thuc_va_50_cau_trac_nghiem_chu_de_05.docx` |
| 06 | Tầng Giao vận (Transport Layer) | 50 | `docs/tong_hop_kien_thuc_va_50_cau_trac_nghiem_chu_de_06.docx` |
| 07 | Tầng Mạng (Data Plane & Control Plane) | 50 | `docs/tong_hop_kien_thuc_va_50_cau_trac_nghiem_chu_de_07.docx` |
| 08 | Tầng Liên kết dữ liệu (Data Link Layer) & Mã Hamming | 50 | `docs/tong_hop_kien_thuc_va_50_cau_trac_nghiem_chu_de_08.docx` |
| 09 | Phương tiện truyền dẫn & Kỹ thuật bấm cáp mạng | 50 | `docs/tong_hop_kien_thuc_va_50_cau_trac_nghiem_chu_de_09.docx` |
| 10 | Thiết bị mạng & Tổng ôn (Collision / Broadcast Domain) | 50 | `docs/tong_hop_kien_thuc_va_50_cau_trac_nghiem_chu_de_10.docx` |

---

## Cấu trúc thư mục

```text
Computer_Internet_web/
├── index.html                  # Giao diện chính của ứng dụng
├── style.css                   # Hệ thống giao diện, responsive & animation
├── app.js                      # Logic luyện tập, lý thuyết, thi cuối kì, câu sai & lịch sử
├── questions.json              # Ngân hàng 500 câu hỏi (10 chuyên đề) dạng JSON
├── bank-data.js                # Bản đóng gói JS của ngân hàng câu hỏi (hỗ trợ chạy offline)
├── theory.json                 # Nội dung lý thuyết trích xuất từ 10 file Word
├── theory-data.js              # Bản đóng gói JS của phần lý thuyết (hỗ trợ chạy offline)
├── supabase-config.js          # Cấu hình endpoint & publishable key Supabase
├── docs/                       # 10 tệp Word (.docx) tổng hợp kiến thức & 50 câu/chủ đề
├── supabase/                   # Cấu hình SQL và Edge Function cho xác thực tài khoản
│   ├── SETUP.md
│   ├── schema.sql
│   └── functions/quiz-ranking/index.ts
└── .github/workflows/
    └── static.yml              # Workflow triển khai GitHub Pages
```

---

## Hướng dẫn chạy & Triển khai

### 1. Chạy trực tiếp trên máy (Local)
Vì dữ liệu câu hỏi và lý thuyết đã được đóng gói sẵn trong `bank-data.js` và `theory-data.js`, bạn có thể:
- **Cách 1**: Mở trực tiếp tệp `index.html` bằng trình duyệt bất kỳ.
- **Cách 2**: Chạy qua một static server (ví dụ VS Code **Live Server**, `python -m http.server`, hoặc `npx serve .`).

### 2. Triển khai lên Vercel / GitHub Pages
- **Vercel**: Kết nối repository `khanhnguyen06112007-dot/Computer_Internet_web` với Vercel (Framework Preset: `Other`, không cần bước build). Mỗi lần `push` lên nhánh `main`, Vercel sẽ tự động cập nhật.
- **GitHub Pages**: Đã có sẵn workflow tại `.github/workflows/static.yml` để tự động triển khai toàn bộ nội dung tĩnh khi push lên nhánh `main`.

### 3. Cấu hình đăng nhập tài khoản (Tùy chọn - Supabase)
Nếu muốn sử dụng tính năng đăng nhập bằng tài khoản thay vì chỉ dùng chế độ **Khách**, tham khảo hướng dẫn chi tiết trong [`supabase/SETUP.md`](supabase/SETUP.md) để cấu hình `QUIZ_TOKEN_SECRET`, `QUIZ_ACCOUNTS_JSON` trên Supabase Edge Functions và cập nhật `supabase-config.js`.

---

## Công nghệ sử dụng

- **Frontend**: HTML5, CSS3, Vanilla JavaScript (ES6+)
- **Typography**: Google Fonts (`Be Vietnam Pro`, `Plus Jakarta Sans`)
- **Âm thanh & Lưu trữ**: Web Audio API, `localStorage`
- **Backend Auth (tùy chọn)**: Supabase Edge Functions (Deno)
- **Hosting / CI**: Vercel, GitHub Pages

---

## Góp ý & Liên hệ

Mọi góp ý về nội dung câu hỏi, đáp án hoặc giao diện xin gửi về:
- **Email**: [khanhnguyen06112007@gmail.com](mailto:khanhnguyen06112007@gmail.com)
- **GitHub Repository**: [khanhnguyen06112007-dot/Computer_Internet_web](https://github.com/khanhnguyen06112007-dot/Computer_Internet_web)

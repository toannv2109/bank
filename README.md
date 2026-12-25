# Sổ tiền gửi V9 — Đăng nhập quản trị

## 1. Cập nhật GitHub / Vercel

Giải nén ZIP và chép **nội dung ở gốc ZIP** vào gốc repository bank (không bọc trong một thư mục khác).
- public/: giao diện. Thay thế cả public/admin/index.html của V8 để đường dẫn cũ không còn mở admin trực tiếp. Giữ config.js nếu đã có.
- api/: API xác thực thực sự của Vercel.
- server/: kiểm tra thông tin tài khoản, ký và xác minh phiên.
- vercel.json, package.json: cấu hình triển khai, không cần cài thư viện.
- .gitignore: không commit các file .env chứa bí mật. Nếu đã có .gitignore, bổ sung quy tắc .env, .env.*, !.env.example.
- tests/, dev-server.cjs: kiểm thử và chạy local, không bắt buộc khi chỉ triển khai online.

Trong Vercel chọn project bank. Root Directory là gốc repository (không phải public). Framework Other, Output Directory public, Build Command để trống. Không đưa thư mục api vào public. Nếu đang có cấu hình vercel.json hoặc package.json khác, kiểm tra và hợp nhất thay vì làm mất cấu hình cần thiết.

## 2. Tạo tài khoản quản trị

Vercel → project bank → Settings → Environment Variables. Thêm ba biến cho Production (và Preview nếu muốn thử preview):

| Name | Value |
| --- | --- |
| ADMIN_USERNAME | admin hoặc tên tài khoản anh tự chọn |
| ADMIN_PASSWORD | Mật khẩu mạnh, riêng biệt, ít nhất 12 ký tự, tối đa 512 |
| SESSION_SECRET | Chuỗi ngẫu nhiên bí mật, ít nhất 32 ký tự |

Trên Ubuntu tạo SESSION_SECRET bằng Terminal:

    openssl rand -hex 32

Copy kết quả vào biến SESSION_SECRET. Không đưa mật khẩu hoặc giá trị secret vào GitHub/chat. Bấm Save cho từng biến, sau đó Redeploy bản mới. Muốn đổi tài khoản/mật khẩu, sửa biến rồi Redeploy; phiên cũ sẽ mất hiệu lực. Không phải sửa code.

## 3. Sử dụng

- Truy cập website chính: mặc định chỉ xem bảng và bộ lọc.
- Góc trên bên phải bấm Đăng nhập, nhập đúng ADMIN_USERNAME và ADMIN_PASSWORD.
- Khi máy chủ xác nhận, các công cụ quản trị hiện trên cùng một trang: thêm người, thêm hàng, tùy chỉnh cột, sửa tổng kết và tô màu nhiều ô.
- Phiên đăng nhập kéo dài tối đa 24 giờ, vẫn giữ khi tải lại trang. Bấm Đăng xuất để trở về chỉ xem.
- /admin/ chuyển về trang chính và mở hộp đăng nhập nếu chưa đăng nhập.

Kiểm tra /api/auth từ cửa sổ ẩn danh sau khi deploy: JSON phải có authenticated: false và configured: true (nếu configured false: kiểm tra 3 biến, độ dài và Redeploy).

## 4. Bản demo offline

File So-tien-gui-V9-Demo.html riêng biệt chỉ minh họa luồng login; tài khoản mẫu admin / demo-bank-2026. KHÔNG upload file demo để làm trang thật. Chỉ bản ZIP trên Vercel xác thực với máy chủ và mật khẩu tự đặt.

## 5. Phạm vi bản V9

Vẫn sử dụng dữ liệu minh họa và localStorage từ V8. Không đổi tên khóa dữ liệu, nên dữ liệu/cấu hình V8 cùng trình duyệt và cùng origin được giữ. V9 chưa có cơ sở dữ liệu chung, Google Sheets hay công thức tính lãi. Thay đổi trên một thiết bị chưa xuất hiện trên các thiết bị khác. Không lưu số liệu tài chính thật trong bản thử, vì ai có URL trang xem đều đọc được dữ liệu công khai khi triển khai nguồn dữ liệu chung.

API kiểm tra mật khẩu server-side; phiên có chữ ký, cookie HttpOnly, Secure, SameSite=Strict, xác minh origin với POST, không đưa token/mật khẩu vào frontend. Hạn chế thử sai 8 lần/10 phút theo IP trên mỗi instance; chưa có bộ đếm phân tán/hệ thống thu hồi token phía server, vì không cần database ở giai đoạn này. Đăng xuất xóa cookie của trình duyệt; token bị đánh cắp có thể còn hiệu lực tới lúc hết hạn hoặc đổi mật khẩu/secret. Lúc bổ sung lưu trữ dùng chung, mọi API ghi dữ liệu phải xác minh requestSession và sameOriginPost ở phía máy chủ (không dựa vào việc ẩn nút).

Kiểm thử local (Node.js 22 trở lên):

    npm test

    cp .env.example .env.local
    # Mở .env.local, tự đặt đủ ba biến
    npm run dev

Mở http://localhost:8080. Server dev chỉ lắng nghe loopback. Kiểm thử tự động bao gồm login HTTP thực trong môi trường local, cookie sai/hết hạn, sai mật khẩu, CSRF, giới hạn thử sai, tải lại trang, đăng xuất, phân quyền giao diện và các chức năng tô màu V8. Chưa deploy trực tiếp lên Vercel hoặc kiểm tra bằng trình duyệt đồ họa.

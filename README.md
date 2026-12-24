# Sheet Dashboard – GitHub + Vercel

Website lịch phát sóng bằng HTML/CSS/JavaScript, không cần cài dependency hay chạy build.

## Triển khai
1. Giải nén file ZIP.
2. Tạo repository mới trên GitHub (nên để Private nếu không muốn công khai mã nguồn).
3. Tải thư mục public và README.md vào thư mục gốc repository, commit lên nhánh main.
4. Đăng nhập Vercel, chọn Add New > Project, kết nối GitHub rồi Import repository.
5. Framework Preset: Other; Root Directory: gốc repository; Build Command: bật Override và để trống; Output Directory: public.
6. Deploy. Dùng URL .vercel.app được Vercel cấp và kiểm tra quyền truy cập website công khai.

## Kết nối Google Sheets
Ban đầu dữ liệu minh họa. Khi đã có API Google Apps Script trả JSON dạng bảng 4 cột (Giờ phát, Tên chương trình, Kênh, Trạng thái), có thể lấy URL /exec và thử tại mục Kết nối nguồn trên website. Để mọi khách cùng đọc chung nguồn mặc định, đặt URL đó trong public/config.js rồi commit lại. Cài đặt lưu tại từng trình duyệt có thể thay thế URL mặc định; Google Apps Script cần cho phép đọc phù hợp và tương thích CORS.

Ví dụ:
```json
[
  ["Giờ phát","Tên chương trình","Kênh","Trạng thái"],
  ["08:30","Bản tin sáng","Kênh 1","Đã phát"]
]
```

Không đưa API key, mật khẩu hoặc dữ liệu nhạy cảm vào mã phía trình duyệt hay API đọc công khai. Định dạng bảng là mẫu; sẽ sửa theo Google Sheet thật.

## Chạy thử trên Ubuntu
Mở terminal ở thư mục gốc:
```bash
python3 -m http.server --directory public 8080
```
Sau đó mở http://localhost:8080.

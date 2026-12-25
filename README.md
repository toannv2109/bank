# Sổ tiền gửi V10 – Google Sheets là nguồn dữ liệu, Dashboard mapping và hiển thị

**Không cần sửa GitHub mỗi khi đổi số liệu, công thức hoặc bố cục.** Nhập và tính toán trong Google Sheets như Excel. Dashboard chỉ đọc kết quả đã tính, tùy chỉnh cột/bảng/màu và lưu mapping chung.

## A. Chuẩn bị Google Sheets (một lần)

1. Mở file Google Sheets đang sử dụng. Nếu là .xlsx và không có Extensions (Tiện ích mở rộng), hãy lưu dưới định dạng Google Sheets gốc trước.
2. Mỗi người một tab, chẳng hạn Thanh, Thuy. Có thể dùng tab hiện tại, không cần sửa tên. Ví dụ:

| A | B | C | D | E | F | G | H |
|---|---|---|---|---|---|---|---|
| Name | Số tiền gửi | Ngày gửi | Ngày hiện tại | Số ngày đã gửi | Lãi | Ngày rút | Lãi nhận |

   - Tiêu đề ở dòng 1, dữ liệu từ dòng 2. Ví dụ D2 =TODAY(); E2 =MAX(0,IF(G2="",D2,G2)-C2). Công thức lãi do anh tự đặt theo quy tắc thực tế; V10 không đặt mức lãi suất.
   - Bảng tổng kết có thể đặt bên phải, ví dụ J2:J5 là nhãn (Tổng lãi, Lãi cũ, Đã nhận, Còn lại), K2:K5 là giá trị/công thức. Để các dòng khoản gửi tăng mà không đè vào tổng kết.
   - Định dạng số tiền/ngày/lãi trực tiếp trong Sheets; website giữ chuỗi hiển thị của Sheets. Cài múi giờ của bảng tính thành Việt Nam và điều chỉnh Recalculation nếu dùng TODAY/NOW.
3. Trong Google Sheets vào **Extensions → Apps Script**. Tạo dự án script mới dành cho V10 nếu file chưa có. Nếu đã có script phục vụ công việc khác, không ghi đè code cũ; thêm riêng file .gs V10, kiểm tra không trùng các hàm doGet/doPost và hằng số, hoặc dùng bản sao Google Sheets riêng cho V10.
4. Dán toàn bộ nội dung google-apps-script/Code.gs, lưu. Chọn hàm **setupBank** trên thanh công cụ, bấm **Run**, cấp quyền cho script do anh sở hữu. Hàm này tự lấy ID file và tạo chuỗi bí mật trong Script Properties (không thay đổi dữ liệu).
5. Vào **Project Settings (biểu tượng bánh răng) → Script Properties**, sao chép giá trị BANK_API_SECRET. Không chia sẻ secret qua chat/GitHub. BANK_SHEET_ID cũng đã được tạo tự động.
6. **Deploy → New deployment → Web app**:
   - Execute as: **Me**.
   - Who has access: **Anyone** (không chỉ Anyone with Google account; máy chủ Vercel không đăng nhập Google).
   - Deploy, sao chép URL Web app kết thúc bằng /exec.
   - Web app kiểm tra secret phía máy chủ trước khi đọc dữ liệu. Google Sheets có thể và nên giữ riêng tư. Nếu chính sách tài khoản Google không cho phép Anyone, cần phương án xác thực khác; không chuyển cả bảng tính sang công khai để khắc phục.

## B. Cập nhật GitHub và Vercel (một lần)

1. Giải nén ZIP, đưa các thư mục public, api, server, google-apps-script cùng vercel.json, package.json vào gốc repository bank. public/admin/index.html vẫn chuyển về trang chính.
2. Giữ nguyên 3 biến quản trị V9: ADMIN_USERNAME, ADMIN_PASSWORD, SESSION_SECRET. Thêm 2 biến mới ở project Vercel, **Environment Variables**, môi trường Production:
   - SHEETS_API_URL = URL Apps Script /exec.
   - SHEETS_API_SECRET = giá trị BANK_API_SECRET đã lấy ở bước A5.
3. Save, Redeploy. Vercel root là gốc repository, framework Other, output public. Không lưu các giá trị bí mật trong file GitHub.
4. Truy cập website. Nếu thấy “Chưa có bảng được công bố”, kết nối đã đọc được nguồn nhưng chưa có mapping công bố. Nếu lỗi, kiểm tra 2 biến, URL /exec, quyền Anyone, đã Run setupBank và Redeploy.

## C. Tạo và mapping bảng (không chỉnh code)

1. Đăng nhập quản trị như V9.
2. Nhấn **+ Thêm người** hoặc **Nhập bố cục V9** (nếu đang dùng thiết bị đã có bố cục V9). Bản import chỉ lấy bố cục/màu và nhãn, không nhập số liệu thử làm dữ liệu thật.
3. Bấm **Liên kết dữ liệu** cạnh từng người.
4. Chọn tab Sheet. Đặt dòng tiêu đề, dòng bắt đầu; nếu muốn tự nhận thêm hàng, để dòng cuối trống và chọn **cột xác định dòng có dữ liệu**, ví dụ B (Số tiền gửi). Dòng trống ở cột này bị bỏ qua để công thức TODAY đã kéo xuống không sinh hàng rỗng.
5. Chọn “Map theo tên tiêu đề” hoặc “Map lần lượt A, B, C…”, rồi chỉnh từng cột nếu cần. Có thể chọn Không liên kết, hoặc tên người đối với cột Name.
6. Với tổng kết, nhập địa chỉ ô theo từng hàng/cột (ví dụ K2, K3); nếu vùng liên tiếp J2:K5, nhập J2 và bấm “Map cả vùng từ ô này”. Để trống ô nhãn nếu muốn dùng nhãn tự đặt trên Dashboard.
7. Xem trước dữ liệu → Áp dụng mapping. Có thể tiếp tục chỉnh cột riêng, thêm/xóa hàng/cột tổng kết, tô màu, đổi người.
8. Bấm **Lưu & công bố**. Việc này lưu cấu hình chung vào tab ẩn _BANK_DASHBOARD_CONFIG. Người xem ở thiết bị khác nhận cùng cấu hình và dữ liệu khi tải/làm mới. Nếu phiên khác đã lưu trước, hệ thống báo xung đột thay vì ghi đè.

## D. Sử dụng hằng ngày

- Thêm, sửa, xóa dữ liệu hàng gửi và công thức **trực tiếp trong Sheets**, không xóa/thêm dòng dữ liệu thật trên Dashboard.
- Dashboard tự tải dữ liệu mỗi 60 giây ở chế độ người xem; nút Làm mới tải ngay. Admin làm mới thủ công để không ghi đè bản chỉnh sửa chưa công bố.
- Thêm người: tạo tab Sheet mới, vào quản trị thêm người, map nguồn và công bố.
- Đổi tiêu đề, độ rộng, thứ tự, hiển thị cột, màu, bảng tổng kết và mapping: làm trong quản trị rồi công bố. Giá trị đã tính luôn được lấy từ Sheets.
- Mỗi bảng nguồn được giới hạn 500 dòng hiển thị, vùng quét tối đa 5.000 dòng, nguồn A:CV; tối đa 30 người, 40 cột/bảng, tổng 30.000 ô. Nếu dữ liệu dài, đặt dòng cuối hoặc thu hẹp vùng.
- Các ô màu/hàng màu được bám theo vị trí dòng nguồn (số hàng trên Sheet); sau khi chèn/sắp xếp dòng hoặc đổi cột trên Sheet, cần kiểm tra lại mapping và màu riêng. Không cần sửa code.
- Mapping V10 hỗ trợ một tab cho mỗi người, cột lặp theo vùng dòng của bảng chính và từng ô/vùng liên tiếp của tổng kết. Chưa hỗ trợ ghi công thức từ web hoặc map từng ô bất kỳ ở bảng chính.
- Không sửa trực tiếp tab kỹ thuật _BANK_DASHBOARD_CONFIG; đây là dữ liệu cấu hình không phải bảng tiền gửi. Sao lưu cùng file Sheets.

## E. Bảo mật và trạng thái triển khai

- Trang xem công khai nghĩa là **bất cứ ai có URL đều đọc được các cột/hàng được công bố**. Chỉ dùng dữ liệu được phép chia sẻ, không công bố thông tin khách hàng, tài khoản, số dư hoặc dữ liệu ngân hàng nhạy cảm. Sheet gốc vẫn private; API viewer không trả cột ẩn, mapping hoặc catalog raw. Tài khoản quản trị chỉ bảo vệ thao tác quản trị, không bảo vệ dữ liệu trang xem.
- API Vercel kiểm tra session V9 và origin cho mọi thao tác preview/catalog/publish. Apps Script xác minh secret server-to-server; URL và secret không gửi sang frontend. Nếu cần người xem riêng theo từng người, phải bổ sung quyền xem trước khi đưa dữ liệu thật lên mạng.
- Phiên admin tối đa 24 giờ như V9. Giới hạn thử mật khẩu theo từng instance (không phân tán). Không có thu hồi token server-side trước hạn ngoài đổi mật khẩu/secret.
- Không sử dụng các script trên dữ liệu thật khi chưa kiểm tra quyền chia sẻ và test bằng Sheet mẫu. Apps Script có quota và Vercel có hạn mức tùy gói.
- V10 đã kiểm thử mã nguồn Node, HTTP xác thực cục bộ, Apps Script mô phỏng (môi trường giả lập SpreadsheetApp), lọc dữ liệu công khai, lưu mapping, xung đột cấu hình và DOM mô phỏng. Chưa chạy trên Google Sheets/Vercel thật, chưa kiểm tra trình duyệt đồ họa. File demo offline chỉ minh họa bằng dữ liệu giả và tài khoản demo.

## F. Chạy local
Node.js 22+:

    npm test
    cp .env.example .env.local
    # tự điền các biến trong .env.local, không commit
    npm run dev

Mở http://localhost:8080. Để test kết nối thật local phải có URL Apps Script và secret.

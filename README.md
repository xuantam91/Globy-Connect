# Xiaozhi Dashboard Lite (Serverless: Vercel + Supabase)

Phiên bản rút gọn siêu nhẹ của hệ thống giám sát và cấu hình loa thông minh Xiaozhi.
Hệ thống này được thiết kế để chạy hoàn toàn trên nền tảng **Serverless** (Vercel Frontend & Serverless Functions + Supabase Database) nhằm xử lý lượng tải lớn từ **1500+ thiết bị** với chi phí vận hành $0.

## Tính năng chính
1. **Sync thiết bị siêu tốc**: Sử dụng cơ chế lập trình bất đồng bộ (`asyncio.gather` + `httpx`) gọi song song API Xiaozhi để lấy MAC address & status. Sync 1500 thiết bị mất chưa đầy 10 giây (tránh bị timeout trên Vercel).
2. **Đổ cấu hình hàng loạt**: Chọn nhiều thiết bị trên trang Admin, đổi Prompt AI, ngôn ngữ, giọng đọc và áp dụng xuống loa tức thì qua API.
3. **Quét QR Code đổi cấu hình nhanh**: Cho phép người dùng quét QR trên loa để truy cập trang web di động, lựa chọn chế độ học/chơi (English Mode, Kể chuyện tiếng Việt, Trợ lý song ngữ) và cập nhật cấu hình loa ngay lập tức.
4. **Không lưu trữ lịch sử nặng**: Loại bỏ lưu trữ log chat và download file âm thanh để hệ thống hoạt động nhẹ nhàng nhất.

---

## Hướng dẫn Setup & Chạy Local

### 1. Khởi tạo môi trường
```bash
# Di chuyển vào thư mục dự án
cd Xiaozhi_Dashboard_Lite

# Cài đặt thư viện Frontend
npm install

# Khởi tạo môi trường ảo Python 3.12 và cài đặt Backend dependencies
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r api/requirements.txt
```

### 2. Chạy ứng dụng
Dự án được cấu hình chạy song song cả Frontend và Backend cục bộ:

- **Chạy Backend (FastAPI)**:
  ```bash
  source .venv/bin/activate
  uvicorn api.index:app --host 127.0.0.1 --port 8000 --reload
  ```
  API Health check: `http://127.0.0.1:8000/api/health`

- **Chạy Frontend (Vite + React)** (Mở terminal mới):
  ```bash
  npm run dev
  ```
  Truy cập Dashboard: `http://localhost:5173`

*Lưu ý*: Lần đầu tiên khởi chạy, nếu cơ sở dữ liệu trống, hệ thống sẽ **tự động kích hoạt tài khoản Demo Mock** và sinh ra danh sách 30+ loa ảo để bạn trải nghiệm thử toàn bộ tính năng Đổ cấu hình và quét QR mà không cần token thật.

---

## Cấu hình kết nối Supabase (Khi chạy Production)

1. Tạo một cơ sở dữ liệu PostgreSQL miễn phí trên [Supabase](https://supabase.com/).
2. Tạo file `.env` tại thư mục gốc dự án:
   ```env
   DATABASE_URL="postgresql://postgres:[PASSWORD]@[HOST]:5432/postgres"
   ```
3. Khi khởi chạy, SQLAlchemy sẽ tự động khởi tạo các bảng cần thiết (`devices`, `xiaozhi_accounts`) vào Supabase của bạn.

---

## Hướng dẫn Deploy lên Vercel (1-Click)

Dự án đã được cấu trúc dạng Monorepo chuẩn Vercel (Frontend tại root, Serverless Functions tại thư mục `/api`).

1. Cài đặt Vercel CLI hoặc kết nối Github của bạn với Vercel dashboard.
2. Thêm biến môi trường `DATABASE_URL` (trỏ tới Supabase) trong phần thiết lập Environment Variables trên Vercel.
3. Chạy lệnh:
   ```bash
   vercel --prod
   ```
   Vercel sẽ tự động build frontend React và biên dịch thư mục `/api` thành các Serverless Functions chạy Python.

## Quản lý thứ tự và nhân bản cấu hình AI

- Admin và trang QR cùng gom các biến thể `(Nam)`, `(Nữ)`, `(Male)`, `(Female)` theo tên gốc, nguồn tạo, ngôn ngữ và model. Thứ tự nhóm do admin đặt được dùng chung cho hai trang.
- Cấu hình Admin luôn đứng trước cấu hình đóng góp. Dùng ↑, ↓, ⇈ hoặc chọn vị trí để di chuyển cả nhóm. Cấu hình mới nằm cuối nhóm nguồn tương ứng; thêm biến thể vào nhóm có sẵn giữ vị trí của nhóm.
- Mỗi biến thể có thao tác xem, sửa, mặc định, xóa và **Nhân bản** riêng. Nhân bản điền sẵn form, chỉ tạo bản mới sau khi bấm **Lưu bản sao**; bản gốc và trạng thái mặc định được giữ nguyên.
- Có thể **Chuyển thành Admin** một cấu hình đóng góp để đưa vào danh sách do admin sắp xếp.
- Khi backend khởi chạy, migration bổ sung `presets.source` cho SQLite/PostgreSQL hiện có và phân loại dữ liệu cũ dựa trên tên/mô tả đóng góp. Migration chạy lại không ghi đè nguồn đã gán, prompt hoặc vị trí cũ. Tài khoản database cần quyền thêm cột. Không cần chạy script đồng bộ/xóa dữ liệu.

## Kiểm thử thay đổi preset

```bash
npm test
python3.12 -m unittest discover -s tests -p 'test_*.py' -v
npx playwright install chromium
npm run test:browser
npm run build
```

Backend tests dùng database SQLite tạm và giả lập API thiết bị, không truy cập loa thật. Browser tests dùng Chromium với API fixtures để kiểm tra thao tác ở admin và QR trên màn hình di động; Vite tự chạy ở cổng 5187. Backend tests yêu cầu các thư viện trong `api/requirements.txt` đã được cài cho Python 3.12.

## Tối ưu trang QR

- Các trang Home, Admin và QR được tải riêng. Mở QR không tải mã quản trị hoặc thư viện quét camera.
- QR dùng `/api/presets?view=summary`; prompt và thiết lập âm thanh đầy đủ được lấy từ `/api/presets/{id}/detail` khi mở tùy chỉnh nâng cao. `/api/presets` mặc định vẫn trả đầy đủ cho admin.
- Danh sách rút gọn được cache trong `system_settings` với key `qr_preset_catalog_v1`, dùng chung giữa các instance. Cache được tạo khi cần và cập nhật trong cùng giao dịch với các thao tác tạo, sửa, xóa, nhập, sắp xếp, đặt mặc định, chuyển nguồn hoặc đóng góp từ QR. Nếu chỉnh trực tiếp database ngoài ứng dụng, cần xóa key cache này để lần đọc tiếp theo tạo lại.
- Thông tin loa và danh sách cấu hình vẫn tải song song. Trong lúc chờ, trang hiện màn hình “Đang Tìm Kiếm Thiết Bị…” với hiệu ứng kết nối như giao diện cũ, không dùng skeleton từng vùng. Sau khi hai yêu cầu hoàn tất, giao diện chọn cấu hình hiện ra; lỗi vẫn có nút thử lại. Tùy chỉnh nâng cao dùng thông báo tải gọn trong lúc lấy thiết lập đầy đủ, và chỉ lúc này mới tải danh sách giọng.
- Hai yêu cầu tải thông tin loa và danh sách cấu hình ban đầu chờ tối đa 45 giây mỗi lượt, tự thử lại một lần khi timeout/lỗi mạng hoặc HTTP 502/503/504, với tổng thời gian tối đa 60 giây cho mỗi yêu cầu. Sau 8 giây, màn hình chờ nhắc người dùng giữ trang mở. Các yêu cầu đọc khác giữ timeout 15 giây; tất cả đều hủy khi rời trang. Không tự gửi lại thao tác áp dụng cấu hình lên loa.
- Hiệu ứng chờ tôn trọng cài đặt giảm chuyển động trên thiết bị. API thông tin loa, danh sách và chi tiết dùng `Cache-Control: no-store`; cache dữ liệu rút gọn được quản lý ở backend để tránh trình duyệt hiển thị thứ tự cũ.

## Lọc thiết bị và đổ cấu hình hàng loạt

- Icon lọc nằm bên phải ô tìm kiếm trên tab **Cấu hình loa**. Bộ lọc mặc định ẩn; bấm icon để mở hoặc thu gọn. Khi thu gọn, các điều kiện vẫn được giữ và icon hiển thị số thuộc tính đang lọc.
- Có sáu bộ lọc chọn nhiều giá trị: **Board, Acc, Voice, Model, Ngôn ngữ, Preset**. Các giá trị trong một thuộc tính kết hợp OR, các thuộc tính kết hợp AND cùng ô tìm kiếm. Mỗi danh sách có tìm nhanh và số thiết bị phù hợp. Acc dùng ID để phân biệt tài khoản trùng tên; Voice nhận diện các alias tiếng Việt; Preset dùng chung kết quả nhận diện với cột trong bảng, hỗ trợ cả nhóm Nam/Nữ và từng biến thể.
- Lọc trên toàn bộ danh sách đã tải rồi mới phân trang. Checkbox đầu bảng chọn trang hiện tại; **Chọn toàn bộ N kết quả** chọn tất cả các trang. Đổi điều kiện hoặc nội dung tìm kiếm bỏ lựa chọn cũ; thu gọn bộ lọc và chuyển trang giữ lựa chọn.
- Đổ cấu hình chốt danh sách ID và cấu hình tại thời điểm bấm nút, xử lý mỗi thiết bị bằng một yêu cầu riêng, tối đa hai yêu cầu cùng lúc. Giao diện hiển thị tiến độ và kết quả thực tế, giữ lựa chọn lỗi để admin có thể thử lại; không tự gửi lại các yêu cầu ghi. Giữ trang admin mở đến khi hoàn tất; rời trang sẽ dừng gửi tiếp những thiết bị chưa xử lý.
- Mỗi thông số có checkbox **Thay đổi**, mặc định bỏ chọn và **Giữ nguyên**. Có thể chọn model, ngôn ngữ, giọng, prompt, tốc độ nhận giọng, tốc độ nói, cao độ hoặc Extensions độc lập. Chọn preset chỉ điền giá trị, không tự chọn checkbox. **Chọn tất cả thông số** dùng khi muốn áp dụng đủ tám mục; **Bỏ chọn tất cả thông số** trở về giữ nguyên. Cao độ `0`, Extensions `[]` và prompt rỗng là các giá trị thay đổi có chủ ý, không bị thay bằng mặc định.
- Admin gửi `PATCH /api/devices/config` với `{device_ids: [id], changes: {...}}`; backend đọc cấu hình cloud mới nhất của từng loa, ghép đúng các trường đã chọn rồi gửi. Các mục còn lại, bộ nhớ và knowledge bases giữ theo từng loa; đọc lỗi hoặc thiếu dữ liệu cần giữ nguyên thì không gửi thay đổi. API POST đầy đủ cũ vẫn tương thích với các luồng khác. Không tự đổi giọng khi chỉ chọn ngôn ngữ.
- Với tài khoản thật, cấu hình trong database chỉ được lưu sau khi Xiaozhi xác nhận thành công. Thiết bị demo dùng tài khoản `mock` cập nhật cục bộ; thiết bị thiếu tài khoản hoạt động báo lỗi thay vì báo thành công giả.

## Tải danh sách admin

- Admin dùng `/api/devices?view=summary`, chỉ trả dữ liệu bảng/bộ lọc và `presetInfo`; không tải prompt và cấu hình âm thanh đầy đủ của toàn bộ loa. Khi chọn một loa, form mới đọc `/api/devices/{id}/detail`. Lần mở trang chỉ tải danh sách loa và preset summary; các tab tài khoản/cài đặt, giọng nói và preset đầy đủ tải khi dùng.
- Hiện vòng quay **Đang tải danh sách thiết bị…**, nhắc sau 8 giây nếu kết nối chậm, có thông báo lỗi và thử lại riêng. Không hiển thị nhầm danh sách rỗng trong lúc chờ. Khi làm mới giữ bảng cũ, khóa áp dụng cấu hình đến khi danh sách đã cập nhật thành công. Các yêu cầu danh sách dùng cùng giới hạn chờ 45 giây/lượt, tối đa 60 giây và một lần thử lại như QR.
- Nhận diện preset cho bảng dùng index `admin_preset_match_index_v1` trong `system_settings`, cập nhật cùng giao dịch thay đổi preset. Nếu sửa trực tiếp database, xóa cả key này và `qr_preset_catalog_v1`. Danh sách loa không cache ở trình duyệt; lọc và chọn toàn bộ vẫn áp dụng cho toàn bộ dataset.
- Khởi tạo schema dùng marker `lite_schema_version`; sau lần nâng cấp chỉ đọc marker khi cold start, không chạy lại reflection/create-table/seed hoặc ghi đè ASR `normal` thành `slow`. Tăng phiên bản marker trong `api/app/database_setup.py` khi có migration mới. Header `Server-Timing` của summary giúp đo riêng thời gian đọc DB/chuẩn bị dữ liệu.

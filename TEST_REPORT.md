# Báo cáo kiểm thử

## Đã thực hiện

- Emscripten 7.0.5 biên dịch C++17 thành WASM bằng `npm run build:wasm`.
- CMake và Ninja cấu hình, build thành công cả native lẫn WASM. `ctest` chạy thành công bài kiểm thử engine native.
- `npm test` kiểm tra LRC/JSON, dữ liệu lời đi kèm, onset và cooldown, đề xuất cao trào, lịch sự kiện, dữ liệu đỉnh WASM và JavaScript.
- Edge headless kiểm tra WebGL 2/WASM, chọn WAV và LRC thử, phát âm thanh, hiển thị câu hát và HAPPY NEW YEAR, pause/resume, tua, replay, quay về thiết lập và bố cục mobile.
- Edge cũng được chạy với WebGL và WASM bị vô hiệu hóa để kiểm tra Canvas 2D và JavaScript dự phòng.
- Edge đã nạp file M4A từ link mặc định, kiểm tra chuyển câu LRC khi tua và mô phỏng chặn autoplay có tiếng. Màn trình diễn vẫn vào thẳng bầu trời và chạy lyrics.
- Kiểm tra console trong lượt smoke test cuối không ghi nhận lỗi nghiêm trọng.

## Giới hạn

- Mốc lời được ước lượng từ nhận dạng tiếng Nhật và nhịp nhạc, đặc biệt ở phần outro. Chưa xác nhận từng câu bằng nghe thủ công. Trình duyệt có thể chặn autoplay và yêu cầu một lần chạm để bật âm thanh.
- Trình duyệt headless dùng SwiftShader ghi nhận trung vị khoảng 67–100 ms giữa các khung hình ở 1440×900 trong các lượt thử. Chưa đo 60 FPS trên GPU phần cứng.
- Chưa kiểm thử trên thiết bị di động vật lý, Safari hoặc Firefox. Bố cục mobile được kiểm tra bằng giả lập viewport trong Edge.
- Ảnh chụp smoke test nằm trong `build/browser-test/` và được tạo lại khi chạy script.

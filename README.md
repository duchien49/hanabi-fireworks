# Hanabi — Cinematic Fireworks

Trải nghiệm pháo hoa toàn màn hình, dựng bằng C++17/WebAssembly và WebGL 2. Nhạc và lời được chọn từ máy người dùng. Ứng dụng xử lý các file này trong trình duyệt, không gửi chúng lên máy chủ.

## Chạy ngay

Yêu cầu Node.js 22 trở lên. Bản WASM đã được biên dịch và nằm trong `public/wasm/`. Không cần cài thư viện npm.

```powershell
npm run start
```

Mở [http://127.0.0.1:5173](http://127.0.0.1:5173). Có thể đổi cổng bằng biến môi trường `PORT`. Máy chủ chỉ lắng nghe trên localhost. Hãy chạy qua HTTP để trình duyệt tải module và WASM.

1. Chọn **Music track** và mở file MP3 hoặc WAV Uchiage Hanabi trên máy.
2. Chọn **Lyrics** nếu có file LRC hoặc JSON. Có thể bỏ qua.
3. Mở **Show settings** để kiểm tra hoặc nhập giây xuất hiện HAPPY NEW YEAR.
4. Nhấn **START EXPERIENCE**. Di chuyển chuột hoặc chạm màn hình để hiện điều khiển. Chạm vào bầu trời để bắn thêm pháo hoa. Nút × đưa về màn hình thiết lập.

Nếu chưa chọn nhạc, chương trình chạy màn trình diễn im lặng dài 60 giây để thử đồ họa. Chế độ này dùng các cue được biên soạn sẵn và hiển thị **SILENT DEMO**. Phân tích âm thanh chỉ hoạt động khi có file được phát.

## Lời bài hát

LRC hỗ trợ nhiều timestamp trên một dòng, phần giây thập phân và thẻ `[offset:200]` tính bằng mili giây. Ví dụ minh họa dưới đây chỉ chứa placeholder.

```text
[00:00.00] [Placeholder — replace with your first line]
[00:05.00] [Placeholder — replace with your next line]
```

JSON nhận `{"lyrics":[{"time":0,"text":"[Placeholder]"}]}` hoặc một mảng các đối tượng cùng cấu trúc. `time` là số giây từ đầu bài. Có mẫu tại `assets/lyrics/placeholder.json`. Ứng dụng sắp xếp các dòng theo thời gian và hiển thị câu hiện tại cùng câu tiếp theo. Không có lời bài hát có bản quyền đi kèm.

## Thời điểm HAPPY NEW YEAR

Chỉnh `config/experience.json` để đặt `newYearEvent.enabled`, `triggerTime`, `duration` và `buildUp` theo giây. `triggerTime: null` cho phép chương trình đề xuất thời điểm dựa trên năng lượng trung bình của file được chọn trong phần cuối bài. Đây là ước lượng, người dùng nên nghe lại và điều chỉnh trong **Show settings**. Giá trị nhập trên giao diện được ưu tiên hơn cấu hình. Chưa có file Uchiage Hanabi để xác minh một mốc cụ thể.

Sự kiện có giai đoạn chuẩn bị, xuất hiện chữ và các loạt pháo hoa phía sau. Sau khi nhạc kết thúc, hạt còn lại tiếp tục tắt dần. Khi tua hoặc phát lại, lịch sự kiện được tính theo thời gian phát hiện tại.

## Build WASM

Cài Emscripten SDK và kích hoạt môi trường theo hướng dẫn của [Emscripten](https://emscripten.org/docs/getting_started/downloads.html). Sau khi `em++` có trong PATH:

```sh
npm run build:wasm
```

Lệnh tạo `public/wasm/engine.mjs` và `public/wasm/engine.wasm`. Có thể đặt biến `EMXX` để chọn compiler. Trên máy phát triển này, SDK được cài cục bộ ở `.tools/emsdk` và script tự nhận diện Python cùng compiler của SDK. Thư mục `.tools` được bỏ qua trong Git.

### Build bằng CMake

Cần CMake 3.20+, Ninja và môi trường Emscripten đã kích hoạt.

```sh
emcmake cmake -S . -B build/wasm -G Ninja
cmake --build build/wasm
```

Để build và kiểm thử C++ native với compiler C++17:

```sh
cmake -S . -B build/native
cmake --build build/native
ctest --test-dir build/native --output-on-failure
```

## Kiểm thử

```sh
npm test
```

Kiểm thử trình duyệt tự động dùng Edge/Chromium đã cài, hỗ trợ đặt đường dẫn bằng `EDGE_PATH`. Script mở trình duyệt headless và máy chủ localhost riêng.

```powershell
node tests/browser-smoke.mjs
```

Ảnh kiểm thử được lưu trong `build/browser-test/`. Xem [báo cáo kiểm thử](TEST_REPORT.md) để biết phạm vi đã xác minh và giới hạn.

## Cấu trúc

| Đường dẫn | Chức năng |
| --- | --- |
| `src/cpp/engine.cpp` | Hạt, vật lý, pháo hoa, giới hạn bộ nhớ và API WASM |
| `src/js/engine.js` | Nạp WASM và engine JavaScript dự phòng |
| `src/js/renderer.js` | WebGL 2, glow, vệt sáng, bloom và Canvas 2D dự phòng |
| `src/js/audio.js` | Web Audio, FFT, RMS, onset và phân tích file |
| `src/js/choreography.js` | Điều phối theo nhịp và giai đoạn cao trào |
| `src/js/lyrics.js` | Đọc LRC/JSON và tìm câu theo thời gian |
| `src/js/app.js` | Vòng lặp, giao diện, phát nhạc và tương tác |
| `src/css/style.css` | Giao diện responsive và hiệu ứng chữ |
| `config/experience.json` | Cấu hình cao trào |
| `public/wasm/` | Bản biên dịch để chạy ngay |

Engine sử dụng tọa độ theo chiều cao màn hình và bộ đệm giới hạn. WebGL nhận một vùng dữ liệu liên tục mỗi khung hình. Độ phân giải và số hạt được điều chỉnh theo thời gian khung hình. Khi WebGL hoặc WASM không khả dụng, ứng dụng chuyển sang Canvas 2D hoặc engine JavaScript tương ứng.

# DACN2 — Bottle & Can Counter (YOLOv8 + ByteTrack)

Hệ thống đếm chai/lôn gồm 2 phần:

- **`yolo_server/`** — Server FastAPI chạy YOLOv8 + ByteTrack (chạy trên máy tính).
- **`mobile_app/`** — App Expo (React Native) để camera, upload video và xem thống kê.

## Cấu trúc thư mục

```
DACN2/
├── yolo_server/          # Server FastAPI (YOLOv8 + ByteTrack)
│   ├── server.py         # Toàn bộ code server
│   ├── .venv/            # Môi trường ảo Python (đã cài sẵn dependencies)
│   └── outputs/          # Video kết quả sau khi xử lý
├── mobile_app/           # App mobile (Expo + React Native)
├── best (2).pt           # Model YOLO mặc định server load
└── best (1).pt           # Model dự phòng
```

## 1. Chạy YOLO Server

### Bật tăng tốc NVIDIA GPU (RTX/CUDA)

Trong PowerShell tại thư mục `yolo_server`, cài PyTorch có CUDA vào venv:

```powershell
.\.venv\Scripts\python.exe -m pip install --upgrade --force-reinstall torch torchvision --index-url https://download.pytorch.org/whl/cu128
```

> Bản CUDA cần nhiều GB dung lượng trống. Nếu ổ chứa `.venv` không đủ, chuyển project/venv sang ổ còn dung lượng trước khi cài.

Kiểm tra CUDA đã được nhận diện:

```powershell
.\.venv\Scripts\python.exe -c "import torch; print(torch.cuda.is_available()); print(torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'CUDA unavailable')"
```

Server tự chọn GPU 0 khi CUDA khả dụng, nếu không thì tự chạy CPU. Endpoint `/health` trả về tên thiết bị đang dùng. Driver NVIDIA được cài sẵn; không cần cài riêng CUDA Toolkit.

Mở **PowerShell**, chạy một trong các cách sau:

### Cách 1 — Dùng trực tiếp python của venv (khuyến nghị)

```powershell
cd "C:\Users\CHINH\OneDrive\Tài liệu\DACN2\yolo_server"
.\.venv\Scripts\python.exe server.py
```

### Cách 2 — Kích hoạt venv rồi chạy

```powershell
cd "C:\Users\CHINH\OneDrive\Tài liệu\DACN2\yolo_server"
.\.venv\Scripts\Activate.ps1
python server.py
```

> Nếu PowerShell báo lỗi ExecutionPolicy khi activate, chạy:
> `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` rồi activate lại,
> hoặc dùng Cách 1 (không cần activate).

### Cách 3 — Chạy qua uvicorn (auto-reload khi sửa code, tiện khi dev)

```powershell
cd "C:\Users\CHINH\OneDrive\Tài liệu\DACN2\yolo_server"
.\.venv\Scripts\uvicorn.exe server:app --host 0.0.0.0 --port 8000 --reload
```

### Đổi model (tùy chọn)

Mặc định server load `best (2).pt` ở thư mục gốc. Muốn dùng model khác:

```powershell
$env:YOLO_MODEL_PATH = "C:\Users\CHINH\OneDrive\Tài liệu\DACN2\best (1).pt"
.\.venv\Scripts\python.exe server.py
```

### Kiểm tra server đã chạy

- Swagger docs: http://localhost:8000/docs
- Health check: http://localhost:8000/health

## 2. Các API của server

| Method | Endpoint | Chức năng |
|---|---|---|
| GET | `/health` | Kiểm tra server, trả về tên model + danh sách class |
| POST | `/predict` | Dự đoán trên 1 ảnh (JSON `image_base64`) |
| POST | `/predict_video` | Upload video → đếm bằng YOLO local + ByteTrack, trả video đã vẽ |
| POST | `/predict_video_roboflow` | Upload video → phát hiện bằng Roboflow Serverless API + ByteTrack |
| GET | `/outputs/<file>` | Xem/tải video kết quả |

Tham số form chung của 2 endpoint video: `conf`, `direction` (`left_to_right` | `right_to_left` | `top_to_bottom` | `bottom_to_top`), `line_ratio` (vị trí đường đếm 0–1).

## 3. Chạy App Mobile (Expo)

Mở **PowerShell thứ hai**:

```powershell
cd "C:\Users\CHINH\OneDrive\Tài liệu\DACN2\mobile_app"
npm install        # chỉ cần lần đầu
npm start
```

Sau đó:

- Quét mã QR bằng app **Expo Go** trên điện thoại, hoặc
- Bấm `a` để mở Android Emulator, `w` để mở trình duyệt web.

### Kết nối app với server

1. Điện thoại và máy tính phải **cùng Wi-Fi/LAN**.
2. Tìm IP máy tính: `ipconfig` → xem dòng *IPv4 Address* (ví dụ `192.168.0.107`).
3. Mở app → tab **Cài đặt** → đặt *Server URL* thành:
   ```
   http://<IP-máy-tính>:8000/predict
   ```

## 4. Xử lý sự cố thường gặp

| Lỗi | Cách xử lý |
|---|---|
| PowerShell chặn `Activate.ps1` | Dùng Cách 1, hoặc `Set-ExecutionPolicy -Scope Process Bypass` |
| Điện thoại không gọi được server | Kiểm tra cùng Wi-Fi, tắt tường lửa tạm thời, dùng đúng IP LAN (không dùng `localhost`) |
| IP máy tính đổi sau khi khởi động lại | Cập nhật lại Server URL trong tab Cài đặt của app |
| Port 8000 bị chiếm | Đổi port: `uvicorn server:app --port 8001` (nhớ đổi URL trong app) |
| Model load lỗi / sai đường dẫn | Đặt biến môi trường `YOLO_MODEL_PATH` tới file `.pt` đúng |
| Lỗi `[libopenh264]` khi ghi video / video mp4 không phát được | opencv-python cần DLL OpenH264 của Cisco để ghi H.264; server tự tải về `%LOCALAPPDATA%\opencv\openh264-2.7.0-win64.dll` ở lần chạy đầu và tự preload. Chỉ thấy lỗi này nếu tải DLL thất bại (mất mạng) — server sẽ ghi `mp4v` thay thế |

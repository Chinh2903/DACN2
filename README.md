# DACN2 — Hệ thống đếm chai/lon (YOLOv8 + ByteTrack)

Đồ án đếm chai nhựa và lon nước trên băng chuyền bằng thị giác máy tính, gồm 2 phần:

- **`yolo_server/`** — Server FastAPI chạy YOLOv8 + ByteTrack (chạy trên máy tính có GPU/CPU).
- **`mobile_app/`** — App Expo (React Native) dùng camera điện thoại để quét trực tiếp, upload video và xem thống kê.

## Yêu cầu môi trường

| Thành phần | Phiên bản đã kiểm thử |
|---|---|
| Python | 3.11.9 |
| Node.js | 20+ (khuyến nghị LTS) |
| GPU (tùy chọn) | NVIDIA RTX 3050 + driver mới, PyTorch CUDA 12.8 |
| Điện thoại | Expo Go (Android/iOS) hoặc Android Emulator |

## Cấu trúc thư mục

```
DACN2/
├── yolo_server/
│   ├── server.py         # Toàn bộ code server (FastAPI + YOLOv8 + ByteTrack)
│   └── outputs/          # Video kết quả sau khi xử lý (tự tạo)
├── mobile_app/           # App Expo + React Native
│   └── src/
│       ├── screens/      # Monitor, Upload, Analytics, Social, Chat, Settings, Auth
│       └── services/     # detectionService, authService, socialService
├── diagram/              # Sơ đồ kiến trúc, UML, ER
├── best (3).pt           # Model YOLOv8 đã train (22 MB)
└── Train_YOLOv8_DeepSORT_Bottle_Can (3).ipynb   # Notebook huấn luyện
```

> Các thư mục dataset (`dataset_bottle/`, `dataset_can/`, `bottle_can_merged/`) và `.venv/`, `node_modules/` **không được đưa lên Git** (quá lớn). Xem `.gitignore`.

## 1. Clone repo

```bash
git clone https://github.com/Chinh2903/DACN2.git
cd DACN2
```

## 2. Setup YOLO Server

### 2.1. Tạo môi trường ảo

```powershell
cd yolo_server
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

> Nếu PowerShell chặn `Activate.ps1`, chạy `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` rồi activate lại.

### 2.2. Cài PyTorch

**Có GPU NVIDIA (khuyến nghị):**

```powershell
pip install torch torchvision --index-url https://download.pytorch.org/whl/cu128
```

**Chỉ dùng CPU:**

```powershell
pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
```

Kiểm tra CUDA đã nhận:

```powershell
python -c "import torch; print(torch.cuda.is_available()); print(torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'CPU only')"
```

### 2.3. Cài các dependency còn lại

```powershell
pip install fastapi uvicorn[standard] python-multipart ultralytics opencv-python pillow numpy
```

> Phiên bản đã kiểm thử: `fastapi==0.168.1`, `uvicorn==0.57.0`, `ultralytics==8.4.239`, `opencv-python==5.1.0.95`, `pillow==13.0.0`, `numpy==2.4.6`, `torch==2.11.0+cu128`.

### 2.4. Chạy server

```powershell
cd yolo_server
.\.venv\Scripts\python.exe server.py
```

Hoặc chạy với auto-reload khi dev:

```powershell
.\.venv\Scripts\uvicorn.exe server:app --host 0.0.0.0 --port 8000 --reload
```

Lần chạy đầu server tự tải DLL OpenH264 (~1 MB) về `%LOCALAPPDATA%\opencv\` để ghi video H.264, và warmup GPU (1–2 giây). Nếu không có mạng, server fallback sang codec `mp4v`.

### 2.5. Kiểm tra

- Swagger docs: http://localhost:8000/docs
- Health check: http://localhost:8000/health

### 2.6. Cấu hình (biến môi trường)

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `YOLO_MODEL_PATH` | `<repo>/best (3).pt` | Đường dẫn file model `.pt` |
| `YOLO_IMGSZ` | `640` | Kích thước input khi inference (giảm xuống 512/416 để nhanh hơn, đổi lại giảm độ chính xác vật nhỏ) |

```powershell
$env:YOLO_MODEL_PATH = "D:\models\best.pt"
$env:YOLO_IMGSZ = "512"
.\.venv\Scripts\python.exe server.py
```

## 3. Setup App Mobile

```powershell
cd mobile_app
npm install
npm start
```

Sau đó:

- Quét mã QR bằng app **Expo Go** trên điện thoại, hoặc
- Bấm `a` để mở Android Emulator, `w` để mở trên trình duyệt.

### 3.1. Trỏ app vào server

1. Điện thoại và máy tính phải **cùng một Wi-Fi/LAN**.
2. Lấy IP LAN của máy tính: `ipconfig` → dòng *IPv4 Address* (ví dụ `192.168.0.107`).
3. Mở app → tab **Cài đặt** → nhập:
   ```
   http://<IP-máy-tính>:8000/predict
   ```
4. Chọn chế độ **Server** (YOLOv8 local) hoặc **Roboflow** (cloud API, cần API key riêng).

> Không dùng `localhost` trên điện thoại — `localhost` trỏ về chính điện thoại.

### 3.2. Tính năng cộng đồng (lưu offline trên máy)

App có thêm 2 tab **Cộng đồng** và **Tin nhắn**. Toàn bộ dữ liệu lưu cục bộ bằng file JSON (`expo-file-system` trên mobile, `localStorage` trên web) — **không cần backend**.

| Tính năng | Cách dùng |
|---|---|
| Bảng tin + đăng bài | Tab **Cộng đồng** → nút *Đăng bài*. Bài có thể đính kèm số liệu chai/lon |
| Like / bình luận | Nút tim và *Bình luận* dưới mỗi bài |
| Follow + hồ sơ | Bấm vào tên/avatar để mở hồ sơ, xem bài đăng và theo dõi |
| Chat 1-1 | Tab **Tin nhắn** → chọn thành viên, hoặc nút *Nhắn tin* trong hồ sơ |
| Chia sẻ kết quả | Tab **Thống kê** → nút *Chia sẻ* để đăng kèm số liệu hiện tại |

Để thử nhiều người dùng trên cùng một máy: đăng xuất rồi đăng ký tài khoản mới — các tài khoản chia sẻ chung dữ liệu cục bộ.

> Dữ liệu **không đồng bộ giữa các điện thoại**. Muốn chat/feed thật giữa nhiều máy cần thay lớp `src/services/socialService.ts` bằng backend API (chỉ cần giữ nguyên chữ ký hàm).

## 4. API của server

| Method | Endpoint | Chức năng |
|---|---|---|
| GET | `/health` | Kiểm tra server, trả về model + danh sách class + thiết bị |
| POST | `/predict` | Dự đoán 1 ảnh (JSON: `image_base64`, `conf`, `iou`, `imgsz`) |
| POST | `/predict_video` | Upload video → YOLO local + ByteTrack, trả video đã vẽ + số đếm |
| POST | `/predict_video_roboflow` | Upload video → Roboflow Serverless API + ByteTrack |
| GET | `/outputs/<file>` | Xem/tải video kết quả |

Tham số form của 2 endpoint video: `conf` (0–1), `direction` (`left_to_right` | `right_to_left` | `top_to_bottom` | `bottom_to_top`), `line_ratio` (vị trí đường đếm, 0–1).

## 5. Xử lý sự cố

| Lỗi | Cách xử lý |
|---|---|
| `FileNotFoundError: Không tìm thấy model` | Đặt `YOLO_MODEL_PATH` tới file `.pt`, hoặc tải `best (3).pt` về thư mục gốc repo |
| PowerShell chặn `Activate.ps1` | `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` |
| Điện thoại không gọi được server | Kiểm tra cùng Wi-Fi, tắt tường lửa Windows tạm thời, dùng đúng IP LAN |
| IP máy tính đổi sau khi restart | Cập nhật lại Server URL trong tab Cài đặt |
| Port 8000 bị chiếm | `uvicorn server:app --port 8001` (nhớ đổi URL trong app) |
| Request đầu tiên chậm bất thường (chục giây) | Nguyên nhân là `torch.backends.cudnn.benchmark = True` — phải để `False` (đã set sẵn trong code) |
| `[libopenh264]` khi ghi video | Server tự tải DLL; nếu tải thất bại do mất mạng, video ghi bằng `mp4v` thay thế |
| `CUDA out of memory` | Giảm `YOLO_IMGSZ` (vd 512), hoặc đóng ứng dụng khác đang dùng GPU |
| Bảng tin/Tin nhắn trống trơn | Dữ liệu xã hội lưu cục bộ theo máy; đăng ký thêm tài khoản để có người tương tác |

## 6. Huấn luyện lại model

Notebook `Train_YOLOv8_DeepSORT_Bottle_Can (3).ipynb` chứa pipeline train YOLOv8 trên dataset chai/lon. Dataset không có trong repo — cần tự chuẩn bị theo cấu trúc YOLO:

```
dataset/
├── train/images, train/labels
├── valid/images, valid/labels
└── data.yaml
```

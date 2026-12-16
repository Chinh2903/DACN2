import base64
import bz2
import ctypes
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
import io
import json
import os
import tempfile
import urllib.parse
import urllib.request
import uuid

OPENH264_URL = "https://ciscobinary.openh264.org/openh264-2.7.0-win64.dll.bz2"
OPENH264_DIR = os.path.join(
    os.environ.get("LOCALAPPDATA") or tempfile.gettempdir(), "opencv"
)
OPENH264_DLL = os.path.join(OPENH264_DIR, "openh264-2.7.0-win64.dll")


def ensure_openh264():
    if not os.path.isfile(OPENH264_DLL):
        try:
            os.makedirs(OPENH264_DIR, exist_ok=True)
            req = urllib.request.Request(
                OPENH264_URL, headers={"User-Agent": "Mozilla/5.0"}
            )
            with urllib.request.urlopen(req, timeout=60) as resp:
                raw = resp.read()
            with open(OPENH264_DLL + ".bz2", "wb") as f:
                f.write(raw)
            with open(OPENH264_DLL + ".bz2", "rb") as f:
                data = bz2.decompress(f.read())
            with open(OPENH264_DLL, "wb") as f:
                f.write(data)
            os.remove(OPENH264_DLL + ".bz2")
            print(f"[openh264] installed: {OPENH264_DLL}")
        except Exception as exc:
            print(f"[openh264] download failed ({exc}); mp4v fallback")
            return
    try:
        ctypes.WinDLL(OPENH264_DLL)
        ctypes.windll.kernel32.SetEnvironmentVariableW(
            "OPENH264_LIBRARY", OPENH264_DLL
        )
        print(f"[openh264] preloaded: {OPENH264_DLL}")
    except OSError as exc:
        print(f"[openh264] load failed ({exc}); mp4v fallback")


ensure_openh264()

import cv2
import numpy as np
import torch
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from PIL import Image
from pydantic import BaseModel
from ultralytics import YOLO
from ultralytics.trackers.byte_tracker import BYTETracker
from ultralytics.utils import YAML, IterableSimpleNamespace
from ultralytics.utils.checks import check_yaml

HAS_CUDA = torch.cuda.is_available()
DEVICE = "0" if HAS_CUDA else "cpu"
MODEL_DEVICE = "cuda:0" if HAS_CUDA else "cpu"
DEVICE_NAME = torch.cuda.get_device_name(0) if HAS_CUDA else "CPU"
INFER_IMGSZ = int(os.environ.get("YOLO_IMGSZ", "640"))
if HAS_CUDA:
    torch.backends.cudnn.benchmark = False
    torch.backends.cuda.matmul.allow_tf32 = True
    torch.backends.cudnn.allow_tf32 = True
print(f"[inference] device={DEVICE} ({DEVICE_NAME}) imgsz={INFER_IMGSZ}")

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_MODEL = os.path.join(REPO_ROOT, "best (3).pt")
MODEL_PATH = os.environ.get("YOLO_MODEL_PATH", DEFAULT_MODEL)
if not os.path.isfile(MODEL_PATH):
    raise FileNotFoundError(
        f"Không tìm thấy model tại: {MODEL_PATH}\n"
        "Đặt biến môi trường YOLO_MODEL_PATH tới file .pt của bạn."
    )
OUTPUT_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "outputs")
os.makedirs(OUTPUT_DIR, exist_ok=True)

app = FastAPI(title="YOLOv8 & Roboflow ByteTrack Bottle/Can Server")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.mount("/outputs", StaticFiles(directory=OUTPUT_DIR), name="outputs")

model = YOLO(MODEL_PATH)
model.to(MODEL_DEVICE)

try:
    model.predict(
        np.zeros((INFER_IMGSZ, INFER_IMGSZ, 3), dtype=np.uint8),
        imgsz=INFER_IMGSZ,
        device=DEVICE,
        verbose=False,
    )
    if HAS_CUDA:
        torch.cuda.synchronize()
    print("[inference] warmup done")
except Exception as exc:
    print(f"[inference] warmup skipped: {exc}")


class _NumpyDetections:
    """Minimal detections container compatible with Ultralytics BYTETracker.update()."""

    def __init__(self, xywh: np.ndarray, conf: np.ndarray, cls: np.ndarray):
        self.xywh = xywh
        self.conf = conf
        self.cls = cls

    def __len__(self) -> int:
        return len(self.conf)

    def __getitem__(self, mask) -> "_NumpyDetections":
        return _NumpyDetections(self.xywh[mask], self.conf[mask], self.cls[mask])


def normalize_roboflow_class(raw_name: str) -> str | None:
    lower = (raw_name or "").strip().lower()
    if not lower or "other" in lower or lower in ("background", "unknown", "none"):
        return None
    if "can" in lower or "tin" in lower or "lon" in lower or lower == "1":
        return "can"
    if (
        "bottle" in lower
        or "plastic" in lower
        or "pet" in lower
        or "chai" in lower
        or lower == "0"
    ):
        return "bottle"
    return "bottle"


def _extract_workflow_preds(first_out: dict, fallback_w: int, fallback_h: int):
    if not isinstance(first_out, dict):
        return [], fallback_w, fallback_h

    tracked = first_out.get("tracked_detections")
    if isinstance(tracked, dict) and isinstance(tracked.get("predictions"), list) and len(tracked["predictions"]) > 0:
        img_meta = tracked.get("image") or first_out.get("predictions", {}).get("image") or {}
        return (
            tracked["predictions"],
            img_meta.get("width") or fallback_w,
            img_meta.get("height") or fallback_h,
        )

    direct = first_out.get("predictions", first_out)
    if isinstance(direct, list):
        return direct, fallback_w, fallback_h
    if isinstance(direct, dict) and isinstance(direct.get("predictions"), list):
        img_meta = direct.get("image") or {}
        return (
            direct["predictions"],
            img_meta.get("width") or fallback_w,
            img_meta.get("height") or fallback_h,
        )

    for val in first_out.values():
        if isinstance(val, dict) and isinstance(val.get("predictions"), list) and len(val["predictions"]) > 0:
            img_meta = val.get("image") or {}
            return (
                val["predictions"],
                img_meta.get("width") or fallback_w,
                img_meta.get("height") or fallback_h,
            )
    return [], fallback_w, fallback_h


def encode_frame_for_roboflow(
    frame_bgr: np.ndarray, orig_w: int, orig_h: int
) -> tuple[str, int, int]:
    max_dim = max(orig_w, orig_h)
    if max_dim > 640:
        scale = 640.0 / max_dim
        send_w = max(1, int(round(orig_w * scale)))
        send_h = max(1, int(round(orig_h * scale)))
        resized = cv2.resize(frame_bgr, (send_w, send_h), interpolation=cv2.INTER_AREA)
    else:
        send_w, send_h = orig_w, orig_h
        resized = frame_bgr

    ok, buf = cv2.imencode(".jpg", resized, [int(cv2.IMWRITE_JPEG_QUALITY), 72])
    if not ok:
        return "", send_w, send_h
    return base64.b64encode(buf.tobytes()).decode("ascii"), send_w, send_h


def infer_roboflow_b64(
    b64_str: str,
    send_w: int,
    send_h: int,
    orig_w: int,
    orig_h: int,
    api_key: str,
    workspace: str,
    workflow_id: str,
    model_id: str,
    low_conf: float = 0.12,
) -> _NumpyDetections:
    """Send pre-encoded JPEG base64 frame to Roboflow Serverless v2 API."""
    if not b64_str:
        return _NumpyDetections(
            np.zeros((0, 4), dtype=np.float32),
            np.zeros((0,), dtype=np.float32),
            np.zeros((0,), dtype=np.float32),
        )

    if workspace and workflow_id:
        url = (
            f"https://serverless.roboflow.com/"
            f"{urllib.parse.quote(workspace, safe='')}/workflows/"
            f"{urllib.parse.quote(workflow_id, safe='')}"
        )
        payload = json.dumps(
            {
                "api_key": api_key,
                "inputs": {"image": {"type": "base64", "value": b64_str}},
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=25) as resp:
            data = json.loads(resp.read().decode("utf-8"))

        outputs = data.get("outputs")
        first_out = outputs[0] if isinstance(outputs, list) and outputs else data
        preds, rw, rh = _extract_workflow_preds(first_out, send_w, send_h)
    else:
        clean_path = "/".join(
            urllib.parse.quote(seg, safe="")
            for seg in model_id.strip("/").split("/")
            if seg
        )
        conf_pct = max(5, int(round(low_conf * 100)))
        url = (
            f"https://serverless.roboflow.com/{clean_path}"
            f"?api_key={urllib.parse.quote(api_key, safe='')}&confidence={conf_pct}"
        )
        req = urllib.request.Request(
            url,
            data=b64_str.encode("ascii"),
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=25) as resp:
            data = json.loads(resp.read().decode("utf-8"))

        img_meta = data.get("image") or {}
        rw = img_meta.get("width") or send_w
        rh = img_meta.get("height") or send_h
        preds = data.get("predictions") if isinstance(data.get("predictions"), list) else []

    sx = orig_w / float(rw or send_w)
    sy = orig_h / float(rh or send_h)

    xywh_list = []
    conf_list = []
    cls_list = []

    for p in preds:
        cf = float(p.get("confidence", 0.0))
        if cf < low_conf:
            continue
        raw_cls = str(p.get("class") or p.get("class_name") or p.get("label") or "")
        norm = normalize_roboflow_class(raw_cls)
        if norm is None:
            continue

        cx = float(p.get("x", 0.0)) * sx
        cy = float(p.get("y", 0.0)) * sy
        bw = float(p.get("width", 0.0)) * sx
        bh = float(p.get("height", 0.0)) * sy
        if bw <= 1 or bh <= 1:
            continue

        cls_id = 1.0 if norm == "can" else 0.0
        xywh_list.append([cx, cy, bw, bh])
        conf_list.append(cf)
        cls_list.append(cls_id)

    if not xywh_list:
        return _NumpyDetections(
            np.zeros((0, 4), dtype=np.float32),
            np.zeros((0,), dtype=np.float32),
            np.zeros((0,), dtype=np.float32),
        )

    return _NumpyDetections(
        np.array(xywh_list, dtype=np.float32),
        np.array(conf_list, dtype=np.float32),
        np.array(cls_list, dtype=np.float32),
    )


class PredictRequest(BaseModel):
    image_base64: str
    conf: float = 0.35
    iou: float = 0.55
    imgsz: int = INFER_IMGSZ


@app.get("/health")
def health():
    return {
        "status": "ok",
        "model": os.path.basename(MODEL_PATH),
        "names": model.names,
        "device": DEVICE_NAME,
        "roboflow_bytetrack": True,
    }


@app.post("/predict")
def predict(req: PredictRequest):
    try:
        raw = req.image_base64
        if "," in raw:
            raw = raw.split(",", 1)[1]
        img_bytes = base64.b64decode(raw)
        pil_img = Image.open(io.BytesIO(img_bytes)).convert("RGB")
        w, h = pil_img.size
        img_np = np.array(pil_img)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Invalid image: {exc}")

    results = model.predict(
        img_np,
        conf=req.conf,
        iou=req.iou,
        imgsz=req.imgsz or INFER_IMGSZ,
        device=DEVICE,
        verbose=False,
    )[0]

    predictions = []
    for idx, box in enumerate(results.boxes):
        x1, y1, x2, y2 = box.xyxy[0].tolist()
        conf = float(box.conf[0])
        cls_id = int(box.cls[0])
        cls_name = str(model.names.get(cls_id, cls_id))
        predictions.append(
            {
                "track_id": idx + 1,
                "class": cls_name,
                "confidence": round(conf, 4),
                "x": max(0.0, x1 / w),
                "y": max(0.0, y1 / h),
                "width": min(1.0, (x2 - x1) / w),
                "height": min(1.0, (y2 - y1) / h),
            }
        )

    return {"predictions": predictions, "image": {"width": w, "height": h}}


@app.post("/predict_video")
async def predict_video(
    file: UploadFile = File(...),
    conf: float = Form(0.30),
    iou: float = Form(0.55),
    direction: str = Form("left_to_right"),
    line_ratio: float = Form(0.55),
):
    ext = os.path.splitext(file.filename or "video.mp4")[1] or ".mp4"
    tmp_in = os.path.join(tempfile.gettempdir(), f"in_{uuid.uuid4().hex}{ext}")
    out_name = f"out_{uuid.uuid4().hex}.mp4"
    out_path = os.path.join(OUTPUT_DIR, out_name)

    try:
        content = await file.read()
        with open(tmp_in, "wb") as f:
            f.write(content)

        cap = cv2.VideoCapture(tmp_in)
        if not cap.isOpened():
            raise HTTPException(status_code=400, detail="Không đọc được file video.")

        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)) or 640
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)) or 480
        fps = cap.get(cv2.CAP_PROP_FPS) or 25.0

        writer = cv2.VideoWriter(
            out_path, cv2.VideoWriter_fourcc(*"avc1"), fps, (width, height)
        )
        if not writer.isOpened():
            writer = cv2.VideoWriter(
                out_path, cv2.VideoWriter_fourcc(*"mp4v"), fps, (width, height)
            )

        is_vertical = direction in ("top_to_bottom", "bottom_to_top")
        line_pos = int(height * line_ratio) if is_vertical else int(width * line_ratio)

        # Reset tracker state for each uploaded video
        video_model = YOLO(MODEL_PATH)
        video_model.to(MODEL_DEVICE)
        track_history = {}
        class_votes = defaultdict(list)
        counted_ids = set()
        counts = {"bottle": 0, "can": 0}
        frame_idx = 0

        while cap.isOpened():
            ret, frame = cap.read()
            if not ret:
                break
            frame_idx += 1

            r = video_model.track(
                frame,
                conf=conf,
                iou=iou,
                imgsz=INFER_IMGSZ,
                persist=True,
                tracker="bytetrack.yaml",
                device=DEVICE,
                verbose=False,
            )[0]

            if is_vertical:
                cv2.line(frame, (0, line_pos), (width, line_pos), (0, 255, 255), 3)
            else:
                cv2.line(frame, (line_pos, 0), (line_pos, height), (0, 255, 255), 3)

            if r.boxes is not None and r.boxes.id is not None:
                boxes_xyxy = r.boxes.xyxy.cpu().tolist()
                track_ids = r.boxes.id.int().cpu().tolist()
                cls_ids = r.boxes.cls.int().cpu().tolist()
                confs = r.boxes.conf.cpu().tolist()

                for (x1, y1, x2, y2), tid, cid, cf in zip(
                    boxes_xyxy, track_ids, cls_ids, confs
                ):
                    x1, y1, x2, y2 = map(int, [x1, y1, x2, y2])
                    cx, cy = (x1 + x2) // 2, (y1 + y2) // 2
                    det_cls = str(video_model.names.get(cid, cid))
                    norm_cls = "can" if "can" in det_cls.lower() else "bottle"
                    class_votes[tid].append(norm_cls)
                    label = Counter(class_votes[tid][-5:]).most_common(1)[0][0]

                    if tid in track_history and tid not in counted_ids:
                        px, py = track_history[tid]
                        crossed = (
                            (direction == "top_to_bottom" and py < line_pos <= cy)
                            or (direction == "bottom_to_top" and py > line_pos >= cy)
                            or (direction == "left_to_right" and px < line_pos <= cx)
                            or (direction == "right_to_left" and px > line_pos >= cx)
                        )
                        if crossed:
                            counted_ids.add(tid)
                            counts[label] += 1

                    track_history[tid] = (cx, cy)
                    color = (0, 255, 0) if label == "bottle" else (0, 165, 255)
                    cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
                    cv2.circle(frame, (cx, cy), 4, (0, 0, 255), -1)
                    cv2.putText(
                        frame,
                        f"ID:{tid} {label} {cf:.2f}",
                        (x1, max(20, y1 - 8)),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        0.6,
                        color,
                        2,
                    )

            summary = f"Bottle: {counts['bottle']} | Can: {counts['can']}"
            cv2.putText(
                frame, summary, (20, 45), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 0, 255), 3
            )
            writer.write(frame)

        cap.release()
        writer.release()

        return {
            "video_path": f"/outputs/{out_name}",
            "counts": counts,
            "total_frames": frame_idx,
        }
    finally:
        if os.path.exists(tmp_in):
            os.remove(tmp_in)


@app.post("/predict_video_roboflow")
async def predict_video_roboflow(
    file: UploadFile = File(...),
    roboflow_api_key: str = Form(...),
    roboflow_workspace: str = Form(""),
    roboflow_workflow_id: str = Form(""),
    roboflow_model_id: str = Form(""),
    conf: float = Form(0.35),
    direction: str = Form("left_to_right"),
    line_ratio: float = Form(0.55),
):
    """Full-frame video detection with Roboflow Serverless v2 API + Ultralytics BYTETracker."""
    api_key = roboflow_api_key.strip()
    workspace = roboflow_workspace.strip().strip("/")
    workflow_id = roboflow_workflow_id.strip().strip("/")
    model_id = roboflow_model_id.strip().strip("/")

    if not api_key:
        raise HTTPException(status_code=400, detail="Thiếu Roboflow API Key.")
    if not (workspace and workflow_id) and not model_id:
        raise HTTPException(
            status_code=400,
            detail="Thiếu Roboflow Workspace + Workflow ID hoặc Model ID.",
        )

    ext = os.path.splitext(file.filename or "video.mp4")[1] or ".mp4"
    tmp_in = os.path.join(tempfile.gettempdir(), f"rf_in_{uuid.uuid4().hex}{ext}")
    out_name = f"rf_out_{uuid.uuid4().hex}.mp4"
    out_path = os.path.join(OUTPUT_DIR, out_name)

    try:
        content = await file.read()
        with open(tmp_in, "wb") as f:
            f.write(content)

        cap = cv2.VideoCapture(tmp_in)
        if not cap.isOpened():
            raise HTTPException(status_code=400, detail="Không đọc được file video.")

        width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)) or 640
        height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT)) or 480
        fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
        est_total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 0

        # Scan 100% every frame up to 240 frames; for very long/60fps videos sample ~15fps while ByteTrack tracks 100% frames
        stride = 1 if est_total <= 240 else max(1, min(4, int(round(fps / 15.0))))

        encoded_jobs: list[tuple[int, str, int, int]] = []
        total_frames = 0
        while cap.isOpened():
            ret, frame = cap.read()
            if not ret:
                break
            if total_frames % stride == 0:
                b64_str, sw, sh = encode_frame_for_roboflow(frame, width, height)
                encoded_jobs.append((total_frames, b64_str, sw, sh))
            total_frames += 1
        cap.release()

        if total_frames == 0:
            raise HTTPException(status_code=400, detail="Video không có frame nào.")

        # Infer across frames concurrently via Roboflow Serverless v2 API
        low_thresh = min(0.15, max(0.08, conf * 0.45))

        def _worker(job: tuple[int, str, int, int]) -> tuple[int, _NumpyDetections]:
            f_idx, b64_str, sw, sh = job
            det = infer_roboflow_b64(
                b64_str,
                sw,
                sh,
                width,
                height,
                api_key=api_key,
                workspace=workspace,
                workflow_id=workflow_id,
                model_id=model_id,
                low_conf=low_thresh,
            )
            return f_idx, det

        try:
            with ThreadPoolExecutor(max_workers=12) as pool:
                det_map = dict(pool.map(_worker, encoded_jobs))
        except Exception as exc:
            raise HTTPException(
                status_code=502, detail=f"Lỗi gọi Roboflow API trên video: {exc}"
            )

        # Configure Ultralytics BYTETracker (2-stage high/low confidence association)
        bt_cfg = YAML.load(check_yaml("bytetrack.yaml"))
        bt_cfg["track_high_thresh"] = float(conf)
        bt_cfg["track_low_thresh"] = float(low_thresh)
        bt_cfg["new_track_thresh"] = float(conf)
        bt_cfg["track_buffer"] = max(30, int(round(fps * 1.5)))
        bt_cfg["match_thresh"] = 0.85
        tracker = BYTETracker(IterableSimpleNamespace(**bt_cfg))

        writer = cv2.VideoWriter(
            out_path, cv2.VideoWriter_fourcc(*"avc1"), fps, (width, height)
        )
        if not writer.isOpened():
            writer = cv2.VideoWriter(
                out_path, cv2.VideoWriter_fourcc(*"mp4v"), fps, (width, height)
            )

        is_vertical = direction in ("top_to_bottom", "bottom_to_top")
        line_pos = int(height * line_ratio) if is_vertical else int(width * line_ratio)

        track_history: dict[int, tuple[int, int]] = {}
        class_votes: dict[int, list[str]] = defaultdict(list)
        counted_ids: set[int] = set()
        counts = {"bottle": 0, "can": 0}
        events = []

        empty_dets = _NumpyDetections(
            np.zeros((0, 4), dtype=np.float32),
            np.zeros((0,), dtype=np.float32),
            np.zeros((0,), dtype=np.float32),
        )
        last_dets = empty_dets

        cap2 = cv2.VideoCapture(tmp_in)
        frame_zero_idx = 0
        while cap2.isOpened():
            ret, frame = cap2.read()
            if not ret:
                break
            frame_idx = frame_zero_idx + 1
            if frame_zero_idx in det_map:
                last_dets = det_map[frame_zero_idx]
            dets = last_dets
            frame_zero_idx += 1

            tracked = tracker.update(dets, frame)

            if is_vertical:
                cv2.line(frame, (0, line_pos), (width, line_pos), (0, 255, 255), 3)
            else:
                cv2.line(frame, (line_pos, 0), (line_pos, height), (0, 255, 255), 3)

            for row in tracked:
                x1, y1, x2, y2 = map(int, row[:4])
                tid = int(row[4])
                score = float(row[5])
                cls_id = int(row[6])
                cx, cy = (x1 + x2) // 2, (y1 + y2) // 2

                norm_cls = "can" if cls_id == 1 else "bottle"
                class_votes[tid].append(norm_cls)
                label = Counter(class_votes[tid][-5:]).most_common(1)[0][0]

                if tid in track_history and tid not in counted_ids:
                    px, py = track_history[tid]
                    crossed = (
                        (direction == "top_to_bottom" and py < line_pos <= cy)
                        or (direction == "bottom_to_top" and py > line_pos >= cy)
                        or (direction == "left_to_right" and px < line_pos <= cx)
                        or (direction == "right_to_left" and px > line_pos >= cx)
                    )
                    if crossed:
                        counted_ids.add(tid)
                        counts[label] += 1
                        events.append(
                            {
                                "trackId": tid,
                                "label": label,
                                "confidence": round(score, 4),
                                "frame": frame_idx,
                            }
                        )

                track_history[tid] = (cx, cy)
                color = (0, 255, 0) if label == "bottle" else (0, 165, 255)
                cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
                cv2.circle(frame, (cx, cy), 4, (0, 0, 255), -1)
                cv2.putText(
                    frame,
                    f"ID:{tid} {label} {score:.2f}",
                    (x1, max(20, y1 - 8)),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.6,
                    color,
                    2,
                )

            summary = f"Roboflow+ByteTrack | Bottle: {counts['bottle']} | Can: {counts['can']}"
            cv2.putText(
                frame, summary, (20, 42), cv2.FONT_HERSHEY_SIMPLEX, 0.85, (0, 0, 255), 2
            )
            writer.write(frame)

        cap2.release()
        writer.release()

        return {
            "video_path": f"/outputs/{out_name}",
            "counts": counts,
            "events": events,
            "total_frames": total_frames,
        }
    finally:
        if os.path.exists(tmp_in):
            os.remove(tmp_in)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000)

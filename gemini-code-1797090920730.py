import random
import shutil
from pathlib import Path

# ========= CHỈNH ĐƯỜNG DẪN TẠI ĐÂY =========
BOTTLE_DIR = Path(__file__).resolve().parent / "dataset_bottle"   # Thư mục bottle
CAN_DIR    = Path(__file__).resolve().parent / "dataset_can"      # Thư mục can
OUTPUT_DIR = Path(__file__).resolve().parent / "bottle_can_balanced"

SEED = 42          # Cố định seed để lần nào chạy cũng ra kết quả giống nhau
MAX_RATIO = 1.0    # Tỷ lệ tối đa giữa lớp nhiều và lớp ít (1.0 = cân bằng 1:1)
# ===========================================

random.seed(SEED)
SPLITS = ["train", "valid", "test"]
IMG_EXTS = {".jpg", ".jpeg", ".png", ".webp"}


def load_items(src_dir: Path, split: str):
    """Đọc danh sách (đường dẫn ảnh, danh sách box hợp lệ) trong 1 split."""
    img_dir = src_dir / split / "images"
    lbl_dir = src_dir / split / "labels"
    items = []

    if not img_dir.exists():
        return items

    for img_path in img_dir.iterdir():
        if img_path.suffix.lower() not in IMG_EXTS:
            continue

        lbl_path = lbl_dir / f"{img_path.stem}.txt"
        boxes = []
        if lbl_path.exists():
            with open(lbl_path, "r", encoding="utf-8") as f:
                for line in f:
                    parts = line.strip().split()
                    # Chỉ lấy nhãn Bounding Box chuẩn (5 giá trị: class x y w h)
                    if len(parts) == 5:
                        boxes.append(parts)

        # Chỉ giữ ảnh có ít nhất 1 nhãn hợp lệ
        if boxes:
            items.append((img_path, boxes))

    return items


def select_balanced(items: list, limit: int):
    """Ưu tiên giữ ảnh nhiều vật thể (>1 box), phần còn lại chọn ngẫu nhiên."""
    if len(items) <= limit:
        return items

    multi_obj = [it for it in items if len(it[1]) > 1 or "_m_" in it[0].name]
    single_obj = [it for it in items if it not in multi_obj]

    random.shuffle(multi_obj)
    random.shuffle(single_obj)

    prioritized = multi_obj + single_obj
    return prioritized[:limit]


def save_items(items: list, prefix: str, new_cls_id: int, out_img_dir: Path, out_lbl_dir: Path):
    """Copy ảnh và ghi lại file nhãn với Class ID mới."""
    box_count = 0
    for img_path, boxes in items:
        new_img_name = f"{prefix}_{img_path.name}"
        shutil.copy2(img_path, out_img_dir / new_img_name)

        new_lines = []
        for parts in boxes:
            parts = parts.copy()
            parts[0] = str(new_cls_id)
            new_lines.append(" ".join(parts))
            box_count += 1

        with open(out_lbl_dir / f"{prefix}_{img_path.stem}.txt", "w", encoding="utf-8") as f:
            f.write("\n".join(new_lines))

    return len(items), box_count


print("=== BẮT ĐẦU GỘP VÀ CÂN BẰNG DATASET ===")
for split in SPLITS:
    out_img_dir = OUTPUT_DIR / split / "images"
    out_lbl_dir = OUTPUT_DIR / split / "labels"
    out_img_dir.mkdir(parents=True, exist_ok=True)
    out_lbl_dir.mkdir(parents=True, exist_ok=True)

    bottle_items = load_items(BOTTLE_DIR, split)
    can_items = load_items(CAN_DIR, split)

    if not bottle_items and not can_items:
        continue

    # Tính giới hạn ảnh để cân bằng 2 lớp
    min_count = min(len(bottle_items), len(can_items))
    limit = int(min_count * MAX_RATIO) if min_count > 0 else max(len(bottle_items), len(can_items))

    bottle_selected = select_balanced(bottle_items, limit)
    can_selected = select_balanced(can_items, limit)

    b_imgs, b_boxes = save_items(bottle_selected, "bottle", 0, out_img_dir, out_lbl_dir)
    c_imgs, c_boxes = save_items(can_selected, "can", 1, out_img_dir, out_lbl_dir)

    print(
        f"[{split:<5}] Gốc (bottle/can): {len(bottle_items)}/{len(can_items)} ảnh "
        f"--> Sau cân bằng: bottle={b_imgs} ảnh ({b_boxes} box) | can={c_imgs} ảnh ({c_boxes} box)"
    )

# Tạo file data.yaml chuẩn YOLOv8
yaml_content = f"""path: {OUTPUT_DIR.as_posix()}
train: train/images
val: valid/images
test: test/images

nc: 2
names: ['bottle', 'can']
"""
with open(OUTPUT_DIR / "data.yaml", "w", encoding="utf-8") as f:
    f.write(yaml_content)

print("\nHoàn tất! File cấu hình đã lưu tại:", OUTPUT_DIR / "data.yaml")
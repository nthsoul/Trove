from __future__ import annotations

import math
import random
import zipfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
DEMO = ROOT / ".trove-demo"

if DEMO.exists():
    import shutil

    shutil.rmtree(DEMO)

for name in ["01_项目资料", "02_设计稿", "03_照片", "空白文件夹", "归档"]:
    (DEMO / name).mkdir(parents=True, exist_ok=True)

(DEMO / "01_项目资料" / "需求说明.md").write_text(
    "# Trove 文件浏览器\n\n"
    "- 多窗口与窗口置顶\n"
    "- 文件夹大小自动统计\n"
    "- 简洁、安静的桌面界面\n"
    "- 支持浅色与深色主题\n",
    encoding="utf-8",
)
(DEMO / "01_项目资料" / "会议记录.txt").write_text(
    "2026-11-20 设计评审\n\n"
    "1. 主视图保持高密度但松弛的行距。\n"
    "2. 大小列使用等宽数字与细测量条。\n"
    "3. 侧边栏只保留真正高频的位置。\n"
    "4. 固定窗口和固定文件夹是两个独立动作。\n",
    encoding="utf-8",
)
(DEMO / "01_项目资料" / "预算表.csv").write_text(
    "项目,预算,实际\n设计,12000,10800\n开发,36000,34200\n测试,8000,6200\n",
    encoding="utf-8",
)

palettes = [
    ((32, 58, 46), (198, 157, 91), (238, 231, 211)),
    ((26, 44, 64), (176, 102, 77), (232, 222, 202)),
    ((48, 54, 38), (111, 137, 105), (236, 230, 212)),
    ((58, 45, 38), (166, 126, 88), (239, 231, 215)),
]

for index in range(4):
    width, height = 960, 640
    top, bottom, accent = palettes[index]
    image = Image.new("RGB", (width, height), top)
    pixels = image.load()
    for y in range(height):
        ratio = y / height
        for x in range(width):
            mix = ratio * 0.75 + (x / width) * 0.25
            pixels[x, y] = (
                round(top[0] + (bottom[0] - top[0]) * mix),
                round(top[1] + (bottom[1] - top[1]) * mix),
                round(top[2] + (bottom[2] - top[2]) * mix),
            )
    draw = ImageDraw.Draw(image, "RGBA")
    random.seed(11 + index)
    for _ in range(6):
        cx = random.randint(100, width - 100)
        cy = random.randint(120, height - 120)
        r = random.randint(70, 230)
        draw.ellipse(
            (cx - r, cy - r, cx + r, cy + r),
            fill=(accent[0], accent[1], accent[2], random.randint(12, 30)),
        )
    horizon = random.randint(300, 430)
    draw.rectangle((0, horizon, width, height), fill=(accent[0], accent[1], accent[2], 28))
    for line in range(4):
        y = horizon + 30 + line * 26
        draw.line((60, y, width - 60, y + random.randint(-8, 8)), fill=(245, 240, 226, 36), width=2)
    image = image.filter(ImageFilter.GaussianBlur(1.2))
    name = ["晨雾", "旧港", "苔原", "午后"][index]
    image.save(DEMO / "03_照片" / f"{name}.jpg", quality=90)

for index, name in enumerate(["封面构图", "配色实验", "图标草稿"]):
    image = Image.new("RGB", (720, 540), (244, 241, 231))
    draw = ImageDraw.Draw(image, "RGBA")
    draw.rounded_rectangle((36, 36, 684, 504), radius=26, fill=(63, 93, 70, 255))
    for bar in range(3):
        draw.rounded_rectangle(
            (96, 146 + bar * 76, 96 + 430 - bar * 88, 186 + bar * 76),
            radius=20,
            fill=(247, 245, 234, 235),
        )
    draw.ellipse((560, 96, 620, 156), fill=(185, 130, 47, 255))
    image = image.filter(ImageFilter.GaussianBlur(0.6))
    image.save(DEMO / "02_设计稿" / f"{name}.png")

(DEMO / "2026_计划.md").write_text(
    "# 2026\n\n- 整理照片库\n- 归档旧项目\n- 给 Trove 加上缩略图\n", encoding="utf-8"
)
(DEMO / "阅读清单.txt").write_text(
    "《The Elements of Typographic Style》\n《Designing Interfaces》\n《细节》\n",
    encoding="utf-8",
)

with zipfile.ZipFile(DEMO / "归档" / "2025_备份.zip", "w", zipfile.ZIP_DEFLATED) as archive:
    for path in (DEMO / "03_照片").glob("*.jpg"):
        archive.write(path, path.name)
    archive.writestr("readme.txt", "Trove demo archive")

(DEMO / "归档" / "旧版草稿.txt").write_text("旧版本，仅作归档。\n" * 40, encoding="utf-8")

print(f"demo ready: {DEMO}")

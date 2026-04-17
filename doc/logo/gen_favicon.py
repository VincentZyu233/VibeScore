#!/usr/bin/env python3
"""
生成 VibeScore favicon 文件并复制到 react_frontend/public/

依赖：pip install pillow

生成文件：
  public/favicon.ico          — 多尺寸 ICO（16/32/48px），浏览器 tab 用
  public/apple-touch-icon.png — 180×180 PNG，iOS 书签用
  public/favicon-512.png      — 512×512 PNG，PWA / 高清备用

运行：
  python doc/logo/gen_favicon.py
"""

from pathlib import Path
from PIL import Image

# ── 路径 ────────────────────────────────────────────────────────────
SCRIPT_DIR   = Path(__file__).parent.resolve()   # doc/logo/
PROJECT_ROOT = SCRIPT_DIR.parent.parent           # 项目根目录
SRC_PNG      = SCRIPT_DIR / "VibeScore.png"       # 与脚本同目录
PUBLIC_DIR   = PROJECT_ROOT / "react_frontend" / "public"

# ── 检查源文件 ───────────────────────────────────────────────────────
if not SRC_PNG.exists():
    raise FileNotFoundError(f"找不到源文件：{SRC_PNG}")

PUBLIC_DIR.mkdir(parents=True, exist_ok=True)

img = Image.open(SRC_PNG).convert("RGBA")
print(f"源图：{SRC_PNG.name}  尺寸：{img.size}")

# ── 生成 favicon.ico（16 / 32 / 48 三尺寸内嵌）────────────────────
ico_path = PUBLIC_DIR / "favicon.ico"
sizes = [(16, 16), (32, 32), (48, 48)]
frames = [img.resize(s, Image.LANCZOS) for s in sizes]
frames[0].save(
    ico_path,
    format="ICO",
    sizes=sizes,
    append_images=frames[1:],
)
print(f"✅  {ico_path.relative_to(PROJECT_ROOT)}")

# ── 生成 apple-touch-icon.png（180×180）─────────────────────────────
apple_path = PUBLIC_DIR / "apple-touch-icon.png"
img.resize((180, 180), Image.LANCZOS).save(apple_path, format="PNG")
print(f"✅  {apple_path.relative_to(PROJECT_ROOT)}")

# ── 生成 favicon-512.png（PWA 备用）─────────────────────────────────
pwa_path = PUBLIC_DIR / "favicon-512.png"
img.resize((512, 512), Image.LANCZOS).save(pwa_path, format="PNG")
print(f"✅  {pwa_path.relative_to(PROJECT_ROOT)}")

print("\n完成！记得更新 index.html 里的 <link rel=\"icon\">（见脚本注释）。")
print("""
index.html 建议改成：
  <link rel="icon" type="image/x-icon" href="/favicon.ico" />
  <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
""")

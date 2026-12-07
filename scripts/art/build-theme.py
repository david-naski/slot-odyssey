# Builds public/assets/theme (+ theme.json) and copies the Spine exports from the pipeline's art / spine folders.
#   python scripts/art/build-theme.py [pipelineProjectDir]
import json, shutil, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFont

ROOT = Path(__file__).resolve().parents[2]
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("C:/Projects/SlotPipeline/projects/odyssey")
ART = SRC / "art"
OUT = ROOT / "public/assets/theme"
SPINE_OUT = ROOT / "public/assets/spine"
OUT.mkdir(parents=True, exist_ok=True)
SPINE_OUT.mkdir(parents=True, exist_ok=True)
# Symbol frame (Spine units) — cells are this aspect so the 5x3 window has no gaps.
FRAME_W, FRAME_H = 438, 487
manifest = {}


def save(name, im, ext="webp", quality=88, **extra):
    file = f"{name}.{ext}"
    if ext == "jpg":
        im.convert("RGB").save(OUT / file, quality=quality)
    else:
        im.save(OUT / file, quality=quality, method=6)
    manifest[name] = {"file": file, "w": im.width, "h": im.height, **extra}


# Backgrounds: bg 4 (approved); the bonus backdrop is a dusk grade of it until the art has one.
bg = Image.open(ART / "options/round2/bg_4_ithaca_cove.png").convert("RGB")
bg = bg.resize((1920, round(bg.height * 1920 / bg.width)), Image.LANCZOS)
save("BG_MAIN", bg, "jpg")
dusk = ImageEnhance.Brightness(ImageEnhance.Color(bg).enhance(0.75)).enhance(0.62)
tint = Image.new("RGB", bg.size, (40, 52, 120))
save("BG_BONUS", Image.blend(dusk, tint, 0.28), "jpg")

# Panel F r8: white outside and the black window keyed out; the middle of the side bands is
# repeated so the window fits 3 gapless rows of the 438x487 symbol frames (as in the art mock).
panel = Image.open(ART / "options/round2/panel_F_marble_gold_meander_r8.png").convert("RGBA")
p = np.asarray(panel.convert("RGB")).astype(int)
white = p.min(axis=2) >= 245
black = p.max(axis=2) <= 40
a = np.asarray(panel).copy()
a[white | black, 3] = 0
panel = Image.fromarray(a)
rows = np.where(black.mean(axis=1) > 0.5)[0]
cols = np.where(black.mean(axis=0) > 0.5)[0]
wx0, wx1, wy0, wy1 = int(cols.min()), int(cols.max()) + 1, int(rows.min()), int(rows.max()) + 1
grid_h = (wx1 - wx0) / 5 * FRAME_H / FRAME_W * 3
ext = int(round(grid_h - (wy1 - wy0)))
if ext > 0:
    mid = (wy0 + wy1) // 2
    out = Image.new("RGBA", (panel.width, panel.height + ext))
    out.paste(panel.crop((0, 0, panel.width, mid)), (0, 0))
    slab = panel.crop((0, mid - ext // 2, panel.width, mid - ext // 2 + ext))
    out.paste(slab, (0, mid))
    out.paste(panel.crop((0, mid, panel.width, panel.height)), (0, mid + ext))
    panel = out
    wy1 += ext
bbox = panel.getbbox()
panel = panel.crop(bbox)
inner = [wx0 - bbox[0], wy0 - bbox[1], wx1 - bbox[0], wy1 - bbox[1]]
k = 1400 / panel.width
panel = panel.resize((1400, round(panel.height * k)), Image.LANCZOS)
save("FRAME", panel, inner=[round(v * k) for v in inner])

logo = Image.open(ART / "options/round2/logo_odyssey_beginning.png").convert("RGBA")
logo = logo.crop(logo.getbbox())
save("LOGO", logo.resize((1100, round(logo.height * 1100 / logo.width)), Image.LANCZOS))

# Free-spins card (intro + bonus popup) — placeholder from the scatter tile until the popup art exists.
ship = Image.open(ART / "preview/r7_tiles/100.png").convert("RGBA")
save("CARD_FS", ship.crop(ship.getbbox()))

# Mystery cell placeholder (no chest art yet): a marble slab in the symbols' frame shape with a gold "?".
font_path = ROOT / "public/assets/fonts/GermaniaOne-Regular.ttf"
m = Image.new("RGBA", (FRAME_W, FRAME_H), (0, 0, 0, 0))
d = ImageDraw.Draw(m)
d.rounded_rectangle((4, 4, FRAME_W - 5, FRAME_H - 5), 26, fill=(236, 228, 210, 255), outline=(201, 160, 72, 255), width=16)
d.rounded_rectangle((34, 34, FRAME_W - 35, FRAME_H - 35), 14, outline=(201, 160, 72, 255), width=4)
font = ImageFont.truetype(str(font_path), 330) if font_path.exists() else ImageFont.load_default()
d.text((FRAME_W / 2, FRAME_H / 2 + 10), "?", font=font, fill=(214, 168, 60, 255), anchor="mm", stroke_width=8, stroke_fill=(110, 70, 20, 255))
save("MYSTERY", m)

(OUT / "theme.json").write_text(json.dumps(manifest, indent=1))

for f in (SRC / "spine").glob("*.*"):
    if f.suffix in (".json", ".atlas", ".webp"):
        shutil.copy2(f, SPINE_OUT / f.name)
print(json.dumps(manifest, indent=1))

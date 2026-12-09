# Builds public/assets/theme (+ theme.json) and copies the Spine exports from the pipeline's art / spine folders.
#   python scripts/art/build-theme.py [pipelineProjectDir]
import json, shutil, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont
from scipy import ndimage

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
# only the white around the panel and the black window are keyed (the light marble has near-white pixels too);
# the edge loses its anti-aliased light rim and takes the colour of the solid marble next to it (no halo)
lab, _ = ndimage.label(p.min(axis=2) >= 235)
white = np.isin(lab, np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) & (lab > 0)
lab, n = ndimage.label(p.max(axis=2) <= 40)
black = lab == 1 + np.argmax(ndimage.sum(np.ones_like(lab), lab, range(1, n + 1)))
keep = ~ndimage.binary_dilation(ndimage.binary_opening(white | black, iterations=2), iterations=2)
a = np.asarray(panel).copy()
idx = ndimage.distance_transform_edt(~ndimage.binary_erosion(keep, iterations=2), return_distances=False, return_indices=True)
a[..., :3] = a[idx[0], idx[1], :3]
a[..., 3] = np.asarray(Image.fromarray((keep * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8)))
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

# Round 16: the painted meander had broken keys, so its gold channels (r8 source px, between the corner studs)
# get one clean painted period (options/round16/meander_tile.png) tiled along them; side bands use it turned
# a quarter left so the highlights stay on the lit side.
def meander(length, thick):
    tile = Image.open(ART / "options/round16/meander_tile.png").convert("RGB")
    tile = tile.resize((round(tile.width * thick * 4 / tile.height), thick * 4), Image.LANCZOS)
    n = max(1, round(length / (tile.width / 4)))
    row = Image.new("RGB", (tile.width * n, tile.height))
    for k in range(n):
        row.paste(tile, (k * tile.width, 0))
    return row.resize((length, thick), Image.LANCZOS)

def lay(strip, x0, y0):
    w, h = strip.size
    m = np.zeros((h, w), np.float32)
    m[1:-1, 3:-3] = 1
    m = ndimage.gaussian_filter(m, 1.2)[..., None]
    pa = np.asarray(panel).astype(np.float32)
    pa[y0:y0 + h, x0:x0 + w, :3] = pa[y0:y0 + h, x0:x0 + w, :3] * (1 - m) + np.asarray(strip, np.float32) * m
    return Image.fromarray(pa.round().astype(np.uint8))

shift = max(ext, 0)
CH = 34                                # channel thickness
X0, X1, Y0, Y1 = 182, 1866, 176, 1058  # from the tip of one corner stud to the next (the source is symmetric)
horiz = meander(X1 - X0, CH)
vert = meander(Y1 - Y0 + shift, CH).transpose(Image.ROTATE_90)
panel = lay(horiz, X0, 91)
panel = lay(horiz, X0, 1106 + shift)
panel = lay(vert, 94, Y0)
panel = lay(vert, 1921, Y0)
bbox = panel.getbbox()
panel = panel.crop(bbox)
inner = [wx0 - bbox[0], wy0 - bbox[1], wx1 - bbox[0], wy1 - bbox[1]]
k = 1400 / panel.width
panel = panel.resize((1400, round(panel.height * k)), Image.LANCZOS)
save("FRAME", panel, inner=[round(v * k) for v in inner])

logo = Image.open(ART / "options/round2/logo_odyssey_beginning.png").convert("RGBA")
logo = logo.crop(logo.getbbox())
save("LOGO", logo.resize((1100, round(logo.height * 1100 / logo.width)), Image.LANCZOS))

# The logo's sun (FS counter backdrop): its upper half is clear of the laurel, so it is mirrored into the lower half.
SUN_C, SUN_R = (746, 200), 170  # centre / half size in the cropped logo, source px
sun = logo.crop((SUN_C[0] - SUN_R, SUN_C[1] - SUN_R, SUN_C[0] + SUN_R, SUN_C[1] + 1))
lab, _ = ndimage.label(np.asarray(sun)[..., 3] > 128)
keep = ndimage.binary_dilation(lab == lab[SUN_R - 40, SUN_R], iterations=2)
half = np.asarray(sun).copy()
half[..., 3] = (half[..., 3] * keep).astype(np.uint8)
sun = Image.fromarray(np.concatenate([half, half[-2::-1]], 0))
save("SUN", sun.crop(sun.getbbox()))

# Free-spins card (intro + bonus popup) — placeholder from the scatter tile until the popup art exists.
ship = Image.open(ART / "layers/symbols/scatter/_assembled.png").convert("RGBA")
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

# Hero icons (round 16): Odysseus (H1) and Athena (H2) medallions painted from the current symbols.
# Passive = grey, dark, faded.
for i in (1, 2):
    icon = Image.open(ART / f"options/round16/icon_h{i}.png").convert("RGBA")
    icon = icon.crop(icon.getbbox())
    icon = icon.resize((256, round(icon.height * 256 / icon.width)), Image.LANCZOS)
    save(f"ICON_H{i}", icon)
    grey = ImageEnhance.Brightness(ImageEnhance.Color(icon).enhance(0.1)).enhance(0.55)
    ga = np.asarray(grey).copy()
    ga[:, :, 3] = (ga[:, :, 3] * 0.85).astype(np.uint8)
    save(f"ICON_H{i}_OFF", Image.fromarray(ga))

# Info board (round 12): a small sister of panel F for the feature tips. Only one text line now, so the plain
# middle band is cut out (top and bottom kept, crossfaded over BLEND rows) for a shorter board.
board = Image.open(ART / "options/round12/info_board.png").convert("RGBA")
board = board.crop(board.getbbox())
board = board.resize((1200, round(board.height * 1200 / board.width)), Image.LANCZOS)
KEEP, BLEND = 88, 12
ba = np.asarray(board).astype(np.float32)
top, bottom = ba[:KEEP], ba[-KEEP:]
k = np.linspace(0, 1, BLEND)[:, None, None]
seam = top[-BLEND:] * (1 - k) + bottom[:BLEND] * k
short = np.concatenate([top[:-BLEND], seam, bottom[BLEND:]]).round().astype(np.uint8)
save("INFO_BOARD", Image.fromarray(short))

(OUT / "theme.json").write_text(json.dumps(manifest, indent=1))

for f in (SRC / "spine").glob("*.*"):
    if f.suffix in (".json", ".atlas", ".webp"):
        shutil.copy2(f, SPINE_OUT / f.name)

# Dark shield variants (round 12f): the same rig with the atlas's shield region swapped. Recolours of the
# layer keep its geometry, so they are cropped by the original layer's bbox to line up with the rig.
SHIELD_BOX = Image.open(ART / "layers/multiplier_shield/02_shield.png").getbbox()
atlas_text = (SRC / "spine/multiplier.atlas").read_text()
sx, sy, sw, sh = map(int, atlas_text.split("shield\nbounds:")[1].split("\n")[0].split(","))
for variant in ("navy", "bronze"):
    page = Image.open(SRC / "spine/multiplier.webp").convert("RGBA")
    face = Image.open(ART / f"options/round12/shield_{variant}.png").convert("RGBA").crop(SHIELD_BOX).resize((sw, sh), Image.LANCZOS)
    page.paste(Image.new("RGBA", (sw, sh)), (sx, sy))
    page.paste(face, (sx, sy))
    stem = f"multiplier_{variant}"
    page.save(SPINE_OUT / f"{stem}.webp", quality=90, method=6)
    (SPINE_OUT / f"{stem}.atlas").write_text(atlas_text.replace("multiplier.webp", f"{stem}.webp", 1), newline="\n")
    shutil.copy2(SRC / "spine/multiplier.json", SPINE_OUT / f"{stem}.json")
print(json.dumps(manifest, indent=1))

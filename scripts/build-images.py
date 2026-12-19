
import io, os, math, json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance, ImageFont

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "_raw"
OUT = ROOT / "public" / "media"
OUT.mkdir(parents=True, exist_ok=True)

manifest = []

def save_webp(im, name, quality=80, method=6):
    p = OUT / (name + ".webp")
    im.save(p, "WEBP", quality=quality, method=method)
    manifest.append((name, p.stat().st_size // 1024, im.size))
    return p

def load(p):
    im = Image.open(p).convert("RGB")
    return im

def cover(im, w, h, fx=0.5, fy=0.5):
    sw, sh = im.size
    scale = max(w / sw, h / sh)
    nw, nh = round(sw * scale), round(sh * scale)
    r = im.resize((nw, nh), Image.LANCZOS)
    x = round((nw - w) * fx); y = round((nh - h) * fy)
    return r.crop((x, y, x + w, y + h))

def graded(im, contrast=1.02, color=1.0, brightness=1.0):
    im = ImageEnhance.Contrast(im).enhance(contrast)
    im = ImageEnhance.Color(im).enhance(color)
    im = ImageEnhance.Brightness(im).enhance(brightness)
    return im

# ---- source images
shot = {i: load(RAW / f"shot-0{i}.jpg") for i in range(1, 10)}
portrait = load(RAW / "user-portrait.jpg")
duo = load(RAW / "user-duo.jpg")

# ---- hero mountains (shot-06, moonlit)
hero = graded(shot[6], 1.04, 0.96, 0.92)
for w in (960, 1440, 1920):
    save_webp(cover(hero, w, round(w * 9 / 16)), f"hero-mountains-{w}", 82)

# ---- portrait (9:16 full, used for mobile hero + hanging scroll)
for w in (720, 1080):
    save_webp(graded(portrait.resize((w, round(w * portrait.size[1] / portrait.size[0])), Image.LANCZOS), 1.03, 0.95, 0.95), f"portrait-{w}", 82)

# ---- lake (shot-08) wide band
lake = graded(shot[8], 1.05, 0.9, 0.9)
for w in (960, 1600, 2000):
    save_webp(cover(lake, w, round(w * 9 / 16)), f"lake-{w}", 80)

# ---- temple (shot-03)
temple = graded(shot[3], 1.05, 0.92, 0.95)
for w in (800, 1200):
    save_webp(cover(temple, w, round(w * 3 / 4), 0.5, 0.45), f"temple-{w}", 80)

# ---- rain duel (shot-09) battle band
rain = graded(shot[9], 1.06, 0.92, 0.88)
for w in (960, 1440, 1920):
    save_webp(cover(rain, w, round(w * 9 / 16), 0.5, 0.45), f"rain-{w}", 80)

# ---- duo (user landscape) for quote band
for w in (900, 1400, 1800):
    save_webp(cover(graded(duo, 1.04, 0.92, 0.92), w, round(w * 9 / 16), 0.5, 0.42), f"duo-{w}", 80)

# ---- gallery
gal = {
    1: ("gallery-01", 3),
    2: ("gallery-02", 3),
    3: ("gallery-03", 4),
    4: ("gallery-04", 3),
    5: ("gallery-05", 4),
    6: ("gallery-06", 3),
    7: ("gallery-07", 3),
    8: ("gallery-08", 3),
    9: ("gallery-09", 3),
}
for i, (slug, ar) in gal.items():
    im = graded(shot[i], 1.02, 0.96, 0.96)
    for w in (560, 1120):
        h = round(w * 9 / 16) if ar == 3 else round(w * 4 / 3)
        save_webp(cover(im, w, h, 0.5, 0.45), f"{slug}-{w}", 74)

# ---- paper texture
import random
random.seed(7)
W = H = 512
base = Image.new("RGB", (W, H), (246, 241, 231))
px = base.load()
for y in range(H):
    for x in range(W):
        n = random.gauss(0, 4.2)
        px[x, y] = (int(246 + n), int(241 + n * 0.94), int(231 + n * 0.86))
fib = Image.new("L", (W, H), 0)
d = ImageDraw.Draw(fib)
for _ in range(900):
    x, y = random.randrange(W), random.randrange(H)
    ln = random.randint(4, 26)
    ang = random.uniform(-0.35, 0.35)
    d.line((x, y, x + ln * math.cos(ang), y + ln * math.sin(ang)), fill=random.randint(4, 16), width=1)
fib = fib.filter(ImageFilter.GaussianBlur(0.4))
base = Image.composite(Image.new("RGB", (W, H), (232, 224, 208)), base, fib.point(lambda v: v * 3))
base.save(OUT / "paper.webp", "WEBP", quality=86, method=6)
manifest.append(("paper", (OUT / "paper.webp").stat().st_size // 1024, base.size))

# ---- grain overlay
g = Image.new("L", (160, 160))
gp = g.load()
for y in range(160):
    for x in range(160):
        gp[x, y] = random.randint(0, 255)
g.save(OUT / "grain.webp", "WEBP", quality=60, method=6)
manifest.append(("grain", (OUT / "grain.webp").stat().st_size // 1024, g.size))

# ---- fonts for generated art (system CJK faces; font files are not redistributed)
def pick_font(*candidates):
    for c in candidates:
        p = Path(c)
        if p.exists() and p.stat().st_size > 1000000:
            return p
    raise SystemExit("no system CJK font found")

seal_font_path = pick_font(r"C:\Windows\Fonts\simhei.ttf", r"C:\Windows\Fonts\simkai.ttf", r"C:\Windows\Fonts\msyh.ttc")
og_font_path = pick_font(r"C:\Windows\Fonts\simsun.ttc", r"C:\Windows\Fonts\msyh.ttc", r"C:\Windows\Fonts\simhei.ttf")

# ---- favicon seal (red square, cream 山 glyph)
fav = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
dr = ImageDraw.Draw(fav)
dr.rounded_rectangle((4, 4, 124, 124), radius=18, fill=(158, 46, 38, 255))
dr.rounded_rectangle((13, 13, 115, 115), radius=11, outline=(244, 236, 220, 86), width=2)
try:
    f = ImageFont.truetype(str(seal_font_path), 100)
    bbox = dr.textbbox((0, 0), "山", font=f)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    dr.text(((128 - tw) / 2 - bbox[0], (128 - th) / 2 - bbox[1] - 2), "山", font=f, fill=(244, 236, 220, 255))
except Exception as e:
    print("favicon font failed", e)
fav.save(OUT / "seal.png")
fav.resize((32, 32), Image.LANCZOS).save(OUT / "favicon-32.png")

# ---- OG image 1200x630
og = cover(graded(shot[6], 1.02, 0.9, 0.8), 1200, 630, 0.5, 0.5)
veil = Image.new("L", (1200, 630), 0)
vd = ImageDraw.Draw(veil)
for x in range(1200):
    v = int(150 * max(0, (x - 420) / 780) ** 1.2)
    vd.line((x, 0, x, 630), fill=v)
og = Image.composite(Image.new("RGB", (1200, 630), (8, 10, 12)), og, veil)
dr = ImageDraw.Draw(og)
try:
    big = ImageFont.truetype(str(og_font_path), 150)
    small = ImageFont.truetype(str(og_font_path), 25)
    tiny = ImageFont.truetype(str(og_font_path), 18)
    dr.text((760, 150), "远", font=big, fill=(236, 228, 212))
    dr.text((760, 320), "山", font=big, fill=(236, 228, 212))
    dr.text((928, 168), "燕云十六声 · 百业", font=tiny, fill=(198, 176, 146))
    dr.text((928, 418), "青山在远 · 行者将至", font=small, fill=(214, 200, 178))
    dr.rectangle((760, 470, 1140, 472), fill=(158, 46, 38))
except Exception as e:
    print("og font failed", e)
og.save(OUT / "og.jpg", "JPEG", quality=88, optimize=True, progressive=True)

print(json.dumps([{"name": n, "kb": k, "w": s[0], "h": s[1]} for n, k, s in manifest], ensure_ascii=False))
print("TOTAL MEDIA KB", sum(p.stat().st_size for p in OUT.iterdir()) // 1024)

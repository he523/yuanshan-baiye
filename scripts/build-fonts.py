# -*- coding: utf-8 -*-
"""Build self-hosted font subsets from Google Fonts' text= API.

Collects every character used by the page, splits the set into small chunks,
asks Google Fonts for a variable woff2 subset per chunk, downloads it and
writes a local @font-face stylesheet.
"""
import html
import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "src" / "assets" / "fonts"
CSS = ROOT / "src" / "styles" / "fonts.css"
OUT.mkdir(parents=True, exist_ok=True)

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36")

corpus = []
corpus.append((ROOT / "index.html").read_text(encoding="utf-8"))
for path in sorted((ROOT / "src").rglob("*.ts")):
    corpus.append(path.read_text(encoding="utf-8"))
for path in sorted((ROOT / "src").rglob("*.css")):
    corpus.append(path.read_text(encoding="utf-8"))

text = "\n".join(corpus)
text = re.sub(r"<script\b.*?</script>", " ", text, flags=re.S | re.I)
text = re.sub(r"<style\b.*?</style>", " ", text, flags=re.S | re.I)
text = re.sub(r"<!--.*?-->", " ", text, flags=re.S)
text = re.sub(r"<[^>]+>", " ", text)
# 注释不是页面字符：整段块注释与行首行注释不参与子集，避免把说明文字打进字体。
text = re.sub(r"/\*.*?\*/", " ", text, flags=re.S)
text = re.sub(r"(?m)^\s*//.*$", " ", text)
text = html.unescape(text)

keep = []
for ch in sorted(set(text)):
    cp = ord(ch)
    if 0x4E00 <= cp <= 0x9FFF or 0x3400 <= cp <= 0x4DBF:
        keep.append(ch)
    elif 0x3000 <= cp <= 0x303F or 0xFF00 <= cp <= 0xFFEF:
        keep.append(ch)
    elif 0x20 <= cp <= 0x7E:
        keep.append(ch)
    elif cp in (0x00B7, 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026, 0x2192, 0x2193, 0x2191, 0x2190, 0x00D7):
        keep.append(ch)

print("unique chars:", len(keep), "CJK:", sum(1 for c in keep if ord(c) > 0x2E7F))

def fetch(url, tries=4):
    last = None
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as resp:
                return resp.read()
        except Exception as exc:  # noqa: BLE001
            last = exc
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(str(last))

def chunk_chars(chars, limit=145, encoded_limit=1500):
    chunks, current = [], []
    for ch in chars:
        trial = current + [ch]
        encoded = urllib.parse.quote("".join(trial), safe="")
        if len(current) >= limit or len(encoded) > encoded_limit:
            chunks.append(current)
            current = [ch]
        else:
            current = trial
    if current:
        chunks.append(current)
    return chunks

def parse_faces(css_bytes):
    css = css_bytes.decode("utf-8")
    faces = []
    for block in re.findall(r"@font-face\s*\{(.*?)\}", css, flags=re.S):
        url = re.search(r"url\((https://[^)]+)\)", block)
        rng = re.search(r"unicode-range:\s*([^;]+);", block)
        weight = re.search(r"font-weight:\s*([^;]+);", block)
        style = re.search(r"font-style:\s*([^;]+);", block)
        if url:
            faces.append({
                "url": url.group(1),
                "range": rng.group(1).strip() if rng else None,
                "weight": weight.group(1).strip() if weight else "400",
                "style": style.group(1).strip() if style else "normal",
            })
    return faces

def cjk_family(chunks, family, axis, prefix, screens=None):
    faces = []
    for i, chars in enumerate(chunks, start=1):
        text_param = "".join(chars)
        url = ("https://fonts.googleapis.com/css2?family=" + family + ":wght@" + axis +
               "&display=swap&text=" + urllib.parse.quote(text_param, safe=""))
        css = fetch(url)
        parsed = parse_faces(css)
        if not parsed:
            print("no face for chunk", i, url)
            continue
        screen = screens[i - 1] if screens else "index"
        for j, face in enumerate(parsed, start=1):
            data = fetch(face["url"])
            name = prefix + "-" + str(i).zfill(2) + ("-" + str(j) if len(parsed) > 1 else "") + ".woff2"
            (OUT / name).write_bytes(data)
            face["file"] = name
            face["chars"] = len(chars)
            face["screen"] = screen
            faces.append(face)
        print("chunk", i, "chars", len(chars), "faces", len(parsed), "kb",
              sum((OUT / f["file"]).stat().st_size for f in faces[-len(parsed):]) // 1024)
        time.sleep(0.35)
    return faces

SCREENS = ("index", "intel", "roster", "world", "media", "more")

def noto_chars(text):
    text = re.sub(r"<script\b.*?</script>", " ", text, flags=re.S | re.I)
    text = re.sub(r"<style\b.*?</style>", " ", text, flags=re.S | re.I)
    text = re.sub(r"<!--.*?-->", " ", text, flags=re.S)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"/\*.*?\*/", " ", text, flags=re.S)
    text = re.sub(r"(?m)^\s*//.*$", " ", text)
    text = html.unescape(text)
    out = set()
    for ch in text:
        cp = ord(ch)
        if (0x4E00 <= cp <= 0x9FFF or 0x3400 <= cp <= 0x4DBF
                or 0x3000 <= cp <= 0x303F or 0xFF00 <= cp <= 0xFFEF):
            out.add(ch)
    return out

def page_buckets():
    buckets = {name: set() for name in SCREENS}
    raw = (ROOT / "index.html").read_text(encoding="utf-8")
    sections = list(re.finditer(r'<section\b(?=[^>]*\bdata-screen\b)[^>]*\bid="([^"]+)"[^>]*>', raw))
    if sections:
        buckets["index"].update(noto_chars(raw[:sections[0].start()]))
    for index, match in enumerate(sections):
        end = sections[index + 1].start() if index + 1 < len(sections) else len(raw)
        screen = match.group(1).strip()
        if screen not in buckets:
            screen = "index"
        segment = re.sub(r"<dialog\b.*?</dialog>", " ", raw[match.start():end], flags=re.S)
        buckets[screen].update(noto_chars(segment))
    for dialog in re.finditer(r"<dialog\b.*?</dialog>", raw, flags=re.S):
        block = dialog.group(0)
        if "data-montage" in block:
            screen = "media"
        elif "data-credits" in block:
            screen = "more"
        elif "data-member" in block:
            screen = "roster"
        else:
            screen = "index"
        buckets[screen].update(noto_chars(block))
    return buckets

    for path in sorted((ROOT / "src").rglob("*.ts")):
        rel = str(path.relative_to(ROOT)).replace("\\", "/")
        if "/members/" in rel or rel.endswith("/roster.ts"):
            screen = "roster"
        elif "gallery" in rel:
            screen = "media"
        elif "intel" in rel:
            screen = "intel"
        elif "world" in rel:
            screen = "world"
        elif "more" in rel:
            screen = "more"
        else:
            screen = "index"
        buckets[screen].update(noto_chars(path.read_text(encoding="utf-8")))
    for path in sorted((ROOT / "src").rglob("*.css")):
        buckets["index"].update(noto_chars(path.read_text(encoding="utf-8")))
    return buckets

latin_set = [c for c in keep if 0x20 <= ord(c) <= 0x7E or ord(c) in (
    0x00B7, 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026, 0x2192, 0x2193, 0x2191, 0x2190, 0x00D7)]
latin_text = "".join(latin_set)

cjk_chars = [c for c in keep if c not in latin_set]
buckets = page_buckets()
seen = set()
chunks = []
chunk_screens = []
for screen in SCREENS:
    part = [c for c in sorted(buckets[screen]) if c not in seen]
    seen.update(part)
    if part:
        parts = chunk_chars(part)
        chunks.extend(parts)
        chunk_screens.extend([screen] * len(parts))
rest = [c for c in cjk_chars if c not in seen]
if rest:
    parts = chunk_chars(rest)
    chunks.extend(parts)
    chunk_screens.extend(["index"] * len(parts))

noto = cjk_family(chunks, "Noto+Serif+SC", "200..900", "noto-serif-sc", chunk_screens)

# Latin display face: variable weight + italic
cormorant = []
for ital, style in ((0, "normal"), (1, "italic")):
    url = ("https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@" +
           str(ital) + ",300..700&display=swap&text=" + urllib.parse.quote(latin_text, safe=""))
    parsed = parse_faces(fetch(url))
    for j, face in enumerate(parsed):
        data = fetch(face["url"])
        name = "cormorant-" + style + ("-" + str(j) if len(parsed) > 1 else "") + ".woff2"
        (OUT / name).write_bytes(data)
        face["file"] = name
        face["style"] = style
        cormorant.append(face)
    print("cormorant", style, "faces", len(parsed))

# Condensed display face for big Latin labels / counters (Oswald)
oswald_chars = "".join(sorted(set(
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 /-.,:;+&#%"
)))
oswald = []
url = ("https://fonts.googleapis.com/css2?family=Oswald:wght@500;600;700&display=swap&text=" +
       urllib.parse.quote(oswald_chars, safe=""))
parsed = parse_faces(fetch(url))
seen = set()
for j, face in enumerate(parsed):
    if face["weight"] in seen:
        continue
    seen.add(face["weight"])
    data = fetch(face["url"])
    name = "oswald-" + re.sub(r"[^0-9a-z]+", "-", face["weight"].lower()) + ".woff2"
    (OUT / name).write_bytes(data)
    face["file"] = name
    face["style"] = "normal"
    oswald.append(face)
print("oswald faces", len(oswald), [f["weight"] for f in oswald])

def css_faces(faces, family):
    out = []
    for face in faces:
        rng = ("\n  unicode-range: " + face["range"] + ";") if face.get("range") else ""
        out.append(
            "@font-face {\n"
            '  font-family: "' + family + '";\n'
            "  font-style: " + face["style"] + ";\n"
            "  font-weight: " + face["weight"] + ";\n"
            "  font-display: swap;\n"
            '  src: url("../assets/fonts/' + face["file"] + '") format("woff2");' + rng + "\n"
            "}"
        )
    return out

blocks = ["/* generated by scripts/build-fonts.py — do not edit by hand */"]
blocks += css_faces([face for face in noto if face.get("screen") == "index"], "Noto Serif SC")
blocks += css_faces(cormorant, "Cormorant Garamond")
blocks += css_faces(oswald, "Oswald")
entries = []
for index, face in enumerate(noto, start=1):
    screen = face.get("screen")
    if screen and screen != "index":
        entries.append((screen, face, f"u{index}"))

lines = ["// Generated by scripts/build-fonts.py. Do not edit by hand."]
for _, face, var in entries:
    lines.append(f'import {var} from "../assets/fonts/{face["file"]}?url";')
lines.extend([
    "",
    "export type FontChunk = { file: string; range: string; url: string };",
    "export const FONT_CHUNKS: Record<string, FontChunk[]> = {",
])
for screen in SCREENS:
    if screen == "index":
        continue
    lines.append(f"  {screen}: [")
    for entry_screen, face, var in entries:
        if entry_screen != screen:
            continue
        range_literal = json.dumps(face.get("range", ""), ensure_ascii=False)
        lines.append(
            f'    {{ file: {json.dumps(face["file"])}, range: {range_literal}, url: {var} }},'
        )
    lines.append("  ],")
lines.append("};")
(ROOT / "src/modules/font-chunks.ts").write_text("\n".join(lines) + "\n", encoding="utf-8")

CSS.write_text("\n\n".join(blocks) + "\n", encoding="utf-8")

total = sum(p.stat().st_size for p in OUT.glob("*.woff2"))
print("faces:", len(noto) + len(cormorant) + len(oswald), "files:", len(list(OUT.glob("*.woff2"))), "total KB:", total // 1024)

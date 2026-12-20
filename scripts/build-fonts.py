# -*- coding: utf-8 -*-
"""Build self-hosted font subsets from Google Fonts' text= API.

Collects every character used by the page, splits the set into small chunks,
asks Google Fonts for a variable woff2 subset per chunk, downloads it and
writes a local @font-face stylesheet.
"""
import html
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
text = re.sub(r"<[^>]+>", " ", text)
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

def cjk_family(chunks, family, axis, prefix):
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
        for j, face in enumerate(parsed, start=1):
            data = fetch(face["url"])
            name = prefix + "-" + str(i).zfill(2) + ("-" + str(j) if len(parsed) > 1 else "") + ".woff2"
            (OUT / name).write_bytes(data)
            face["file"] = name
            face["chars"] = len(chars)
            faces.append(face)
        print("chunk", i, "chars", len(chars), "faces", len(parsed), "kb",
              sum((OUT / f["file"]).stat().st_size for f in faces[-len(parsed):]) // 1024)
        time.sleep(0.35)
    return faces

latin_set = [c for c in keep if 0x20 <= ord(c) <= 0x7E or ord(c) in (
    0x00B7, 0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2026, 0x2192, 0x2193, 0x2191, 0x2190, 0x00D7)]
latin_text = "".join(latin_set)

cjk_chars = [c for c in keep if c not in latin_set]
chunks = chunk_chars(cjk_chars)

noto = cjk_family(chunks, "Noto+Serif+SC", "200..900", "noto-serif-sc")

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
blocks += css_faces(noto, "Noto Serif SC")
blocks += css_faces(cormorant, "Cormorant Garamond")
blocks += css_faces(oswald, "Oswald")
CSS.write_text("\n\n".join(blocks) + "\n", encoding="utf-8")

total = sum(p.stat().st_size for p in OUT.glob("*.woff2"))
print("faces:", len(noto) + len(cormorant) + len(oswald), "files:", len(list(OUT.glob("*.woff2"))), "total KB:", total // 1024)

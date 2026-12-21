#!/usr/bin/env python3
"""Backfill members.portrait_thumb from the existing 900px portrait data URLs.

Run this AFTER applying the database changes:

  1. supabase/schema.sql
     (updates member_create / member_update so they actually write portrait_thumb)
  2. supabase/migrations/20261222_portrait_thumb_guard.sql
     (optional if schema.sql already ran; it prevents portrait/thumb mismatch)

    $env:SUPABASE_URL = "https://<project>.supabase.co"
    $env:SUPABASE_SERVICE_ROLE_KEY = "<service-role-key>"
    python scripts/backfill_portrait_thumbs.py --dry-run
    python scripts/backfill_portrait_thumbs.py

Or put the same two lines in .env.backfill at the project root (gitignored);
the script loads that file automatically.

If a photo was replaced but the card still showed the old thumb, the row already
has a non-null stale thumb: rebuild it with --force (it overwrites existing thumbs).

The service-role key bypasses RLS, so never commit it or run this in a browser.
Only rows with a portrait but no portrait_thumb are touched unless --force is given.
"""

import argparse
import base64
import io as bytes_io
import json
import os
import sys
from pathlib import Path
import urllib.parse
import urllib.request

from PIL import Image, ImageOps

THUMB_W, THUMB_H = 240, 320
MAX_CHARS = 30000


def load_env_file() -> None:
    """Load .env.backfill from the project root without overriding real env vars."""
    path = Path(__file__).resolve().parent.parent / ".env.backfill"
    if not path.is_file():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        name, value = line.split("=", 1)
        os.environ.setdefault(name.strip(), value.strip().strip('"').strip("'"))


def env(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        sys.exit(f"missing {name}")
    return value.rstrip("/")


def request(url: str, key: str, method: str = "GET", body=None, extra=None):
    data = None if body is None else json.dumps(body).encode("utf-8")
    headers = {
        "apikey": key,
        "Authorization": f"Bearer {key}",
        "Accept": "application/json",
    }
    if data is not None:
        headers["Content-Type"] = "application/json"
    if extra:
        headers.update(extra)
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=60) as res:
        raw = res.read()
        return json.loads(raw) if raw else None


def make_thumb(data_url: str) -> str:
    if "," not in data_url or not data_url.startswith("data:image/"):
        raise ValueError("not a data URL")
    raw = base64.b64decode(data_url.split(",", 1)[1])
    with Image.open(bytes_io.BytesIO(raw)) as image:
        image = ImageOps.exif_transpose(image).convert("RGB")
        image = ImageOps.fit(image, (THUMB_W, THUMB_H), method=Image.LANCZOS, centering=(0.5, 0.4))
        for quality in (62, 54, 46, 38):
            out = bytes_io.BytesIO()
            image.save(out, "WEBP", quality=quality, method=6)
            thumb = "data:image/webp;base64," + base64.b64encode(out.getvalue()).decode("ascii")
            if len(thumb) <= MAX_CHARS:
                return thumb
    raise ValueError("thumb still over 30000 chars")


def main() -> None:
    load_env_file()
    parser = argparse.ArgumentParser()
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--force", action="store_true", help="rebuild thumbs that already exist")
    args = parser.parse_args()

    base = env("SUPABASE_URL")
    key = env("SUPABASE_SERVICE_ROLE_KEY")
    cols = "id,name,portrait,portrait_thumb"
    query = urllib.parse.urlencode({"select": cols, "portrait": "not.is.null", "limit": "500"})
    rows = request(f"{base}/rest/v1/members?{query}", key) or []

    todo = [row for row in rows if row.get("portrait") and (args.force or not row.get("portrait_thumb"))]
    existing = sum(1 for row in rows if row.get("portrait") and row.get("portrait_thumb"))
    print(f"portrait rows: {len(rows)}, to backfill: {len(todo)}")
    if existing and not args.force:
        print(f"note: {existing} rows already have portrait_thumb and were skipped; use --force to rebuild stale thumbs.")
    if not todo:
        return

    ok = failed = 0
    total_before = sum(len(row.get("portrait") or "") for row in todo)
    total_after = 0
    for row in todo:
        name = row.get("name") or row["id"]
        try:
            thumb = make_thumb(row["portrait"])
        except Exception as exc:  # noqa: BLE001 - report the row and continue
            failed += 1
            print(f"FAIL {name}: {exc}")
            continue
        total_after += len(thumb)
        if args.dry_run:
            print(f"DRY  {name}: {len(thumb)} chars")
            ok += 1
            continue
        query = urllib.parse.urlencode({"id": "eq." + row["id"]})
        request(
            f"{base}/rest/v1/members?{query}",
            key,
            method="PATCH",
            body={"portrait_thumb": thumb},
            extra={"Prefer": "return=minimal"},
        )
        ok += 1
        print(f"OK   {name}: {len(thumb)} chars")

    print(f"done: {ok} ok, {failed} failed; payload {total_before} -> {total_after} chars")
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()

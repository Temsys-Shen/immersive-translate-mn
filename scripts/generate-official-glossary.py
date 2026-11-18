#!/usr/bin/env python3
"""Generate bundled glossary data from immersive-translate/terms."""

import csv
import json
import pathlib
import sys
import unicodedata


ROOT = pathlib.Path(__file__).resolve().parents[1]
DEFAULT_SOURCE = pathlib.Path("/tmp/it-terms-src")


def read_json(path: pathlib.Path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def read_rows(path: pathlib.Path):
    rows = []
    seen = set()
    with path.open(newline="", encoding="utf-8-sig") as handle:
        reader = csv.DictReader(handle)
        reader.fieldnames = [
            (name or "").lstrip("\ufeff") for name in (reader.fieldnames or [])
        ]
        for row in reader:
            source = (row.get("source") or "").strip()
            target = (row.get("target") or "").strip()
            if not source or not target:
                continue
            source = unicodedata.normalize("NFC", source)
            target = unicodedata.normalize("NFC", target)
            key = source.casefold()
            if key in seen:
                continue
            seen.add(key)
            rows.append([source, target])
    return rows


def build_catalog(source_root: pathlib.Path):
    index = read_json(source_root / "meta" / "index.json")
    sets = []
    for glossary_id in index:
        meta_path = source_root / "meta" / f"{glossary_id}.json"
        csv_path = source_root / "glossaries" / f"{glossary_id}_zh-CN.csv"
        if not meta_path.exists() or not csv_path.exists():
            continue
        meta = read_json(meta_path)
        label = (
            (meta.get("i18ns") or {}).get("zh-CN", {}).get("name")
            or meta.get("name")
            or glossary_id
        )
        entries = read_rows(csv_path)
        if not entries:
            continue
        sets.append({"id": glossary_id, "label": label, "entries": entries})
    return {
        "source": "https://github.com/immersive-translate/terms",
        "license": "MIT",
        "sets": sets,
    }


def write_frontend(catalog):
    path = ROOT / "src" / "data" / "official-glossary.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(catalog, ensure_ascii=False, separators=(",", ":"))
    path.write_text(text + "\n", encoding="utf-8")


def write_native(catalog):
    lines = [
        "(function (root, factory) {",
        "  var api = factory();",
        '  if (typeof module === "object" && module.exports) module.exports = api;',
        "  else root.MNITOfficialGlossary = api;",
        '})(typeof globalThis !== "undefined" ? globalThis : this, function () {',
        "  return {",
        f'    source: {json.dumps(catalog["source"])},',
        f'    license: {json.dumps(catalog["license"])},',
        "    sets: [",
    ]
    for item in catalog["sets"]:
        lines.append(
            "      " + json.dumps(item, ensure_ascii=False, separators=(",", ":")) + ","
        )
    lines.extend(["    ],", "  };", "});", ""])
    path = ROOT / "native" / "OfficialGlossary.js"
    path.write_text("\n".join(lines), encoding="utf-8")


def main():
    source_root = pathlib.Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else DEFAULT_SOURCE
    if not (source_root / "meta" / "index.json").exists():
        raise SystemExit(f"找不到官方术语库：{source_root}")
    catalog = build_catalog(source_root)
    write_frontend(catalog)
    write_native(catalog)
    count = sum(len(item["entries"]) for item in catalog["sets"])
    print(f"已生成 {len(catalog['sets'])} 个术语集，{count} 条术语")


if __name__ == "__main__":
    main()

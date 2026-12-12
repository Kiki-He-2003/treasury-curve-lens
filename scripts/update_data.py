#!/usr/bin/env python3
"""Build a compact, auditable yield-curve dataset from Treasury's Atom XML feed."""

from __future__ import annotations

import argparse
import json
import re
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from xml.etree import ElementTree as ET

FEED = "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml"
SOURCE = "https://home.treasury.gov/treasury-daily-interest-rate-xml-feed"
TENORS = {
    "3m": "BC_3MONTH",
    "6m": "BC_6MONTH",
    "1y": "BC_1YEAR",
    "2y": "BC_2YEAR",
    "3y": "BC_3YEAR",
    "5y": "BC_5YEAR",
    "7y": "BC_7YEAR",
    "10y": "BC_10YEAR",
    "20y": "BC_20YEAR",
    "30y": "BC_30YEAR",
}
REQUIRED = ("3m", "2y", "10y", "30y")


def local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1].rsplit(":", 1)[-1]


def parse_feed(payload: bytes) -> list[dict]:
    root = ET.fromstring(payload)
    rows = []
    for entry in root.iter():
        if local_name(entry.tag) != "entry":
            continue
        fields = {local_name(node.tag): (node.text or "").strip() for node in entry.iter()}
        raw_date = fields.get("NEW_DATE", "")
        if not re.match(r"^\d{4}-\d{2}-\d{2}", raw_date):
            continue
        row = {"date": raw_date[:10]}
        for tenor, field in TENORS.items():
            try:
                value = float(fields[field])
                if 0 <= value <= 30:
                    row[tenor] = value
            except (KeyError, TypeError, ValueError):
                pass
        if all(key in row for key in REQUIRED):
            rows.append(row)
    return rows


def fetch_year(year: int) -> list[dict]:
    url = f"{FEED}?data=daily_treasury_yield_curve&field_tdr_date_value={year}"
    request = urllib.request.Request(url, headers={"User-Agent": "TreasuryCurveLens/1.0 (student project)"})
    with urllib.request.urlopen(request, timeout=30) as response:
        if response.status != 200:
            raise RuntimeError(f"Treasury feed returned HTTP {response.status}")
        return parse_feed(response.read())


def build_dataset(year: int | None = None) -> dict:
    year = year or datetime.now(timezone.utc).year
    by_date = {row["date"]: row for y in (year - 1, year) for row in fetch_year(y)}
    rows = [by_date[date] for date in sorted(by_date)][-320:]
    if len(rows) < 40:
        raise RuntimeError(f"Only {len(rows)} complete Treasury observations; refusing to publish")
    return {
        "source": SOURCE,
        "feed": FEED,
        "retrieved_at_utc": datetime.now(timezone.utc).replace(microsecond=0).isoformat(),
        "observation_count": len(rows),
        "rows": rows,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=Path("site/data/curve.json"))
    args = parser.parse_args()
    dataset = build_dataset()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(dataset, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Wrote {dataset['observation_count']} observations through {dataset['rows'][-1]['date']}")


if __name__ == "__main__":
    main()

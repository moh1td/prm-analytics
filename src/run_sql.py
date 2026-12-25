"""Load the daily file into SQLite and run the queries in sql/. Add --json for machine-readable output."""
import json
import sqlite3
import sys
from pathlib import Path

from build import KEYS, load

ROOT = Path(__file__).resolve().parent.parent


def main(args):
    as_json = "--json" in args
    names = [a for a in args if a != "--json"] or [p.stem for p in sorted((ROOT / "sql").glob("*.sql"))]
    rows, db = load(), sqlite3.connect(":memory:")
    db.execute("CREATE TABLE pcc_daily (" + ", ".join(f"{k} {'TEXT' if k in KEYS else 'INTEGER'}" for k in rows[0]) + ")")
    db.executemany(f"INSERT INTO pcc_daily VALUES ({', '.join('?' * len(rows[0]))})", [list(r.values()) for r in rows])
    for name in names:
        cur = db.execute((ROOT / "sql" / f"{name}.sql").read_text())
        head, out = [c[0] for c in cur.description], cur.fetchall()
        if as_json:
            print(json.dumps([dict(zip(head, r)) for r in out]))
            continue
        print(f"\n{name} ({len(out)} rows)\n" + " | ".join(head))
        for r in out[:8]:
            print(" | ".join(f"{v:.1f}" if isinstance(v, float) else str(v) for v in r))


if __name__ == "__main__":
    main(sys.argv[1:])

"""Shared access to Fiscal WA's public budget reports. Run with SSL_CERT_FILE set to a current CA bundle."""
import gzip
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from urllib.request import Request, urlopen

sys.dont_write_bytecode = True
PIPELINE = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(PIPELINE))
sys.path.insert(0, str(PIPELINE.parent / "jurisdictions/washington/scripts"))
import contract
import extract_capital_budget as bi

CLIENT = "civic-data-client/1.0"
PUBLISHER = "Washington Legislature (LEAP) and Office of Financial Management"
NOTES = "https://fiscal.wa.gov/lbns/2026LBN.pdf"


def check(label, actual, expected):
    if actual != expected:
        raise ValueError(f"{label}: got {actual}, expected {expected}")


def fetch(url, data=None, headers=None):
    req = Request(url, data, {"User-Agent": CLIENT, **(headers or {})})
    with urlopen(req, timeout=40) as response:
        raw = response.read()
        return gzip.decompress(raw) if raw.startswith(b"\x1f\x8b") else raw


def parallel(*tasks):
    with ThreadPoolExecutor(max_workers=6) as pool:
        return list(pool.map(lambda task: task(), tasks))


class Budget:
    def __init__(self, page, model):
        self.url = "https://fiscal.wa.gov/statebudgets/" + page + ".aspx"
        embed = bi.EMBED_URL_RE.search(fetch(self.url).decode())
        key = bi.decode_embed_resource_key(embed[1])
        if not key:
            raise ValueError(f"No public budget report at {self.url}")
        self.headers = {"X-PowerBI-ResourceKey": key}
        raw = fetch(bi.metadata_endpoint(key), headers=self.headers)
        if b"Dollars in Thousands" not in raw:
            raise ValueError(f"Check units at {self.url}")
        self.meta = bi.model_metadata(json.loads(raw))
        check(self.url, self.meta["display_name"], model)

    def rows(self, tables, dimensions, sums=(), filters=None):
        """Fiscal WA's public semantic queries. Only requested dimensions and sums are returned."""
        fields = [bi.select_column(*col.split("."), col) for col in dimensions]
        fields.extend(bi.select_sum("f", name, name) for name in sums)
        query = {
            "Version": 2,
            "From": [{"Name": k, "Entity": v, "Type": 0} for k, v in tables.items()],
            "Select": fields,
            "Where": [bi.in_filter(*key.split("."), values) for key, values in (filters or {}).items()],
        }
        payload = bi.querydata_payload(self.meta, query, "summary", 6000)
        raw = fetch(bi.QUERYDATA_ENDPOINT, json.dumps(payload).encode(),
                    {**self.headers, "Content-Type": "application/json;charset=UTF-8",
                     "Origin": "https://app.powerbi.com", "Referer": "https://app.powerbi.com/"})
        # The decoder rejects truncated responses with a continuation token.
        return [tuple(row.values()) for row in bi.parse_rows(json.loads(raw), [f["Name"] for f in fields])]


def measure(source, name, label, definition, basis="enacted_budget"):
    return dict(id=name, label=label, definition=definition, basis=basis, unit="usd", source_id=source)


def figure(name, period, value, category="", government="wa", status="final", through=""):
    return dict(government_id=government, measure_id=name, category=category,
                period_type="fiscal_year" if period.startswith("FY") else "biennium",
                period=period, value=value, status=status, data_through=through)


def save(source, measures, figures):
    source["retrieved_at"] = date.today().isoformat()
    folder = contract.write_source(source, measures, figures)
    rows = contract.read_source(folder)["figures"]
    check("saved figures", len(rows), len(figures))
    print(folder.name, len(rows), "rows")

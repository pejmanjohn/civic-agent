"""Check figures against the numbers the government printed."""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from decimal import Decimal

from engine.records import CANNOT_ADD

FILE_URL = re.compile(r"\.(?:pdf|xlsx?|csv|tsv|zip|docx?|json)(?:[?#]|$)", re.I)
DECIDED = re.compile(r"adopted|approved|enacted|final|signed|passed", re.I)
ONLY_PROPOSED = re.compile(r"propos|recommend|preliminary|requested|draft", re.I)


@dataclass
class Want:
    """One printed number, and the figures that should equal it."""
    kind: str                       # "total" or "check"
    line: int | None
    says: str
    printed: str
    number: Decimal
    unit: Decimal                   # what one step in the last printed digit is worth
    doc: str
    spot: dict
    place: str
    place_kind: str
    measure: str
    category: str                   # "*" adds up every category
    period: str
    period_type: str
    found: Decimal = Decimal(0)
    parts: list = field(default_factory=list)

    def takes(self, row, place) -> bool:
        if self.period_type and row["period_type"] != self.period_type:
            return False
        if self.place == "*":
            if self.place_kind and (place is None or place.kind != self.place_kind):
                return False
        elif row["place"] != self.place:
            return False
        return bool(row["category"]) if self.category == "*" else row["category"] == self.category

    def add(self, row, value):
        self.found += value
        self.parts.append((value, row["place"], row["category"], row.line))

    @property
    def slack(self) -> Decimal:
        """Rounding only. A sum may be off by one in the last printed place for each number in it."""
        return self.unit * len(self.parts) if self.kind == "total" and len(self.parts) > 1 else self.unit / 2

    @property
    def rounded(self) -> bool:
        """It matches, and only because rounding explains the difference."""
        return self.matches and self.found != self.number

    @property
    def matches(self) -> bool:
        return bool(self.parts) and abs(self.found - self.number) <= self.slack


def scale(value) -> Decimal:
    """What a printed number is multiplied by: 1 with zeros, before or after the point. ValueError for anything else."""
    try:
        times = Decimal(str(value))
    except ArithmeticError:
        raise ValueError(value) from None
    if not times.is_finite() or times.normalize().as_tuple().digits != (1,) or not Decimal("0.0001") <= times <= Decimal(10) ** 9:
        raise ValueError(value)
    return times


def printed_number(text) -> tuple[Decimal, int] | None:
    """'(1,234.5)' is -1234.5 with one decimal. None when it isn't one printed number."""
    said = re.sub(r"(\d*)([¼½¾⅛⅜⅝⅞])", lambda m: str(int(m[1] or 0) + Decimal(str(unicodedata.numeric(m[2])))), str(text))      # New York prints 8⅞.
    said = re.sub(r"[\s$%]", "", said).replace("\u2212", "-").replace("\u2013", "-")
    negative = said.startswith("-") or said.endswith("-") or (said.startswith("(") and said.endswith(")"))
    said = said.strip("()-")
    if not re.fullmatch(r"\d{1,3}(,\d{3})+(\.\d+)?|\d+(\.\d+)?|\.\d+", said):
        return None
    number = Decimal(said.replace(",", ""))
    return (-number if negative else number), len(said.partition(".")[2])


def spot(item: dict) -> str:
    """Where in a document to look, in words."""
    said = []
    if item.get("file"):
        said.append(f"file {item['file']}")
    if item.get("page"):
        said.append(f"page {item['page']}")
    if item.get("sheet"):
        said.append(f"sheet {item['sheet']}")
    if item.get("cell"):
        said.append(f"cell {item['cell']}")
    if item.get("row"):
        said.append(f"the row with \"{item['row']}\"")
    if item.get("column"):
        said.append(f"column \"{item['column']}\"")
    if item.get("near"):
        said.append(f"near \"{item['near']}\"")
    return ", ".join(said)


def money(value, unit: str = "") -> str:
    value = Decimal(str(value))
    if unit in CANNOT_ADD:      # A rate of 0.55644 is not 0.56. Show what the document prints.
        text = f"{value:,f}"
        return text + "%" if unit == "percent" else ("-$" + text[1:] if text[0] == "-" else "$" + text) if unit.startswith("usd") else text
    text = f"{value:,.0f}" if value == value.to_integral_value() else f"{value:,.2f}".rstrip("0")
    text = "-$" + text[1:] if unit == "usd" and text.startswith("-") else ("$" + text if unit == "usd" else text)
    return text


def why_off(want: Want, unit: str, seen_elsewhere=None) -> str:
    """What the difference between ours and the document's most looks like."""
    found, number = want.found, want.number
    if not want.parts:
        return "There is no row in your file for that place, measure, category and period. Check their spelling."
    if seen_elsewhere:
        place, category, period, line = seen_elsewhere
        if want.category == "*" and not category and (place, period) == (want.parts[0][1], want.period):
            gap = number - found
            return (f"Your total row, line {line}, has the right number, so the categories are "
                    f"{money(abs(gap), unit)} {'short. A page or a row may be missing.' if gap > 0 else 'over. A subtotal may be counted as well as its parts.'}")
        if period != want.period:
            return (f"The document's number is the one you have for {period}, on line {line}. "
                    "Two years' columns may be swapped.")
        if place != want.parts[0][1]:
            return f"The document's number is the one you have for {place}, on line {line}. The two may be swapped."
        return f"The document's number is the one you have for \"{category or 'the total'}\", on line {line}."
    if found and number:
        ratio = found / number
        for power in (1000, 1_000_000, 100, 10):
            if abs(ratio - power) < Decimal(power) / 200:
                return f"Yours is {power:,} times too big."
            if abs(ratio * power - 1) < Decimal("0.005"):
                return (f"Yours is {power:,} times too small."
                        + (" The table may be printed in thousands." if power == 1000 else ""))
    gap = number - found
    for value, place, category, line in want.parts:
        if len(want.parts) > 1 and value and abs(gap + value) <= want.slack:
            return f"You are over by exactly the value of \"{category or place}\", line {line}. It may be counted twice."
    if want.kind == "total":
        more = "less" if gap > 0 else "more"
        rounding = f"Rounding could explain up to {money(want.slack, unit)}. " if len(want.parts) > 1 else ""
        return (f"Yours is {money(abs(gap), unit)} {more}. {rounding}"
                + ("A page or a row may be missing." if gap > 0 else "A subtotal may be counted as well as its parts."))
    return "Look at the document again and copy the number as printed."

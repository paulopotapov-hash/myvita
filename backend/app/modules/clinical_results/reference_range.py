"""Whether a numeric result falls outside its reference range ("30 – 100", "< 190").

One rule for the report (PDF and app) and for each result the app lists.
"""

import re

_NUMBER = r"[-+]?\d+(?:[.,]\d+)?"
_RANGE = re.compile(rf"^\s*({_NUMBER})\s*(?:-|–|—|a|até)\s*({_NUMBER})\s*$")
_BOUND = re.compile(rf"^\s*(<=|>=|≤|≥|<|>)\s*({_NUMBER})\s*$")


def _number(text: str) -> float | None:
    match = re.fullmatch(rf"\s*({_NUMBER})\s*", text)
    return float(match.group(1).replace(",", ".")) if match else None


def range_flag(value: str | None, reference_range: str | None) -> str | None:
    """'low' or 'high' when a numeric value falls outside a simple reference range
    ("30 – 100", "0,4 - 4,0", "< 190", "≥ 40"); None when in range or not comparable."""
    if value is None or reference_range is None:
        return None
    number = _number(value)
    if number is None:
        return None
    if match := _RANGE.match(reference_range):
        low, high = (float(group.replace(",", ".")) for group in match.groups())
        return "low" if number < low else "high" if number > high else None
    if match := _BOUND.match(reference_range):
        operator, limit_text = match.groups()
        limit = float(limit_text.replace(",", "."))
        if operator in {"<", "<=", "≤"}:
            return "high" if (number >= limit if operator == "<" else number > limit) else None
        return "low" if (number <= limit if operator == ">" else number < limit) else None
    return None

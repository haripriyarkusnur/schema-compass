"""Validate and coerce profile values against the field specs the MCP server publishes.

A value that cannot be coerced is rejected (and asked again); it is never guessed.
"""

from __future__ import annotations

import re
from typing import Any

YES = {"yes", "y", "true", "haan", "han", "ha", "हाँ", "हां", "हा", "ಹೌದು", "houdu", "hudu"}
NO = {"no", "n", "false", "nahi", "nahin", "नहीं", "नही", "ना", "ಇಲ್ಲ", "illa"}

# Kannada and Devanagari digits -> ASCII
_DIGITS = str.maketrans("०१२३४५६७८९೦೧೨೩೪೫೬೭೮೯", "01234567890123456789")


class CoercionError(ValueError):
    pass


def coerce(spec: dict[str, Any], value: Any) -> Any:
    t = spec.get("type")
    if value is None:
        raise CoercionError("empty")
    if t == "bool":
        if isinstance(value, bool):
            return value
        s = str(value).strip().casefold().rstrip(".!")
        if s in YES:
            return True
        if s in NO:
            return False
        raise CoercionError(f"expected yes/no, got {value!r}")
    if t in ("int", "float"):
        if isinstance(value, bool):
            raise CoercionError("expected a number")
        if isinstance(value, (int, float)):
            num = float(value)
        else:
            s = str(value).translate(_DIGITS).replace(",", "")
            nums = re.findall(r"-?\d+(?:\.\d+)?", s)
            if len(nums) != 1:
                raise CoercionError(f"expected one number, got {value!r}")
            num = float(nums[0])
        if num < 0:
            raise CoercionError("expected a non-negative number")
        if t == "int":
            if num != int(num):
                raise CoercionError("expected a whole number")
            return int(num)
        return num
    if t == "enum":
        s = str(value).strip().casefold()
        for choice in spec.get("choices") or []:
            if s == choice.casefold():
                return choice
        raise CoercionError(f"expected one of {spec.get('choices')}, got {value!r}")
    s = str(value).strip()
    if not s:
        raise CoercionError("empty")
    return s


def apply_updates(
    specs: dict[str, dict[str, Any]], profile: dict[str, Any], updates: dict[str, Any]
) -> tuple[dict[str, Any], dict[str, str]]:
    """Return (new profile, rejected {field: reason}). Unknown fields are rejected."""
    new = dict(profile)
    rejected: dict[str, str] = {}
    for field, raw in updates.items():
        spec = specs.get(field)
        if spec is None:
            rejected[field] = "unknown field"
            continue
        try:
            new[field] = coerce(spec, raw)
        except CoercionError as e:
            rejected[field] = str(e)
    return new, rejected

"""Document pre-flight check: catch mismatches before a form is rejected.

Input is the fields already extracted from each document (by OCR + LLM, or typed
in). Documents are cross-checked only against documents of the same ``subject``
(e.g. the applicant's Aadhaar vs. the applicant's passbook, never against a
child's birth certificate).
"""

from __future__ import annotations

import re
import string
import unicodedata
from datetime import date, datetime
from difflib import SequenceMatcher
from itertools import combinations
from typing import Any, Literal

from pydantic import BaseModel, Field

from .engine import needed_documents
from .kb import KnowledgeBase

Severity = Literal["error", "warning"]

NAME_SIMILARITY_WARN = 0.85
ADDRESS_SIMILARITY_WARN = 0.80

DATE_FORMATS = (
    "%d/%m/%Y",
    "%d-%m-%Y",
    "%d.%m.%Y",
    "%Y-%m-%d",
    "%Y/%m/%d",
    "%d %b %Y",
    "%d %B %Y",
    "%d-%b-%Y",
    "%b %d, %Y",
    "%B %d, %Y",
    "%d/%m/%y",
)

GENDER_MAP = {
    "m": "male",
    "male": "male",
    "man": "male",
    "पुरुष": "male",
    "ಪುರುಷ": "male",
    "f": "female",
    "female": "female",
    "woman": "female",
    "महिला": "female",
    "स्त्री": "female",
    "ಮಹಿಳೆ": "female",
    "ಸ್ತ್ರೀ": "female",
    "t": "transgender",
    "tg": "transgender",
    "transgender": "transgender",
    "other": "other",
    "o": "other",
}


class DocumentInput(BaseModel):
    doc_type: str
    subject: str = "applicant"
    fields: dict[str, Any] = Field(default_factory=dict)


class Finding(BaseModel):
    code: str
    severity: Severity
    field: str
    documents: list[str]
    values: list[Any]
    message: str


class PreflightResult(BaseModel):
    ready_to_submit: bool
    findings: list[Finding]
    missing_documents: list[str]
    checked_documents: list[str]


# --------------------------------------------------------------------------- normalisers


def normalise_text(s: str) -> str:
    s = unicodedata.normalize("NFKC", str(s)).casefold()
    s = s.translate(str.maketrans({c: " " for c in string.punctuation}))
    return re.sub(r"\s+", " ", s).strip()


def parse_date(value: Any) -> date | int | None:
    """Parse a date in common Indian document formats. Year-only returns an int."""
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    s = re.sub(r"\s+", " ", str(value)).strip()
    if re.fullmatch(r"(19|20)\d{2}", s):
        return int(s)
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return None


def normalise_gender(value: Any) -> str | None:
    if value is None:
        return None
    return GENDER_MAP.get(str(value).strip().casefold())


# --------------------------------------------------------------------------- comparators


def _label(i: int, d: DocumentInput) -> str:
    return f"{d.doc_type}#{i}" if d.doc_type else f"document#{i}"


def _compare_name(a: str, b: str) -> tuple[str, Severity, str] | None:
    na, nb = normalise_text(a), normalise_text(b)
    if na == nb:
        return None
    if sorted(na.split()) == sorted(nb.split()):
        return ("NAME_ORDER", "warning", "Same name with words in a different order")
    ratio = SequenceMatcher(None, na, nb).ratio()
    if ratio >= NAME_SIMILARITY_WARN:
        return ("NAME_SIMILAR", "warning", f"Names differ slightly (similarity {ratio:.2f})")
    return ("NAME_MISMATCH", "error", f"Names do not match (similarity {ratio:.2f})")


MONTH_FIRST_FORMATS = ("%m/%d/%Y", "%m-%d-%Y", "%m.%d.%Y")


def parse_month_first(value: Any) -> date | None:
    """A date that is only valid as MM/DD/YYYY (Indian documents use DD/MM/YYYY)."""
    s = re.sub(r"\s+", " ", str(value)).strip()
    for fmt in MONTH_FIRST_FORMATS:
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return None


def _compare_dob(a: Any, b: Any) -> tuple[str, Severity, str] | None:
    da, db = parse_date(a), parse_date(b)
    if (da is None) != (db is None) and parse_month_first(a if da is None else b):
        return (
            "DOB_MISMATCH",
            "error",
            "Dates of birth differ: one is only a valid date in month/day order (day and month swapped?)",
        )
    if da is None or db is None:
        return ("DOB_UNPARSEABLE", "warning", "Could not read one of the dates of birth")
    if isinstance(da, int) or isinstance(db, int):
        ya = da if isinstance(da, int) else da.year
        yb = db if isinstance(db, int) else db.year
        if ya != yb:
            return ("DOB_MISMATCH", "error", f"Birth years differ ({ya} vs {yb})")
        return None
    if da != db:
        return ("DOB_MISMATCH", "error", f"Dates of birth differ ({da} vs {db})")
    return None


def _compare_gender(a: Any, b: Any) -> tuple[str, Severity, str] | None:
    ga, gb = normalise_gender(a), normalise_gender(b)
    if ga is None or gb is None:
        return ("GENDER_UNREADABLE", "warning", "Could not read one of the gender values")
    if ga != gb:
        return ("GENDER_MISMATCH", "error", f"Gender differs ({ga} vs {gb})")
    return None


def _compare_address(a: Any, b: Any) -> tuple[str, Severity, str] | None:
    ta, tb = set(normalise_text(a).split()), set(normalise_text(b).split())
    if not ta or not tb:
        return None
    # Overlap relative to the shorter address: one document often abbreviates.
    overlap = len(ta & tb) / min(len(ta), len(tb))
    if overlap < ADDRESS_SIMILARITY_WARN:
        return ("ADDRESS_MISMATCH", "warning", f"Addresses look different (overlap {overlap:.2f})")
    return None


COMPARATORS = {
    "name": _compare_name,
    "dob": _compare_dob,
    "gender": _compare_gender,
    "address": _compare_address,
}


def _present(v: Any) -> bool:
    return v is not None and str(v).strip() != ""


def preflight(
    documents: list[DocumentInput | dict],
    kb: KnowledgeBase | None = None,
    scheme_ids: list[str] | None = None,
) -> PreflightResult:
    docs = [
        d if isinstance(d, DocumentInput) else DocumentInput.model_validate(d) for d in documents
    ]
    findings: list[Finding] = []

    by_subject: dict[str, list[tuple[int, DocumentInput]]] = {}
    for i, d in enumerate(docs):
        by_subject.setdefault(d.subject, []).append((i, d))

    for group in by_subject.values():
        for field, compare in COMPARATORS.items():
            for (i, a), (j, b) in combinations(group, 2):
                va, vb = a.fields.get(field), b.fields.get(field)
                if not (_present(va) and _present(vb)):
                    continue
                result = compare(va, vb)
                if result:
                    code, sev, msg = result
                    la, lb = _label(i, a), _label(j, b)
                    findings.append(
                        Finding(
                            code=code,
                            severity=sev,
                            field=field,
                            documents=[la, lb],
                            values=[va, vb],
                            message=f"{msg}: {la} has {va!r}, {lb} has {vb!r}.",
                        )
                    )

    missing: list[str] = []
    if kb is not None and scheme_ids:
        provided = {d.doc_type for d in docs}
        required: set[str] = set()
        for sid in scheme_ids:
            required |= needed_documents(kb, kb.get_scheme(sid).required_documents)
        missing = sorted(required - provided)
        for m in missing:
            findings.append(
                Finding(
                    code="MISSING_DOCUMENT",
                    severity="error",
                    field="document",
                    documents=[m],
                    values=[],
                    message=f"Required document not provided: {kb.get_document(m).name}.",
                )
            )

    has_error = any(f.severity == "error" for f in findings)
    return PreflightResult(
        ready_to_submit=not has_error and not missing,
        findings=findings,
        missing_documents=missing,
        checked_documents=[_label(i, d) for i, d in enumerate(docs)],
    )

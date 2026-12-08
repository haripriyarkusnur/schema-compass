"""Deterministic diagnosis of rejected applications and failed benefit payments.

The user pastes the status message they were shown (portal, bank SMS, office). We match
it against known causes in ``data/failures.yaml`` by phrase matching: the phrase's words
must appear in order, with at most ``MAX_GAP`` other words between neighbours ("Aadhaar
is not seeded" matches "aadhaar not seeded"; "Aadhaar seeded: yes, account not active"
does not). No LLM, so a
message is either recognised with the phrases that matched, or reported as not
recognised. Never guessed.
"""

from __future__ import annotations

import re

from .loader import Catalog
from .models import Diagnosis, DiagnosisMatch, FailureCause, FixStepOut, LocalText

# Spelling variants seen in status messages, mapped to one canonical token sequence.
_CANON = [
    (re.compile(r"\baadha+r\b|\badhaar\b|\badhar\b"), "aadhaar"),
    (re.compile(r"\be[\s\-]?kyc\b"), "ekyc"),
    (re.compile(r"\ba/?c\b"), "account"),
    (re.compile(r"\bunseeded\b"), "not seeded"),
    (re.compile(r"\binactive\b|\binoperative\b"), "inactive"),
]
_NON_WORD = re.compile(r"[^\w]+", re.UNICODE)
MAX_GAP = 2


def normalize(text: str) -> list[str]:
    s = text.casefold()
    for pat, rep in _CANON:
        s = pat.sub(rep, s)
    return [w for w in _NON_WORD.sub(" ", s).split() if w]


def _loc(t: LocalText, lang: str) -> str:
    return t.get(lang) or t["en"]


def phrase_in(phrase: list[str], words: list[str], max_gap: int = MAX_GAP) -> bool:
    """True if ``phrase`` occurs in ``words`` in order, neighbours at most ``max_gap`` apart."""
    if not phrase:
        return False

    def rest(k: int, pos: int) -> bool:
        if k == len(phrase):
            return True
        for j in range(pos + 1, min(len(words), pos + 2 + max_gap)):
            if words[j] == phrase[k] and rest(k + 1, j):
                return True
        return False

    return any(w == phrase[0] and rest(1, i) for i, w in enumerate(words))


def match_cause(cause: FailureCause, words: list[str]) -> list[str]:
    """Phrases of ``cause`` found in the (normalised) message."""
    return [p for p in cause.match if phrase_in(normalize(p), words)]


def diagnose(
    catalog: Catalog, message: str, scheme_id: str | None = None, lang: str = "en"
) -> Diagnosis:
    words = normalize(message)
    found: list[DiagnosisMatch] = []
    for cause in catalog.failures.values():
        if scheme_id and cause.applies_to and scheme_id not in cause.applies_to:
            continue
        hits = match_cause(cause, words)
        if not hits:
            continue
        steps = []
        for i, st in enumerate(cause.fix_steps, 1):
            office = catalog.offices.get(st.office) if st.office else None
            doc = catalog.documents.get(st.document) if st.document else None
            steps.append(
                FixStepOut(
                    order=i,
                    text=_loc(st.text, lang),
                    office=office.name if office else None,
                    office_url=office.url if office else None,
                    document=doc.name if doc else None,
                    document_id=doc.id if doc else None,
                )
            )
        found.append(
            DiagnosisMatch(
                cause_id=cause.id,
                title=_loc(cause.title, lang),
                stage=cause.stage,
                explanation=_loc(cause.explanation, lang),
                fix_steps=steps,
                matched_phrases=hits,
                # longer matched phrases are more specific evidence
                score=sum(len(normalize(h)) for h in hits),
                applies_to=cause.applies_to,
                verified=cause.verified,
                source=cause.source,
            )
        )
    found.sort(key=lambda m: (-m.score, m.cause_id))
    return Diagnosis(message=message, recognized=bool(found), matches=found)

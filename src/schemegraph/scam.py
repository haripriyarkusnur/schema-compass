"""Deterministic scam check for messages, calls and links about welfare schemes.

Finds warning signs listed in ``data/scams.yaml`` (OTP requests, fees, remote-access
apps, look-alike links, ...). No LLM: each sign is shown with the words or link that
triggered it. Finding nothing is reported as ``none_found``, never as "safe".

The same algorithm runs in the browser for offline use (frontend/src/offline/scam.ts);
``scripts/export_offline.py`` writes parity fixtures so the two cannot drift apart.
"""

from __future__ import annotations

import re
import unicodedata

from .loader import Catalog
from .models import LinkCheck, LocalText, ScamCheck, ScamConfig, ScamFlagHit

MAX_GAP = 2
NEG_BEFORE = 3  # a negation this many words before a phrase cancels it
NEG_AFTER = 2  # ... or this many words after it ("OTP share mat karo")

_CANON = [
    (re.compile("₹"), " rs "),
    (re.compile(r"\b(?:rupees|rupee|rupaye|rupay)\b"), " rs "),
    (re.compile("रुपये|रुपए|रुपया|ರೂಪಾಯಿ"), " rs "),
    (re.compile(r"\b(?:do\s+not|don['’]?t|didn['’]?t|never\s+ever)\b"), " not "),
]

_TLDS = (
    "com|in|net|org|info|xyz|top|online|site|link|ly|me|co|app|io|live|club|shop|biz|cc|"
    "at|gd|gl|id|tk|ml|ga|cf|gq|buzz|icu|vip|cn|ru|website|click"
)
URL_RE = re.compile(rf"(?:https?://)?(?:[a-z0-9-]+\.)+(?:{_TLDS})(?![a-z0-9-])(?:/[^\s]*)?")

RANK = {"high": 3, "medium": 2, "low": 1}


def tokens(text: str) -> list[str]:
    """Lower-case words; letters, combining marks (Indic vowel signs) and digits only."""
    s = text.lower()
    for pat, rep in _CANON:
        s = pat.sub(rep, s)
    out, cur = [], []
    for ch in s:
        if unicodedata.category(ch)[0] in "LMN":
            cur.append(ch)
        elif cur:
            out.append("".join(cur))
            cur = []
    if cur:
        out.append("".join(cur))
    return out


def find_phrase(phrase: list[str], words: list[str], negations: set[str]) -> tuple[int, int] | None:
    """First (start, end) where ``phrase`` occurs in order (gaps <= MAX_GAP) and is not
    negated by a nearby negation word."""
    if not phrase:
        return None

    def end_from(k: int, pos: int) -> int | None:
        if k == len(phrase):
            return pos
        for j in range(pos + 1, min(len(words), pos + 2 + MAX_GAP)):
            if words[j] == phrase[k]:
                e = end_from(k + 1, j)
                if e is not None:
                    return e
        return None

    for i, w in enumerate(words):
        if w != phrase[0]:
            continue
        e = end_from(1, i)
        if e is None:
            continue
        around = words[max(0, i - NEG_BEFORE) : i] + words[e + 1 : e + 1 + NEG_AFTER]
        if negations.intersection(around):
            continue
        return i, e
    return None


def classify_host(host: str, cfg: ScamConfig) -> str:
    if any(host == s or host.endswith("." + s) for s in cfg.official_suffixes):
        return "official"
    if host in cfg.short_link_hosts:
        return "short"
    if any(w in host for w in cfg.lookalike_words):
        return "lookalike"
    return "unofficial"


def find_links(text: str, cfg: ScamConfig) -> list[LinkCheck]:
    seen: dict[str, LinkCheck] = {}
    for m in URL_RE.finditer(text.lower()):
        url = m.group(0).rstrip(".,);:!?'\"")
        host = re.sub(r"^https?://", "", url).split("/")[0]
        host = host.removeprefix("www.")
        if url in seen:
            continue
        kind = classify_host(host, cfg)
        seen[url] = LinkCheck(url=url, host=host, official=kind == "official", kind=kind)
    return list(seen.values())


def _loc(t: LocalText, lang: str) -> str:
    return t.get(lang) or t["en"]


def check_message(catalog: Catalog, message: str, lang: str = "en") -> ScamCheck:
    cfg = catalog.scams
    if cfg is None:
        raise ValueError("no scam data (data/scams.yaml) in this knowledge base")
    words = tokens(message)
    negations = {t for n in cfg.negations for t in tokens(n)}
    hits: list[ScamFlagHit] = []
    for flag in cfg.flags:
        evidence = []
        for phrases in flag.phrases.values():  # every language: people mix them
            for p in phrases:
                if p not in evidence and find_phrase(tokens(p), words, negations):
                    evidence.append(p)
        if evidence:
            hits.append(
                ScamFlagHit(
                    id=flag.id,
                    severity=flag.severity,
                    title=_loc(flag.title, lang),
                    why=_loc(flag.why, lang),
                    evidence=evidence,
                )
            )
    links = find_links(message, cfg)
    link_text = {f.id: f for f in cfg.link_flags}
    for kind in ("short", "lookalike", "unofficial"):
        found = [lk.url for lk in links if lk.kind == kind]
        if found and kind in link_text:
            f = link_text[kind]
            hits.append(
                ScamFlagHit(
                    id=f"{kind}_link",
                    severity=f.severity,
                    title=_loc(f.title, lang),
                    why=_loc(f.why, lang),
                    evidence=found,
                )
            )
    hits.sort(key=lambda h: (-RANK[h.severity], h.id))
    risk = hits[0].severity if hits else "none_found"
    report = [
        {
            "id": c.id,
            "name": _loc(c.name, lang),
            "how": _loc(c.how, lang),
            "url": c.url,
            "phone": c.phone,
            "verified": c.verified,
        }
        for c in catalog.channels.values()
        if "scam" in c.use_for
    ]
    return ScamCheck(
        risk=risk,
        flags=hits,
        links=links,
        advice=[_loc(a, lang) for a in cfg.advice],
        report=report,
    )

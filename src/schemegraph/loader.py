"""Load and validate the YAML knowledge base.

Layout of a data directory::

    documents.yaml       # offices + documents
    fields.yaml          # profile fields the rules may reference
    schemes/*.yaml       # one scheme per file; files starting with "_" are ignored
    failures.yaml        # optional: known rejection / payment-failure causes and fixes
    scams.yaml           # optional: fraud warning signs, official domains, advice
    channels.yaml        # optional: official places to report fraud / send a grievance
"""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

import networkx as nx
import yaml
from pydantic import ValidationError

from .models import (
    Document,
    FailureCause,
    FieldSpec,
    Office,
    ReportChannel,
    ScamConfig,
    Scheme,
)

DEFAULT_DATA_DIR = Path(__file__).resolve().parents[2] / "data"


class DataError(ValueError):
    """The knowledge base on disk is invalid."""


@dataclass
class Catalog:
    offices: dict[str, Office] = field(default_factory=dict)
    documents: dict[str, Document] = field(default_factory=dict)
    fields: dict[str, FieldSpec] = field(default_factory=dict)
    schemes: dict[str, Scheme] = field(default_factory=dict)
    failures: dict[str, FailureCause] = field(default_factory=dict)
    scams: ScamConfig | None = None
    channels: dict[str, ReportChannel] = field(default_factory=dict)
    data_dir: Path | None = None


def data_dir_from_env() -> Path:
    return Path(os.environ.get("SCHEME_DATA_DIR") or DEFAULT_DATA_DIR)


def _read_yaml(path: Path):
    try:
        with path.open(encoding="utf-8") as fh:
            return yaml.safe_load(fh)
    except yaml.YAMLError as exc:
        raise DataError(f"{path}: invalid YAML: {exc}") from exc


def _build(model, raw, where: str):
    try:
        return model.model_validate(raw)
    except ValidationError as exc:
        raise DataError(f"{where}: {exc}") from exc


def _find_cycle(edges: dict[str, list[str]]) -> list[str] | None:
    g = nx.DiGraph()
    for src, dsts in edges.items():
        g.add_node(src)
        for d in dsts:
            g.add_edge(src, d)
    try:
        cycle = nx.find_cycle(g)
    except nx.NetworkXNoCycle:
        return None
    return [u for u, _ in cycle] + [cycle[0][0]]


def load_catalog(data_dir: str | Path | None = None) -> Catalog:
    root = Path(data_dir) if data_dir else data_dir_from_env()
    if not root.is_dir():
        raise DataError(f"data directory not found: {root}")
    cat = Catalog(data_dir=root)

    # ---- offices + documents
    docs_path = root / "documents.yaml"
    if not docs_path.exists():
        raise DataError(f"missing {docs_path}")
    raw = _read_yaml(docs_path) or {}
    for i, o in enumerate(raw.get("offices") or []):
        office = _build(Office, o, f"{docs_path}: offices[{i}]")
        if office.id in cat.offices:
            raise DataError(f"{docs_path}: duplicate office id {office.id!r}")
        cat.offices[office.id] = office
    for i, d in enumerate(raw.get("documents") or []):
        doc = _build(Document, d, f"{docs_path}: documents[{i}]")
        if doc.id in cat.documents:
            raise DataError(f"{docs_path}: duplicate document id {doc.id!r}")
        cat.documents[doc.id] = doc

    for doc in cat.documents.values():
        if doc.issued_by not in cat.offices:
            raise DataError(f"document {doc.id!r}: unknown office {doc.issued_by!r}")
        for dep in doc.requires_documents:
            if dep not in cat.documents:
                raise DataError(f"document {doc.id!r}: requires unknown document {dep!r}")
    cycle = _find_cycle({d.id: d.requires_documents for d in cat.documents.values()})
    if cycle:
        raise DataError(f"document dependency cycle: {' -> '.join(cycle)}")

    # ---- fields
    fields_path = root / "fields.yaml"
    if fields_path.exists():
        for i, f in enumerate((_read_yaml(fields_path) or {}).get("fields") or []):
            spec = _build(FieldSpec, f, f"{fields_path}: fields[{i}]")
            if spec.id in cat.fields:
                raise DataError(f"{fields_path}: duplicate field id {spec.id!r}")
            cat.fields[spec.id] = spec

    for spec in cat.fields.values():
        if spec.derive and spec.derive.field and spec.derive.field not in cat.fields:
            raise DataError(f"field {spec.id!r}: derives from unknown field {spec.derive.field!r}")

    # ---- schemes
    scheme_dir = root / "schemes"
    files = sorted(p for p in scheme_dir.glob("*.y*ml") if not p.name.startswith("_"))
    for path in files:
        raw_scheme = _read_yaml(path)
        if not isinstance(raw_scheme, dict):
            raise DataError(f"{path}: expected a mapping describing one scheme")
        scheme = _build(Scheme, raw_scheme, str(path))
        if scheme.id in cat.schemes:
            raise DataError(f"{path}: duplicate scheme id {scheme.id!r}")
        cat.schemes[scheme.id] = scheme

    for s in cat.schemes.values():
        for d in s.required_documents:
            if d not in cat.documents:
                raise DataError(f"scheme {s.id!r}: requires unknown document {d!r}")
        for p in s.prerequisite_schemes:
            if p not in cat.schemes:
                raise DataError(f"scheme {s.id!r}: unknown prerequisite scheme {p!r}")
        for c in s.conflicts_with:
            if c not in cat.schemes:
                raise DataError(f"scheme {s.id!r}: conflicts with unknown scheme {c!r}")
        if cat.fields:
            for r in s.rules:
                if r.field not in cat.fields:
                    raise DataError(
                        f"scheme {s.id!r} rule {r.id!r}: unknown field {r.field!r} "
                        f"(declare it in fields.yaml)"
                    )
    cycle = _find_cycle({s.id: s.prerequisite_schemes for s in cat.schemes.values()})
    if cycle:
        raise DataError(f"prerequisite cycle: {' -> '.join(cycle)}")

    # ---- failure causes (optional)
    fail_path = root / "failures.yaml"
    if fail_path.exists():
        for i, f in enumerate((_read_yaml(fail_path) or {}).get("failures") or []):
            cause = _build(FailureCause, f, f"{fail_path}: failures[{i}]")
            if cause.id in cat.failures:
                raise DataError(f"{fail_path}: duplicate failure id {cause.id!r}")
            for sid in cause.applies_to:
                if sid not in cat.schemes:
                    raise DataError(f"failure {cause.id!r}: unknown scheme {sid!r}")
            for st in cause.fix_steps:
                if st.office and st.office not in cat.offices:
                    raise DataError(f"failure {cause.id!r}: unknown office {st.office!r}")
                if st.document and st.document not in cat.documents:
                    raise DataError(f"failure {cause.id!r}: unknown document {st.document!r}")
            cat.failures[cause.id] = cause

    # ---- fraud warning signs and official reporting / grievance channels (optional)
    scam_path = root / "scams.yaml"
    if scam_path.exists():
        cat.scams = _build(ScamConfig, _read_yaml(scam_path) or {}, str(scam_path))
        ids = [f.id for f in cat.scams.flags]
        if len(set(ids)) != len(ids):
            raise DataError(f"{scam_path}: duplicate flag ids")
    chan_path = root / "channels.yaml"
    if chan_path.exists():
        for i, c in enumerate((_read_yaml(chan_path) or {}).get("channels") or []):
            ch = _build(ReportChannel, c, f"{chan_path}: channels[{i}]")
            if ch.id in cat.channels:
                raise DataError(f"{chan_path}: duplicate channel id {ch.id!r}")
            cat.channels[ch.id] = ch
    return cat

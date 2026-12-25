from __future__ import annotations

import shutil
from pathlib import Path

import pytest
import yaml

from schemegraph.graph import EDGE_TYPES, build_graph, cypher_literal, to_cypher
from schemegraph.kb import InMemoryKB
from schemegraph.loader import DataError, load_catalog

from .conftest import FIXTURE_KB, REAL_DATA


@pytest.fixture
def tmp_kb(tmp_path: Path) -> Path:
    dst = tmp_path / "kb"
    shutil.copytree(FIXTURE_KB, dst)
    return dst


def _edit_yaml(path: Path, fn):
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    fn(data)
    path.write_text(yaml.safe_dump(data, allow_unicode=True), encoding="utf-8")


def test_fixture_loads_and_ignores_underscore_files(catalog):
    assert set(catalog.schemes) == {
        "base_scheme",
        "bank_scheme",
        "income_scheme",
        "alt_income_scheme",
        "farmer_scheme",
    }


def test_unknown_document_reference(tmp_kb):
    _edit_yaml(
        tmp_kb / "schemes" / "base_scheme.yaml", lambda d: d["required_documents"].append("ghost")
    )
    with pytest.raises(DataError, match="unknown document 'ghost'"):
        load_catalog(tmp_kb)


def test_unknown_prerequisite_reference(tmp_kb):
    _edit_yaml(
        tmp_kb / "schemes" / "base_scheme.yaml", lambda d: d.update(prerequisite_schemes=["ghost"])
    )
    with pytest.raises(DataError, match="unknown prerequisite"):
        load_catalog(tmp_kb)


def test_unknown_conflict_reference(tmp_kb):
    _edit_yaml(
        tmp_kb / "schemes" / "base_scheme.yaml", lambda d: d.update(conflicts_with=["ghost"])
    )
    with pytest.raises(DataError, match="conflicts with unknown"):
        load_catalog(tmp_kb)


def test_unknown_field_reference(tmp_kb):
    _edit_yaml(
        tmp_kb / "schemes" / "base_scheme.yaml", lambda d: d["rules"][0].update(field="shoe_size")
    )
    with pytest.raises(DataError, match="unknown field"):
        load_catalog(tmp_kb)


def test_duplicate_scheme_id(tmp_kb):
    shutil.copy(tmp_kb / "schemes" / "base_scheme.yaml", tmp_kb / "schemes" / "copy.yaml")
    with pytest.raises(DataError, match="duplicate scheme id"):
        load_catalog(tmp_kb)


def test_document_dependency_cycle(tmp_kb):
    def make_cycle(d):
        for doc in d["documents"]:
            if doc["id"] == "id_card":
                doc["requires_documents"] = ["income_cert"]

    _edit_yaml(tmp_kb / "documents.yaml", make_cycle)
    with pytest.raises(DataError, match="document dependency cycle"):
        load_catalog(tmp_kb)


def test_prerequisite_cycle(tmp_kb):
    _edit_yaml(
        tmp_kb / "schemes" / "base_scheme.yaml",
        lambda d: d.update(prerequisite_schemes=["farmer_scheme"]),
    )
    with pytest.raises(DataError, match="prerequisite cycle"):
        load_catalog(tmp_kb)


def test_invalid_rule_reports_file(tmp_kb):
    _edit_yaml(
        tmp_kb / "schemes" / "base_scheme.yaml", lambda d: d["rules"][0].update(op="between")
    )
    with pytest.raises(DataError, match="base_scheme.yaml"):
        load_catalog(tmp_kb)


# ------------------------------------------------------------------ graph


def test_graph_is_typed(catalog):
    g = build_graph(catalog)
    labels = {a["label"] for _, a in g.nodes(data=True)}
    assert labels == {"Scheme", "Rule", "Document", "Office"}
    types = {a["type"] for *_, a in g.edges(data=True)}
    assert types == set(EDGE_TYPES)
    assert g.has_edge("Scheme:bank_scheme", "Scheme:base_scheme", key="PREREQUISITE")
    assert g.has_edge("Document:bank_account", "Document:id_card", key="REQUIRES_DOC")
    assert g.has_edge("Document:id_card", "Office:office_a", key="ISSUED_BY")


def test_cypher_literal_escaping():
    assert cypher_literal("O'Brien\\x") == "'O\\'Brien\\\\x'"
    assert cypher_literal([1, True, None]) == "[1, true, null]"


def test_cypher_export_fixture(catalog):
    stmts = to_cypher(build_graph(catalog))
    assert any(s.startswith("MERGE (n:Scheme {id: 'bank_scheme'})") for s in stmts)
    assert any("MERGE (a)-[r:PREREQUISITE]->(b)" in s for s in stmts)


# ------------------------------------------------------------------ real seed data


def test_real_data_loads_and_exports_cypher():
    cat = load_catalog(REAL_DATA)
    assert {"pm_kisan", "sukanya_samriddhi", "atal_pension", "pmjjby", "pmsby", "pm_sym"} <= set(
        cat.schemes
    )
    assert len(cat.schemes) == len(list((REAL_DATA / "schemes").glob("[!_]*.yaml")))
    assert "_template" not in cat.schemes and "example_scheme" not in cat.schemes
    stmts = to_cypher(build_graph(cat))
    assert len(stmts) > 20
    assert InMemoryKB(cat).document_closure(["bank_passbook"]) == {"bank_passbook", "aadhaar"}


def test_real_seed_data_is_marked_unverified():
    """Seed data was not verified against official sources; it must say so."""
    cat = load_catalog(REAL_DATA)
    for s in cat.schemes.values():
        assert s.verified is False
        assert all(r.source.is_todo for r in s.rules)

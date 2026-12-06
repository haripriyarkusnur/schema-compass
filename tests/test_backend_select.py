from __future__ import annotations

import pytest

from schemegraph.kb import InMemoryKB, KnowledgeBase, load_kb

from .conftest import FIXTURE_KB


def test_default_backend_is_memory(monkeypatch):
    monkeypatch.delenv("GRAPH_BACKEND", raising=False)
    kb = load_kb(str(FIXTURE_KB))
    assert isinstance(kb, InMemoryKB)
    assert isinstance(kb, KnowledgeBase)


def test_unknown_backend_rejected():
    with pytest.raises(ValueError, match="GRAPH_BACKEND"):
        load_kb(str(FIXTURE_KB), backend="sqlite")


def test_neo4j_backend_satisfies_interface():
    pytest.importorskip("neo4j")
    from schemegraph.neo4j_backend import Neo4jKB

    for name in (
        "list_schemes",
        "get_scheme",
        "get_document",
        "get_office",
        "list_fields",
        "document_closure",
        "document_dependencies",
        "prerequisite_closure",
    ):
        assert callable(getattr(Neo4jKB, name))

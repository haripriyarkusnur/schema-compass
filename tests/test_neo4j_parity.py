"""Memory and Neo4j backends must return identical decisions and plans.

Skipped unless a Neo4j instance is reachable (NEO4J_URI / NEO4J_USER / NEO4J_PASSWORD).
WARNING: loads the real data/ knowledge base into that instance (Scheme/Rule/Document/Office
labels are reset).
"""

from __future__ import annotations

import os
import sys

import pytest
import yaml

from schemegraph import engine
from schemegraph.kb import InMemoryKB
from schemegraph.loader import load_catalog

from .conftest import REAL_DATA, ROOT

pytestmark = pytest.mark.neo4j

neo4j = pytest.importorskip("neo4j")


@pytest.fixture(scope="module")
def neo4j_kb():
    from schemegraph.neo4j_backend import Neo4jKB

    uri = os.environ.get("NEO4J_URI", "bolt://localhost:7687")
    auth = (
        os.environ.get("NEO4J_USER", "neo4j"),
        os.environ.get("NEO4J_PASSWORD", "schemecompass"),
    )
    driver = neo4j.GraphDatabase.driver(uri, auth=auth, connection_timeout=3)
    try:
        driver.verify_connectivity()
    except Exception as exc:  # noqa: BLE001
        driver.close()
        pytest.skip(f"Neo4j not available at {uri}: {exc}")
    sys.path.insert(0, str(ROOT / "scripts"))
    from load_neo4j import load

    load(str(REAL_DATA), reset=True, driver=driver)
    kb = Neo4jKB(driver, fields=list(load_catalog(REAL_DATA).fields.values()))
    yield kb
    driver.close()


def _profiles() -> list[dict]:
    path = REAL_DATA / "eval" / "profiles.yaml"
    extra = [{}, {"age": 30, "is_indian_citizen": True, "has_savings_bank_account": False}]
    if not path.exists():
        return extra
    return [
        p["profile"] for p in yaml.safe_load(path.read_text(encoding="utf-8"))["profiles"]
    ] + extra


def test_backends_identical(neo4j_kb):
    mem = InMemoryKB(load_catalog(REAL_DATA))
    assert [s.model_dump() for s in mem.list_schemes()] == [
        s.model_dump() for s in neo4j_kb.list_schemes()
    ]
    for profile in _profiles():
        a = [d.model_dump() for d in engine.evaluate_all(mem, profile)]
        b = [d.model_dump() for d in engine.evaluate_all(neo4j_kb, profile)]
        assert a == b, profile
        assert engine.near_misses(mem, profile) == engine.near_misses(neo4j_kb, profile)
    ids = [s.id for s in mem.list_schemes()]
    for held in ([], ["aadhaar"], ["bank_passbook"]):
        assert engine.plan(mem, ids, held) == engine.plan(neo4j_kb, ids, held)
    assert mem.document_closure(["bank_passbook"]) == neo4j_kb.document_closure(["bank_passbook"])

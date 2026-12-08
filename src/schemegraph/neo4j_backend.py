"""Cypher-backed KnowledgeBase.

Schemes, rules, documents and offices are read from Neo4j and graph traversals
(document and prerequisite closures) run as variable-length Cypher path queries.
Rule *evaluation* stays in Python (:mod:`schemegraph.engine`), so the memory and
Neo4j backends must produce identical decisions; ``tests/test_neo4j_parity.py``
checks that.

Profile field descriptions (fields.yaml) are configuration rather than graph data
and are still read from SCHEME_DATA_DIR.

Env: NEO4J_URI (bolt://localhost:7687), NEO4J_USER (neo4j), NEO4J_PASSWORD.
"""

from __future__ import annotations

import json
import os
from datetime import date

from .kb import UnknownIdError
from .loader import load_catalog
from .models import Document, FieldSpec, Office, Rule, Scheme, Source

_SCHEME_QUERY = """
MATCH (s:Scheme {id: $id})
OPTIONAL MATCH (s)-[:ELIGIBLE_IF]->(r:Rule)
WITH s, r ORDER BY r.position
WITH s, collect(r) AS rules
OPTIONAL MATCH (s)-[rd:REQUIRES_DOC]->(d:Document)
WITH s, rules, d, rd ORDER BY rd.position
WITH s, rules, collect(d.id) AS docs
OPTIONAL MATCH (s)-[rp:PREREQUISITE]->(p:Scheme)
WITH s, rules, docs, p, rp ORDER BY rp.position
WITH s, rules, docs, collect(p.id) AS prereqs
OPTIONAL MATCH (s)-[rc:CONFLICTS_WITH]->(c:Scheme)
WITH s, rules, docs, prereqs, c, rc ORDER BY rc.position
RETURN s, rules, docs, prereqs, collect(c.id) AS conflicts
"""

_DOCUMENT_QUERY = """
MATCH (d:Document {id: $id})-[:ISSUED_BY]->(o:Office)
OPTIONAL MATCH (d)-[rd:REQUIRES_DOC]->(x:Document)
WITH d, o, x, rd ORDER BY rd.position
RETURN d, o.id AS office, collect(x.id) AS requires
"""

_DOC_CLOSURE_QUERY = """
MATCH (d:Document) WHERE d.id IN $ids
OPTIONAL MATCH (d)-[:REQUIRES_DOC*1..]->(x:Document)
RETURN collect(DISTINCT d.id) AS roots, collect(DISTINCT x.id) AS deps
"""

_PREREQ_CLOSURE_QUERY = """
MATCH (s:Scheme) WHERE s.id IN $ids
OPTIONAL MATCH (s)-[:PREREQUISITE*1..]->(p:Scheme)
RETURN collect(DISTINCT s.id) AS roots, collect(DISTINCT p.id) AS deps
"""


class Neo4jKB:
    def __init__(self, driver, database: str | None = None, fields: list[FieldSpec] | None = None):
        self._driver = driver
        self._database = database
        self._fields = sorted(fields or [], key=lambda f: f.id)
        self._scheme_cache: dict[str, Scheme] = {}
        self._doc_cache: dict[str, Document] = {}

    @classmethod
    def from_env(cls) -> Neo4jKB:
        from neo4j import GraphDatabase

        driver = GraphDatabase.driver(
            os.environ.get("NEO4J_URI", "bolt://localhost:7687"),
            auth=(
                os.environ.get("NEO4J_USER", "neo4j"),
                os.environ.get("NEO4J_PASSWORD", "password"),
            ),
        )
        driver.verify_connectivity()
        fields = list(load_catalog().fields.values())
        return cls(driver, os.environ.get("NEO4J_DATABASE"), fields)

    def close(self) -> None:
        self._driver.close()

    def _run(self, query: str, **params):
        records, _, _ = self._driver.execute_query(query, params, database_=self._database)
        return records

    # ---------------------------------------------------------------- lookups

    def list_schemes(self) -> list[Scheme]:
        ids = [r["id"] for r in self._run("MATCH (s:Scheme) RETURN s.id AS id ORDER BY id")]
        return [self.get_scheme(i) for i in ids]

    def get_scheme(self, scheme_id: str) -> Scheme:
        if scheme_id in self._scheme_cache:
            return self._scheme_cache[scheme_id]
        recs = self._run(_SCHEME_QUERY, id=scheme_id)
        if not recs:
            raise UnknownIdError(f"unknown scheme {scheme_id!r}")
        rec = recs[0]
        s = dict(rec["s"])
        rules = [
            Rule(
                id=r["rule_id"],
                field=r["field"],
                op=r["op"],
                value=json.loads(r["value_json"]),
                description=r["description"],
                fixable=r["fixable"],
                applies_to=r.get("applies_to") or "applicant",
                source=Source(url=r["source_url"], clause=r["source_clause"]),
            )
            for r in rec["rules"]
        ]
        scheme = Scheme(
            id=s["id"],
            name=s["name"],
            level=s["level"],
            state=s.get("state"),
            benefit=s["benefit"],
            rules=rules,
            required_documents=list(rec["docs"]),
            prerequisite_schemes=list(rec["prereqs"]),
            conflicts_with=list(rec["conflicts"]),
            verified=s["verified"],
            per=s.get("per") or "person",
            last_checked=date.fromisoformat(s["last_checked"]) if s.get("last_checked") else None,
            source=Source(url=s["source_url"], clause=s["source_clause"]),
        )
        self._scheme_cache[scheme_id] = scheme
        return scheme

    def get_document(self, doc_id: str) -> Document:
        if doc_id in self._doc_cache:
            return self._doc_cache[doc_id]
        recs = self._run(_DOCUMENT_QUERY, id=doc_id)
        if not recs:
            raise UnknownIdError(f"unknown document {doc_id!r}")
        d = dict(recs[0]["d"])
        doc = Document(
            id=d["id"],
            name=d["name"],
            issued_by=recs[0]["office"],
            requires_documents=list(recs[0]["requires"]),
            fields=list(d.get("fields") or []),
        )
        self._doc_cache[doc_id] = doc
        return doc

    def get_office(self, office_id: str) -> Office:
        recs = self._run("MATCH (o:Office {id: $id}) RETURN o", id=office_id)
        if not recs:
            raise UnknownIdError(f"unknown office {office_id!r}")
        o = dict(recs[0]["o"])
        return Office(id=o["id"], name=o["name"], url=o.get("url"))

    def list_fields(self) -> list[FieldSpec]:
        return list(self._fields)

    # ---------------------------------------------------------------- traversals

    def _closure(self, query: str, ids: list[str], kind: str) -> set[str]:
        if not ids:
            return set()
        rec = self._run(query, ids=list(ids))[0]
        roots = set(rec["roots"])
        missing = set(ids) - roots
        if missing:
            raise UnknownIdError(f"unknown {kind} {sorted(missing)[0]!r}")
        return roots | set(rec["deps"])

    def document_closure(self, doc_ids: list[str]) -> set[str]:
        return self._closure(_DOC_CLOSURE_QUERY, doc_ids, "document")

    def prerequisite_closure(self, scheme_ids: list[str]) -> set[str]:
        return self._closure(_PREREQ_CLOSURE_QUERY, scheme_ids, "scheme")

    def document_dependencies(self, doc_ids: set[str]) -> dict[str, list[str]]:
        if not doc_ids:
            return {}
        recs = self._run(
            "MATCH (d:Document) WHERE d.id IN $ids "
            "OPTIONAL MATCH (d)-[:REQUIRES_DOC]->(x:Document) "
            "RETURN d.id AS id, collect(x.id) AS deps",
            ids=sorted(doc_ids),
        )
        return {r["id"]: sorted(r["deps"]) for r in recs}

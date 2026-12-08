"""Typed property graph of the knowledge base, and a Cypher exporter.

Node labels: Scheme, Rule, Document, Office.
Edge types:  ELIGIBLE_IF (Scheme->Rule), REQUIRES_DOC (Scheme->Document, Document->Document),
             ISSUED_BY (Document->Office), PREREQUISITE (Scheme->Scheme),
             CONFLICTS_WITH (Scheme->Scheme).
"""

from __future__ import annotations

import json
from typing import Any

import networkx as nx

from .loader import Catalog

LABELS = ("Scheme", "Rule", "Document", "Office")
EDGE_TYPES = ("ELIGIBLE_IF", "REQUIRES_DOC", "ISSUED_BY", "PREREQUISITE", "CONFLICTS_WITH")


def node_key(label: str, id_: str) -> str:
    return f"{label}:{id_}"


def build_graph(cat: Catalog) -> nx.MultiDiGraph:
    g = nx.MultiDiGraph()
    for o in cat.offices.values():
        g.add_node(node_key("Office", o.id), label="Office", id=o.id, name=o.name, url=o.url)
    for d in cat.documents.values():
        g.add_node(
            node_key("Document", d.id),
            label="Document",
            id=d.id,
            name=d.name,
            fields=list(d.fields),
        )
        g.add_edge(
            node_key("Document", d.id),
            node_key("Office", d.issued_by),
            key="ISSUED_BY",
            type="ISSUED_BY",
        )
        for pos, dep in enumerate(d.requires_documents):
            g.add_edge(
                node_key("Document", d.id),
                node_key("Document", dep),
                key="REQUIRES_DOC",
                type="REQUIRES_DOC",
                position=pos,
            )

    for s in cat.schemes.values():
        sk = node_key("Scheme", s.id)
        g.add_node(
            sk,
            label="Scheme",
            id=s.id,
            name=s.name,
            level=s.level,
            state=s.state,
            benefit=s.benefit,
            verified=s.verified,
            per=s.per,
            last_checked=s.last_checked.isoformat() if s.last_checked else None,
            source_url=s.source.url,
            source_clause=s.source.clause,
        )
    for s in cat.schemes.values():
        sk = node_key("Scheme", s.id)
        for pos, r in enumerate(s.rules):
            rk = node_key("Rule", f"{s.id}.{r.id}")
            g.add_node(
                rk,
                label="Rule",
                id=f"{s.id}.{r.id}",
                rule_id=r.id,
                scheme_id=s.id,
                position=pos,
                field=r.field,
                op=r.op,
                value_json=json.dumps(r.value),
                description=r.description,
                fixable=r.fixable,
                applies_to=r.applies_to,
                source_url=r.source.url,
                source_clause=r.source.clause,
            )
            g.add_edge(sk, rk, key="ELIGIBLE_IF", type="ELIGIBLE_IF")
        for pos, d in enumerate(s.required_documents):
            g.add_edge(
                sk, node_key("Document", d), key="REQUIRES_DOC", type="REQUIRES_DOC", position=pos
            )
        for pos, p in enumerate(s.prerequisite_schemes):
            g.add_edge(
                sk, node_key("Scheme", p), key="PREREQUISITE", type="PREREQUISITE", position=pos
            )
        for pos, c in enumerate(s.conflicts_with):
            g.add_edge(
                sk, node_key("Scheme", c), key="CONFLICTS_WITH", type="CONFLICTS_WITH", position=pos
            )
    return g


def cypher_literal(v: Any) -> str:
    if v is None:
        return "null"
    if isinstance(v, bool):
        return "true" if v else "false"
    if isinstance(v, (int, float)):
        return repr(v)
    if isinstance(v, (list, tuple)):
        return "[" + ", ".join(cypher_literal(x) for x in v) + "]"
    s = str(v).replace("\\", "\\\\").replace("'", "\\'").replace("\n", "\\n")
    return f"'{s}'"


def _props(attrs: dict[str, Any]) -> str:
    items = [
        f"{k}: {cypher_literal(v)}"
        for k, v in sorted(attrs.items())
        if k != "label" and v is not None
    ]
    return "{" + ", ".join(items) + "}"


def to_cypher(g: nx.MultiDiGraph) -> list[str]:
    """Idempotent Cypher statements (MERGE) that recreate the graph in Neo4j."""
    stmts = [
        f"CREATE CONSTRAINT {lbl.lower()}_id IF NOT EXISTS FOR (n:{lbl}) REQUIRE n.id IS UNIQUE"
        for lbl in LABELS
    ]
    for _, attrs in sorted(g.nodes(data=True)):
        label, id_ = attrs["label"], attrs["id"]
        props = {k: v for k, v in attrs.items() if k not in ("label", "id")}
        stmts.append(f"MERGE (n:{label} {{id: {cypher_literal(id_)}}}) SET n += {_props(props)}")
    for u, v, attrs in sorted(g.edges(data=True), key=lambda e: (e[0], e[1], e[2]["type"])):
        lu, lv = g.nodes[u], g.nodes[v]
        rel_props = {k: val for k, val in attrs.items() if k != "type"}
        stmts.append(
            f"MATCH (a:{lu['label']} {{id: {cypher_literal(lu['id'])}}}), "
            f"(b:{lv['label']} {{id: {cypher_literal(lv['id'])}}}) "
            f"MERGE (a)-[r:{attrs['type']}]->(b)"
            + (f" SET r += {_props(rel_props)}" if rel_props else "")
        )
    return stmts

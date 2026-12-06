"""Knowledge-base access interface.

The engine never touches YAML or Neo4j directly; it asks a :class:`KnowledgeBase`.
Two implementations exist: :class:`InMemoryKB` (networkx, default) and
``schemegraph.neo4j_backend.Neo4jKB`` (Cypher). Graph traversals (document and
prerequisite closures) are delegated to the backend; rule evaluation always
happens in Python so both backends produce identical decisions.
"""

from __future__ import annotations

import os
from typing import Protocol, runtime_checkable

import networkx as nx

from .loader import Catalog, load_catalog
from .models import Document, FieldSpec, Office, Scheme


@runtime_checkable
class KnowledgeBase(Protocol):
    def list_schemes(self) -> list[Scheme]: ...
    def get_scheme(self, scheme_id: str) -> Scheme: ...
    def get_document(self, doc_id: str) -> Document: ...
    def get_office(self, office_id: str) -> Office: ...
    def list_fields(self) -> list[FieldSpec]: ...
    def document_closure(self, doc_ids: list[str]) -> set[str]:
        """doc_ids plus every document they transitively require."""
        ...

    def document_dependencies(self, doc_ids: set[str]) -> dict[str, list[str]]:
        """For each id in doc_ids, the documents it directly requires."""
        ...

    def prerequisite_closure(self, scheme_ids: list[str]) -> set[str]:
        """scheme_ids plus every scheme they transitively require."""
        ...


class UnknownIdError(KeyError):
    pass


class InMemoryKB:
    def __init__(self, catalog: Catalog):
        self.catalog = catalog
        self._doc_graph = nx.DiGraph()
        for d in catalog.documents.values():
            self._doc_graph.add_node(d.id)
            for dep in d.requires_documents:
                self._doc_graph.add_edge(d.id, dep)
        self._prereq_graph = nx.DiGraph()
        for s in catalog.schemes.values():
            self._prereq_graph.add_node(s.id)
            for p in s.prerequisite_schemes:
                self._prereq_graph.add_edge(s.id, p)

    def list_schemes(self) -> list[Scheme]:
        return [self.catalog.schemes[k] for k in sorted(self.catalog.schemes)]

    def get_scheme(self, scheme_id: str) -> Scheme:
        try:
            return self.catalog.schemes[scheme_id]
        except KeyError:
            raise UnknownIdError(f"unknown scheme {scheme_id!r}") from None

    def get_document(self, doc_id: str) -> Document:
        try:
            return self.catalog.documents[doc_id]
        except KeyError:
            raise UnknownIdError(f"unknown document {doc_id!r}") from None

    def get_office(self, office_id: str) -> Office:
        try:
            return self.catalog.offices[office_id]
        except KeyError:
            raise UnknownIdError(f"unknown office {office_id!r}") from None

    def list_fields(self) -> list[FieldSpec]:
        return [self.catalog.fields[k] for k in sorted(self.catalog.fields)]

    def document_closure(self, doc_ids: list[str]) -> set[str]:
        out: set[str] = set()
        for d in doc_ids:
            self.get_document(d)
            out.add(d)
            out |= nx.descendants(self._doc_graph, d)
        return out

    def document_dependencies(self, doc_ids: set[str]) -> dict[str, list[str]]:
        return {d: sorted(self.get_document(d).requires_documents) for d in doc_ids}

    def prerequisite_closure(self, scheme_ids: list[str]) -> set[str]:
        out: set[str] = set()
        for s in scheme_ids:
            self.get_scheme(s)
            out.add(s)
            out |= nx.descendants(self._prereq_graph, s)
        return out


def load_kb(data_dir: str | None = None, backend: str | None = None) -> KnowledgeBase:
    """Build the configured backend. ``GRAPH_BACKEND=memory|neo4j`` (default memory)."""
    backend = (backend or os.environ.get("GRAPH_BACKEND") or "memory").lower()
    if backend == "memory":
        return InMemoryKB(load_catalog(data_dir))
    if backend == "neo4j":
        from .neo4j_backend import Neo4jKB

        return Neo4jKB.from_env()
    raise ValueError(f"unknown GRAPH_BACKEND {backend!r} (expected memory or neo4j)")

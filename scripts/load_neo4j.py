"""Load the YAML knowledge base into Neo4j using the Cypher exporter.

    python scripts/load_neo4j.py [--reset] [--data-dir data] [--dry-run]

--reset deletes existing Scheme/Rule/Document/Office nodes first (other labels are untouched).
--dry-run prints the Cypher instead of executing it.
"""

from __future__ import annotations

import argparse
import os
import sys

from schemegraph.graph import LABELS, build_graph, to_cypher
from schemegraph.loader import load_catalog


def load(data_dir: str | None, reset: bool, driver=None, database: str | None = None) -> int:
    stmts = to_cypher(build_graph(load_catalog(data_dir)))
    close = False
    if driver is None:
        from neo4j import GraphDatabase

        driver = GraphDatabase.driver(
            os.environ.get("NEO4J_URI", "bolt://localhost:7687"),
            auth=(
                os.environ.get("NEO4J_USER", "neo4j"),
                os.environ.get("NEO4J_PASSWORD", "password"),
            ),
        )
        close = True
    try:
        if reset:
            for label in LABELS:
                driver.execute_query(f"MATCH (n:{label}) DETACH DELETE n", database_=database)
        schema = [s for s in stmts if s.startswith("CREATE CONSTRAINT")]
        data = [s for s in stmts if not s.startswith("CREATE CONSTRAINT")]
        for s in schema:
            driver.execute_query(s, database_=database)
        with driver.session(database=database) as session:
            session.execute_write(lambda tx: [tx.run(s).consume() for s in data])
    finally:
        if close:
            driver.close()
    return len(stmts)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--data-dir", default=None)
    ap.add_argument("--reset", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    if args.dry_run:
        for s in to_cypher(build_graph(load_catalog(args.data_dir))):
            print(s + ";")
        return 0
    n = load(args.data_dir, args.reset, database=os.environ.get("NEO4J_DATABASE"))
    print(f"Loaded {n} Cypher statements into Neo4j.")
    return 0


if __name__ == "__main__":
    sys.exit(main())

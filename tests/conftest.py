from __future__ import annotations

from pathlib import Path

import pytest

from schemegraph.kb import InMemoryKB
from schemegraph.loader import load_catalog

ROOT = Path(__file__).resolve().parents[1]
FIXTURE_KB = Path(__file__).parent / "fixtures" / "kb"
REAL_DATA = ROOT / "data"


@pytest.fixture(scope="session")
def fixture_dir() -> Path:
    return FIXTURE_KB


@pytest.fixture(scope="session")
def catalog():
    return load_catalog(FIXTURE_KB)


@pytest.fixture(scope="session")
def kb(catalog) -> InMemoryKB:
    return InMemoryKB(catalog)

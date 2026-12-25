from __future__ import annotations

import shutil
import sys

import yaml

from .conftest import FIXTURE_KB, REAL_DATA, ROOT

sys.path.insert(0, str(ROOT / "scripts"))
from validate_data import validate  # noqa: E402


def test_real_data_valid_but_flagged_unverified():
    errors, warnings = validate(REAL_DATA)
    assert errors == []
    assert all("NOT VERIFIED" in w for w in warnings)
    n_schemes = len(list((REAL_DATA / "schemes").glob("[!_]*.yaml")))
    assert sum(not w.startswith("failure ") for w in warnings) == n_schemes  # every seed scheme
    assert sum(w.startswith("failure ") for w in warnings) >= 5  # seed failure causes


def test_verified_failure_cause_needs_source(tmp_path):
    kb = tmp_path / "kb"
    shutil.copytree(FIXTURE_KB, kb)
    path = kb / "failures.yaml"
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    data["failures"][0]["verified"] = True
    path.write_text(yaml.safe_dump(data, allow_unicode=True), encoding="utf-8")
    errors, _ = validate(kb)
    assert any("failure link_missing" in e and "clause" in e for e in errors)
    assert any("failure link_missing" in e and "last_checked" in e for e in errors)


def test_verified_scheme_with_todo_clause_fails(tmp_path):
    kb = tmp_path / "kb"
    shutil.copytree(FIXTURE_KB, kb)
    path = kb / "schemes" / "bank_scheme.yaml"
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    data["verified"] = True
    path.write_text(yaml.safe_dump(data), encoding="utf-8")
    errors, _ = validate(kb)
    assert any("bank_scheme" in e and "has_bank" in e for e in errors)
    assert any("last_checked" in e for e in errors)


def test_fully_sourced_verified_scheme_passes():
    errors, warnings = validate(FIXTURE_KB)
    assert errors == []
    assert not any(w.startswith("base_scheme") for w in warnings)  # verified + sourced


def test_loader_errors_are_reported(tmp_path):
    kb = tmp_path / "kb"
    shutil.copytree(FIXTURE_KB, kb)
    (kb / "schemes" / "broken.yaml").write_text("id: x\nname: [unclosed\n", encoding="utf-8")
    errors, _ = validate(kb)
    assert errors and "invalid YAML" in errors[0]

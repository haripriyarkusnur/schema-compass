"""Every text people see has Hindi and Kannada, and the web app's copy is current."""

import subprocess
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]


def test_export_is_complete_and_current():
    r = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "export_text.py"), "--check"],
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    assert r.returncode == 0, r.stderr


def test_questions_are_in_every_language():
    fields = yaml.safe_load((ROOT / "data/fields.yaml").read_text(encoding="utf-8"))["fields"]
    for f in fields:
        assert set(f.get("question") or {"en": 1, "hi": 1, "kn": 1}) >= {"en", "hi", "kn"}, f["id"]

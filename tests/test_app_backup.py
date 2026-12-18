import hashlib
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import backup_maak  # noqa: E402
import herstelpunt  # noqa: E402


@pytest.mark.parametrize("script", [backup_maak, herstelpunt])
@pytest.mark.parametrize("met_app_data", [True, False])
def test_app_data_backup(tmp_path, monkeypatch, script, met_app_data):
    (tmp_path / "actual" / "actual-data").mkdir(parents=True)
    (tmp_path / "config").mkdir()
    (tmp_path / "actual" / ".env").write_bytes(b"TEST_FIXTURE=1\n")
    audit = tmp_path / "_audit"
    audit.mkdir()
    bestanden = {
        "wijzigingen.jsonl": b'{"id":"synthetische-wijziging"}\n',
        "rekeningen.json": b'{"synthetische-rekening":"testgroep"}\n',
    }
    if met_app_data:
        app_data = tmp_path / "actual" / "app-data"
        app_data.mkdir()
        for naam, inhoud in bestanden.items():
            (app_data / naam).write_bytes(inhoud)
    monkeypatch.setattr(script, "ROOT", tmp_path)
    monkeypatch.setattr(script, "AUDIT", audit)
    monkeypatch.setattr(sys, "argv", ["herstelpunt.py", "--naam", "fixture"])

    assert script.main() == 0
    doel, = audit.iterdir()
    assert (doel / "actual" / ".env").read_bytes() == b"TEST_FIXTURE=1\n"
    if not met_app_data:
        assert not (doel / "actual" / "app-data").exists()
        return
    for naam, inhoud in bestanden.items():
        assert (doel / "actual" / "app-data" / naam).read_bytes() == inhoud
    if script is herstelpunt:
        manifest = json.loads((doel / "manifest.json").read_text(encoding="utf-8"))
        vermeld = {item["pad"]: item for item in manifest["bestanden"]}
        for naam, inhoud in bestanden.items():
            item = vermeld[f"actual/app-data/{naam}"]
            assert item["sha256"] == hashlib.sha256(inhoud).hexdigest()
            assert item["bytes"] == len(inhoud)

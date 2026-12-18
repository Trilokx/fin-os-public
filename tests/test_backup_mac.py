"""De sleutel van de back-up naar de Mac mag niet afhangen van regeleindes.

Op 30-09-2026 mislukte het controleren op de Mac omdat het sleutelbestand met een
CRLF-einde was geschreven en OpenSSL dat CR op Windows en op de Mac verschillend
behandelt. Het wachtwoord is nu de sleutel zonder regeleinde; back-ups van vóór
die dag (met CR) moeten blijven te herstellen.
"""

from __future__ import annotations

import gzip
import importlib.util
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
INHOUD = gzip.compress(b"een testbestand voor de back-up")


@pytest.fixture
def bm(tmp_path, monkeypatch):
    spec = importlib.util.spec_from_file_location("backup_mac", ROOT / "tools" / "backup_mac.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    sleutel = tmp_path / "sleutel.txt"
    sleutel.write_bytes(b"geheime-sleutel-voor-de-test\r\n")  # zoals Windows hem schreef
    monkeypatch.setattr(module, "SLEUTEL", sleutel)
    return module


def versleutel(bm, pad_in: Path, pad_uit: Path, wachtwoord: str) -> None:
    r = bm.openssl(
        ["enc", "-aes-256-cbc", "-salt", "-pbkdf2", "-iter", "600000", "-in", str(pad_in), "-out", str(pad_uit)],
        wachtwoord,
        capture_output=True,
    )
    assert r.returncode == 0, r.stderr


def test_wachtwoord_is_de_sleutel_zonder_regeleinde(bm, tmp_path):
    assert bm.lees_sleutel() == "geheime-sleutel-voor-de-test"
    (tmp_path / "sleutel.txt").write_bytes(b"geheime-sleutel-voor-de-test\n")
    assert bm.lees_sleutel() == "geheime-sleutel-voor-de-test"
    (tmp_path / "sleutel.txt").write_bytes(b"geheime-sleutel-voor-de-test")
    assert bm.lees_sleutel() == "geheime-sleutel-voor-de-test"


def test_lege_sleutel_is_een_fout(bm, tmp_path):
    (tmp_path / "sleutel.txt").write_bytes(b"\r\n")
    with pytest.raises(SystemExit):
        bm.lees_sleutel()


def test_een_nieuwe_back_up_gaat_met_het_huidige_wachtwoord_open(bm, tmp_path):
    klaar = tmp_path / "in.gz"
    klaar.write_bytes(INHOUD)
    versleuteld = tmp_path / "in.gz.enc"
    versleutel(bm, klaar, versleuteld, bm.lees_sleutel())
    uit = tmp_path / "uit.gz"
    assert bm.ontsleutel(versleuteld, uit) == "huidig"
    assert uit.read_bytes() == INHOUD


def test_een_oude_back_up_met_cr_in_het_wachtwoord_blijft_te_herstellen(bm, tmp_path):
    klaar = tmp_path / "in.gz"
    klaar.write_bytes(INHOUD)
    versleuteld = tmp_path / "oud.gz.enc"
    versleutel(bm, klaar, versleuteld, bm.lees_sleutel() + "\r")
    uit = tmp_path / "uit.gz"
    assert bm.ontsleutel(versleuteld, uit) == "oud"
    assert uit.read_bytes() == INHOUD


def test_een_verkeerde_sleutel_geeft_een_fout_en_laat_niets_achter(bm, tmp_path):
    klaar = tmp_path / "in.gz"
    klaar.write_bytes(INHOUD)
    versleuteld = tmp_path / "in.gz.enc"
    versleutel(bm, klaar, versleuteld, "een-heel-andere-sleutel")
    uit = tmp_path / "uit.gz"
    with pytest.raises(SystemExit):
        bm.ontsleutel(versleuteld, uit)
    assert not uit.exists()

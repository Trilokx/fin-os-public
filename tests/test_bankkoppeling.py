from datetime import datetime, timezone

from tools.bankkoppeling import controleer, sessie_rijen, toestand, vervaldatum


def hlc(tijd: str) -> str:
    return f"{tijd}-0000-0123456789abcdef"


def bericht(tijd, dataset, rij, kolom, waarde):
    return hlc(tijd), {1: dataset, 2: rij, 3: kolom, 4: waarde}


def basis(koppel_tijd="2026-12-17T18:30:00.000Z", account_id="eb-nieuw", sync_ms="1797532800000"):
    """Een demo-budget: één gekoppelde betaalrekening, één spaarpot, één bank."""
    t0 = "2026-09-26T08:00:00.000Z"
    return [
        bericht(t0, "banks", "b1", "name", "S:Demobank"),
        bericht(t0, "accounts", "a1", "name", "S:Betaal"),
        bericht(t0, "accounts", "a1", "account_sync_source", "S:enableBanking"),
        bericht(t0, "accounts", "a1", "bank", "S:b1"),
        bericht(t0, "accounts", "a1", "account_id", "S:eb-oud"),
        bericht(koppel_tijd, "accounts", "a1", "account_id", f"S:{account_id}"),
        bericht(koppel_tijd, "accounts", "a1", "last_sync", f"S:{sync_ms}"),
        bericht(t0, "accounts", "a2", "name", "S:Spaarpot"),
        bericht(t0, "accounts", "a2", "account_id", "0:"),
    ]


def momentopname(tijd="2026-12-17T18:20:00+00:00"):
    voor = toestand(basis(koppel_tijd="2026-09-26T08:00:00.000Z", account_id="eb-oud"))
    return {"tijd": tijd, "rekeningen": voor}


def test_toestand_leest_laatste_koppeling_en_bank():
    r = toestand(basis())
    assert r["a1"]["account_id"] == "eb-nieuw"
    assert r["a1"]["bank"] == "Demobank"
    assert r["a1"]["koppeling"].startswith("2026-12-17T18:30")
    assert r["a2"]["account_id"] is None and r["a2"]["koppeling"] is None


def test_vervaldatum_vanaf_momentopname_of_met_marge():
    koppeling = hlc("2026-12-17T18:30:00.000Z")
    voor = datetime(2026, 12, 17, 18, 20, tzinfo=timezone.utc)
    tot, uitleg = vervaldatum(koppeling, voor)
    assert tot == datetime(2027, 3, 17, 18, 20, tzinfo=timezone.utc)
    assert "momentopname" in uitleg
    # Zonder (of met een te oude) momentopname: een dag eerder, nooit later dan het echte verval.
    tot, uitleg = vervaldatum(koppeling, None)
    assert tot == datetime(2027, 3, 16, 18, 30, tzinfo=timezone.utc)
    assert "marge" in uitleg
    tot, _ = vervaldatum(koppeling, datetime(2026, 12, 1, tzinfo=timezone.utc))
    assert tot == datetime(2027, 3, 16, 18, 30, tzinfo=timezone.utc)


def test_vernieuwd_zonder_bijzonderheden():
    fouten, let_op = controleer(momentopname(), toestand(basis()))
    assert fouten == [] and let_op == []


def test_niet_vernieuwd_en_niet_gesynchroniseerd():
    na = toestand(basis(account_id="eb-oud", sync_ms="1700000000000"))
    fouten, let_op = controleer(momentopname(), na)
    assert fouten == []
    assert "Betaal: nog de oude koppeling (niet vernieuwd)" in let_op
    assert "Betaal: nog niet gesynchroniseerd na het koppelen" in let_op


def test_nieuwe_rekening_en_dubbele_naam_zijn_fouten():
    extra = basis() + [
        bericht("2026-12-17T18:31:00.000Z", "accounts", "a3", "name", "S:Betaal"),
        bericht("2026-12-17T18:31:00.000Z", "accounts", "a3", "account_sync_source", "S:enableBanking"),
        bericht("2026-12-17T18:31:00.000Z", "accounts", "a3", "account_id", "S:eb-dubbel"),
    ]
    fouten, _ = controleer(momentopname(), toestand(extra))
    assert "rekening(en) bijgekomen: Betaal" in fouten
    assert "dubbele rekeningnamen: Betaal" in fouten


def test_ontkoppelde_of_verwijderde_rekening_is_fout():
    weg = basis() + [
        bericht("2026-12-17T18:40:00.000Z", "accounts", "a1", "account_sync_source", "0:"),
        bericht("2026-12-17T18:40:00.000Z", "accounts", "a2", "tombstone", "N:1"),
    ]
    fouten, _ = controleer(momentopname(), toestand(weg))
    assert "Betaal: niet meer gekoppeld aan Enable Banking" in fouten
    assert "rekening(en) verdwenen: Spaarpot" in fouten


def test_sessierijen_alleen_voor_gekoppelde_rekeningen():
    nu = datetime(2026, 12, 17, 19, 0, tzinfo=timezone.utc)
    rijen = sessie_rijen(toestand(basis()), momentopname(), nu)
    assert rijen == [
        {
            "bron": "Demobank",
            "account_id": "eb-nieuw",
            "session_id": "",
            "valid_until": "2027-03-17T18:20:00Z",
            "verified_at": "afgeleid: momentopname voor het koppelen (2026-12-17T18:20Z) + 90 dagen; vastgelegd 2026-12-17",
        }
    ]

from datetime import datetime, timezone

from tools.vervalmeldingen import melding


def test_vervalmeldingen_elke_dag_binnen_14_dagen():
    nu = datetime(2026, 9, 27, tzinfo=timezone.utc)
    assert melding("2026-10-11T00:00:00Z", nu) == "toestemming vervalt over 14 dag(en), op 11-10-2026"
    # Tussen de oude drempels in: werd eerder gemist als de pc op dag 14 uit stond.
    assert melding("2026-10-07T00:00:00Z", nu) == "toestemming vervalt over 10 dag(en), op 07-10-2026"
    assert melding("2026-09-28T00:00:00Z", nu) == "toestemming vervalt over 1 dag(en), op 28-09-2026"
    assert melding("2026-09-26T00:00:00Z", nu) == "toestemming is verlopen"


def test_geen_melding_ver_voor_verval_of_zonder_datum():
    nu = datetime(2026, 9, 27, tzinfo=timezone.utc)
    assert melding("2026-10-12T00:00:00Z", nu) is None
    assert melding("2026-12-25T08:00:00Z", nu) is None
    assert melding("", nu) is None

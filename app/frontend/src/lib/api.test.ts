import { describe, expect, it } from 'vitest';
import { maakDashboard, maakLijst, maakRekeningDetail, mockFetch } from '../test/hulp';
import { ApiFout, haalDashboard, haalRekening, haalTransacties, transactieQuery, vernieuwGegevens } from './api';

describe('haalDashboard', () => {
  it('geeft het gecontroleerde dashboard terug', async () => {
    mockFetch({ '/api/dashboard': { json: maakDashboard() } });
    const d = await haalDashboard();
    expect(d.meta.naam).toBe('Demo');
    expect(d.vermogen.netto).toBe(-11_000_000);
  });

  it('meldt een foutmelding van de server in gewone woorden', async () => {
    mockFetch({ '/api/dashboard': { status: 503, json: { fout: 'Nog aan het laden' } } });
    await expect(haalDashboard()).rejects.toMatchObject({ status: 503, message: 'Nog aan het laden' });
  });

  it('meldt dat de server niet bereikbaar is', async () => {
    mockFetch({ '/api/dashboard': 'netwerkfout' });
    await expect(haalDashboard()).rejects.toMatchObject({ status: 0, message: 'De server is niet bereikbaar.' });
  });

  it('weigert een antwoord dat niet bij het contract past, in plaats van half te tonen', async () => {
    const kapot = maakDashboard() as unknown as Record<string, unknown>;
    kapot.vermogen = { bezit: 'veel' };
    mockFetch({ '/api/dashboard': { json: kapot } });
    const fout = await haalDashboard().catch((e: unknown) => e);
    expect(fout).toBeInstanceOf(ApiFout);
    expect(fout).toMatchObject({ status: 502 });
  });

  it('weigert een antwoord dat geen JSON is', async () => {
    const mock = mockFetch({});
    mock.mock.mockResolvedValueOnce(new Response('<html>oeps</html>', { status: 502 }));
    await expect(haalDashboard()).rejects.toMatchObject({ status: 502 });
  });
});

describe('vernieuwGegevens', () => {
  it('stuurt een POST met JSON, zoals de server eist', async () => {
    const { aanroepen } = mockFetch({
      '/api/vernieuw': { json: { ok: true, fout: null, geladen: '2026-09-30T07:00:00.000Z' } },
    });
    const r = await vernieuwGegevens();
    expect(r.ok).toBe(true);
    const headers = aanroepen[0]?.init?.headers as Record<string, string> | undefined;
    expect(aanroepen[0]?.init?.method).toBe('POST');
    expect(headers?.['Content-Type']).toBe('application/json');
    expect(aanroepen[0]?.init?.body).toBe('{}');
  });
});

describe('transactieQuery', () => {
  it('maakt van een filter een adres met herhaalde velden voor lijsten', () => {
    expect(transactieQuery({ q: 'albert heijn', rekening: ['a', 'b'], soort: ['geen'], min: 0, limit: 50 })).toBe(
      '?q=albert+heijn&rekening=a&rekening=b&soort=geen&min=0&limit=50',
    );
  });

  it('laat lege waarden weg', () => {
    expect(transactieQuery({})).toBe('');
    expect(transactieQuery({ q: '', rekening: [] })).toBe('');
  });
});

describe('haalTransacties', () => {
  it('vraagt de server met het filter en controleert het antwoord', async () => {
    const { aanroepen } = mockFetch({ '/api/transacties': { json: maakLijst() } });
    const lijst = await haalTransacties({ categorie: ['geen'], limit: 20 });
    expect(aanroepen[0]?.pad).toBe('/api/transacties?categorie=geen&limit=20');
    expect(lijst.rijen).toHaveLength(3);
  });

  it('weigert een antwoord dat het contract niet haalt', async () => {
    mockFetch({ '/api/transacties': { json: { rijen: 'geen lijst' } } });
    await expect(haalTransacties({})).rejects.toMatchObject({ status: 502 });
  });
});

describe('haalRekening', () => {
  it('maakt van een onbekende rekening een fout met de melding van de server', async () => {
    mockFetch({ '/api/rekeningen/bestaat-niet': { status: 404, json: { fout: 'Rekening niet gevonden' } } });
    await expect(haalRekening('bestaat-niet')).rejects.toMatchObject({
      status: 404,
      message: 'Rekening niet gevonden',
    });
  });

  it('zet een id met speciale tekens veilig in het adres', async () => {
    const { aanroepen } = mockFetch({ '/api/rekeningen/a%20b%2Fc': { json: maakRekeningDetail() } });
    await haalRekening('a b/c');
    expect(aanroepen[0]?.pad).toBe('/api/rekeningen/a%20b%2Fc');
  });
});

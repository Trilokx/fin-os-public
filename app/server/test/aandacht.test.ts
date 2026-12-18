import { describe, expect, it } from 'vitest';
import { bepaalAandacht } from '../src/domein/aandacht';
import type { BankControle } from '../src/domein/bankcontrole';
import type { Omgeving } from '../src/omgeving';

const VANDAAG = '2026-09-30';
const NU = new Date('2026-09-30T10:00:00Z');

const gezond: Omgeving = {
  naam: null,
  nu: NU,
  laatsteSync: new Date(NU.getTime() - 2 * 3_600_000),
  creditcardTot: null,
  bankVerval: '2027-01-10',
  payPalZonderWinkel: null,
  controle: { afwijkingen: 0 },
  ketenFout: null,
  vermogenBuiten: [],
  vermogenBevestigd: [],
  bankKoppelingen: [],
  backupLokaal: null,
  backupMac: null,
  problemen: [],
};

const melding = (
  o: Partial<Omgeving>,
  rest: { zonderCategorie?: number; nietIngedeeld?: string[]; ladenFout?: string | null; bank?: BankControle } = {},
) =>
  bepaalAandacht({
    vandaag: VANDAAG,
    omgeving: { ...gezond, ...o },
    zonderCategorie: rest.zonderCategorie ?? 0,
    nietIngedeeld: rest.nietIngedeeld ?? [],
    bank: rest.bank ?? { klopt: [], wijktAf: [] },
    ladenFout: rest.ladenFout ?? null,
  });
const sleutels = (m: ReturnType<typeof melding>) => m.map((x) => x.sleutel);
const vind = (m: ReturnType<typeof melding>, sleutel: string) => m.find((x) => x.sleutel === sleutel);

describe('bepaalAandacht', () => {
  it('meldt in een gezonde situatie alleen wat informatief of goed is', () => {
    const m = melding({});
    expect(m.map((x) => x.niveau)).toEqual(['info', 'goed']);
    expect(sleutels(m)).toEqual(['bankkoppeling', 'controle']);
    expect(vind(m, 'bankkoppeling')?.titel).toBe('Bankkoppeling loopt tot 10 januari 2027');
  });

  it('zet de ernstigste meldingen bovenaan', () => {
    const m = melding(
      { bankVerval: '2026-09-01', controle: { afwijkingen: 1 } },
      { zonderCategorie: 2, ladenFout: 'geen verbinding' },
    );
    expect(m.map((x) => x.niveau)).toEqual(['fout', 'fout', 'let-op', 'let-op']);
    expect(sleutels(m)).toEqual(['verversen-mislukt', 'bankkoppeling', 'zonder-categorie', 'controle']);
  });

  describe('saldo tegenover de bank', () => {
    it('zwijgt als geen enkele rekening een banksaldo heeft', () => {
      const m = melding({});
      expect(vind(m, 'bank-saldo')).toBeUndefined();
      expect(vind(m, 'bank-afwijking')).toBeUndefined();
    });

    it('meldt dat de saldi kloppen, met de namen van de rekeningen', () => {
      const m = vind(
        melding({}, { bank: { klopt: ['Hoofdrekening', 'Betaalrekening', 'PayPal'], wijktAf: [] } }),
        'bank-saldo',
      );
      expect(m).toMatchObject({ niveau: 'goed', titel: 'Saldi kloppen met de bank', actie: null });
      expect(m?.tekst).toContain('Hoofdrekening, Betaalrekening en PayPal');
    });

    it('meldt een afwijking met richting en bedrag, en zwijgt dan over de rest', () => {
      const m = melding(
        {},
        { bank: { klopt: ['Betaalrekening'], wijktAf: [{ naam: 'Hoofdrekening', verschil: 1250 }] } },
      );
      expect(vind(m, 'bank-saldo')).toBeUndefined();
      const a = vind(m, 'bank-afwijking');
      expect(a).toMatchObject({
        niveau: 'let-op',
        titel: 'Het saldo van Hoofdrekening wijkt af van de bank',
        actie: 'rekeningen',
      });
      expect(a?.tekst).toContain('Hoofdrekening: de bank meldt € 12,50 meer');
    });

    it('noemt bij meerdere afwijkingen het aantal en per rekening de richting', () => {
      const a = vind(
        melding(
          {},
          {
            bank: {
              klopt: [],
              wijktAf: [
                { naam: 'Hoofdrekening', verschil: -30_000 },
                { naam: 'Betaalrekening', verschil: 5 },
              ],
            },
          },
        ),
        'bank-afwijking',
      );
      expect(a?.titel).toBe('2 rekeningen wijken af van de bank');
      expect(a?.tekst).toContain('Hoofdrekening: de bank meldt € 300,00 minder');
      expect(a?.tekst).toContain('Betaalrekening: de bank meldt € 0,05 meer');
    });
  });

  describe('bank-sync', () => {
    it('zwijgt bij een recente sync', () => {
      expect(sleutels(melding({ laatsteSync: new Date(NU.getTime() - 20 * 3_600_000) }))).not.toContain('sync-achter');
    });
    it('meldt een sync van meer dan 36 uur geleden', () => {
      const m = melding({ laatsteSync: new Date(NU.getTime() - 40 * 3_600_000) });
      expect(vind(m, 'sync-achter')?.niveau).toBe('let-op');
    });
    it('meldt een ontbrekende sync', () => {
      expect(vind(melding({ laatsteSync: null }), 'sync-onbekend')?.niveau).toBe('let-op');
    });
  });

  describe('bankkoppeling', () => {
    it('is een fout zodra ze verlopen is', () => {
      const m = vind(melding({ bankVerval: '2026-09-29' }), 'bankkoppeling');
      expect(m).toMatchObject({ niveau: 'fout', titel: 'Bankkoppeling is verlopen', actie: 'instellingen' });
    });
    it('is een aandachtspunt binnen veertien dagen', () => {
      expect(vind(melding({ bankVerval: '2026-10-14' }), 'bankkoppeling')).toMatchObject({
        niveau: 'let-op',
        titel: 'Bankkoppeling verloopt over 14 dagen',
      });
      expect(vind(melding({ bankVerval: '2026-10-15' }), 'bankkoppeling')?.niveau).toBe('info');
    });
    it('zegt "vandaag" en "1 dag" in het enkelvoud', () => {
      expect(vind(melding({ bankVerval: VANDAAG }), 'bankkoppeling')?.titel).toBe('Bankkoppeling verloopt vandaag');
      expect(vind(melding({ bankVerval: '2026-10-01' }), 'bankkoppeling')?.titel).toBe(
        'Bankkoppeling verloopt over 1 dag',
      );
    });
    it('zwijgt als de vervaldatum onbekend is', () => {
      expect(sleutels(melding({ bankVerval: null }))).not.toContain('bankkoppeling');
    });
  });

  describe('creditcard', () => {
    it('meldt een export die meer dan een maand (35 dagen) achterloopt, met een weg naar de import', () => {
      const m = vind(melding({ creditcardTot: '2026-08-25' }), 'creditcard-achter');
      expect(m?.tekst).toContain('25 aug');
      expect(m?.actie).toBe('instellingen');
      expect(sleutels(melding({ creditcardTot: '2026-08-26' }))).not.toContain('creditcard-achter');
    });
  });

  describe('transacties zonder categorie', () => {
    it('gebruikt het enkelvoud bij één en het meervoud bij meer', () => {
      expect(vind(melding({}, { zonderCategorie: 1 }), 'zonder-categorie')?.titel).toBe('1 transactie te beoordelen');
      expect(vind(melding({}, { zonderCategorie: 4 }), 'zonder-categorie')?.titel).toBe('4 transacties te beoordelen');
    });
    it('verwijst naar Transacties', () => {
      expect(vind(melding({}, { zonderCategorie: 4 }), 'zonder-categorie')?.actie).toBe('nakijken');
    });
    it('zwijgt bij nul', () => {
      expect(sleutels(melding({}))).not.toContain('zonder-categorie');
    });
  });

  it('meldt PayPal-betalingen zonder winkelnaam met het totaalbedrag', () => {
    const m = vind(melding({ payPalZonderWinkel: { aantal: 23, totaal: 123_456 } }), 'paypal-zonder-winkel');
    expect(m?.titel).toBe('23 PayPal-betalingen zonder winkelnaam');
    expect(m?.tekst).toContain('€ 1.235');
    expect(sleutels(melding({ payPalZonderWinkel: { aantal: 0, totaal: 0 } }))).not.toContain('paypal-zonder-winkel');
  });

  it('meldt elke rekening die nog niet is ingedeeld', () => {
    const m = melding({}, { nietIngedeeld: ['Nieuwe rekening', 'Andere'] });
    expect(sleutels(m).filter((s) => s.startsWith('niet-ingedeeld'))).toHaveLength(2);
    expect(vind(m, 'niet-ingedeeld-Andere')?.actie).toBe('rekeningen');
  });

  describe('dagelijkse controle', () => {
    it('meldt afwijkingen', () => {
      expect(vind(melding({ controle: { afwijkingen: 2 } }), 'controle')).toMatchObject({
        niveau: 'let-op',
        titel: 'De dagelijkse controle meldt 2 afwijkingen',
      });
      expect(vind(melding({ controle: { afwijkingen: 1 } }), 'controle')?.titel).toContain('1 afwijking');
    });
    it('meldt dat ze nog niet gedraaid heeft', () => {
      expect(vind(melding({ controle: null }), 'controle')?.niveau).toBe('info');
    });
  });

  describe('dagelijkse synchronisatie', () => {
    const fout = (stappen: string[]) => ({ ketenFout: { tijdstip: new Date('2026-09-30T07:41:41Z'), stappen } });

    it('meldt een mislukte keten met de stappen in gewone woorden', () => {
      const m = vind(melding(fout(['bank-sync', 'backup-mac'])), 'keten-mislukt');
      expect(m?.niveau).toBe('let-op');
      expect(m?.titel).toBe('De laatste dagelijkse synchronisatie is mislukt');
      expect(m?.tekst).toContain('Mislukt: de bank-sync en de back-up naar de Mac.');
    });

    it('noemt drie stappen met komma’s en "en"', () => {
      const m = vind(melding(fout(['export', 'werkboek', 'backup-mac'])), 'keten-mislukt');
      expect(m?.tekst).toContain('de export uit Actual, het werkboek en de back-up naar de Mac');
    });

    it('meldt ook een fout zonder stappen (oudere regels)', () => {
      const m = vind(melding(fout([])), 'keten-mislukt');
      expect(m?.tekst).not.toContain('Mislukt:');
      expect(m?.tekst).toContain('elk uur opnieuw');
    });

    it('laat een onbekende stap staan zoals ze heet', () => {
      expect(vind(melding(fout(['nieuwe-stap'])), 'keten-mislukt')?.tekst).toContain('nieuwe-stap');
    });

    it('zwijgt als de keten goed ging', () => {
      expect(sleutels(melding({}))).not.toContain('keten-mislukt');
    });
  });

  it('meldt onleesbare bestanden, elk met hun naam', () => {
    const m = melding({ problemen: ['vermogen.csv: kapot'] });
    expect(vind(m, 'bestanden-onleesbaar')?.titel).toBe('1 bestand is onleesbaar');
    expect(vind(m, 'bestanden-onleesbaar')?.tekst).toContain('vermogen.csv');
    expect(vind(melding({ problemen: ['a', 'b'] }), 'bestanden-onleesbaar')?.titel).toBe('2 bestanden zijn onleesbaar');
  });

  it('vertelt bij een mislukte verversing dat de gegevens van eerder zijn', () => {
    const m = vind(melding({}, { ladenFout: 'connect ECONNREFUSED' }), 'verversen-mislukt');
    expect(m?.niveau).toBe('fout');
    expect(m?.tekst).toContain('ECONNREFUSED');
    expect(m?.tekst).toContain('vorige keer');
  });
});

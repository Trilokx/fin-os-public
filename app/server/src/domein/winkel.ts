/**
 * De naam van een tegenpartij zoals de app hem toont.
 *
 * Actual bewaart twee namen: de betaler en wat de bank doorgaf. In deze
 * administratie is bijna alles alleen de bankomschrijving, en die ziet er bij
 * een pinbetaling zo uit: `CCV*Kalok ROTTERDAM NLD`, `Lidl 732 Rotterdam
 * ROTTERDAM NLD`, `2355 INTERTOYS ROTTERD ROTTERDAM`. De betaler wint altijd
 * als die er is; anders halen we de betaaldienst, het filiaalnummer, de
 * plaats en het land eraf. De oorspronkelijke tekst blijft in het
 * detailpaneel te zien, dus opschonen mag nooit informatie kosten die je
 * daar niet terugvindt.
 */

/**
 * Een betaaldienst of kassasysteem vóór de winkel: `CCV*Kalok`, `PAYPAL *SPOTIFY`, `SEP*Aspava BV`. Staat er
 * achter het sterretje een referentiecode (`UBER *TRIP8F3K2`), dan is het woord ervoor juist de winkel.
 */
const DIENST_VOORVOEGSEL = /^([A-Za-z&.]{2,10})\s?\*\s*(\S*)/;

/** Landcodes zoals de bank ze achter een pinbetaling zet (ISO 3166-1 alpha-3), plus `NL`. */
const LANDEN = new Set(
  (
    'nld deu bel fra gbr irl usa esp ita lux swe nor dnk fin pol cze aut che prt grc tur hun rou bgr hrv svn svk ' +
    'ltu lva est cyp mlt isl are can aus chn jpn ind mex bra sgp hkg tha zaf idn mys vnm mar egy isr srb ukr nl'
  ).split(' '),
);

/** Plaatsen die de bank achter de winkelnaam zet; de grootste van Nederland is genoeg om de meeste weg te halen. */
const PLAATSEN = new Set(
  (
    'amsterdam rotterdam utrecht eindhoven groningen tilburg almere breda nijmegen apeldoorn haarlem arnhem ' +
    'enschede amersfoort zaandam zoetermeer zwolle leiden leeuwarden maastricht dordrecht ede alphen delft ' +
    'deventer alkmaar heerlen venlo hilversum hengelo amstelveen oss purmerend roosendaal schiedam spijkenisse ' +
    'vlaardingen gouda capelle barendrecht ridderkerk krimpen hoogvliet schiphol lelystad emmen assen helmond ' +
    'veenendaal nieuwegein zeist woerden vlissingen middelburg hoorn denhaag gravenhage denbosch shertogenbosch ' +
    'zwijndrecht maassluis pernis rhoon hellevoetsluis brielle oudewater leiderdorp rdam rtda adam dordt'
  ).split(' '),
);

/** Woorden die in hoofdletters blijven: "Nieuwe Woning BV", niet "Bv". */
const AFKORTINGEN = new Set([
  'bv',
  'nv',
  'vof',
  'cv',
  'ns',
  'ah',
  'ov',
  'kpn',
  'duo',
  'uwv',
  'svb',
  'cak',
  'ing',
  'abn',
]);

const MAX_LENGTE = 60;
/** Zo vaak achter elkaar mag er iets achter de naam vandaan worden gehaald. */
const MAX_STAPPEN = 6;

const inelkaar = (tekst: string): string => tekst.replace(/\s+/g, ' ').trim();

/** "ALBERT HEIJN" wordt "Albert Heijn"; tekst met kleine letters laten we ongemoeid. */
function metHoofdletters(tekst: string): string {
  if (/\p{Ll}/u.test(tekst) || !/\p{Lu}/u.test(tekst)) return tekst;
  return tekst
    .toLowerCase()
    .replace(/(^|[\s\-'’./&])(\p{L}+)/gu, (_m, voor: string, woord: string) =>
      AFKORTINGEN.has(woord)
        ? `${voor}${woord.toUpperCase()}`
        : `${voor}${woord.charAt(0).toUpperCase()}${woord.slice(1)}`,
    );
}

function inkorten(tekst: string): string {
  return tekst.length <= MAX_LENGTE ? tekst : `${tekst.slice(0, MAX_LENGTE - 1).trimEnd()}…`;
}

const platteTekst = (woord: string): string => woord.toLowerCase().replace(/[^\p{L}]/gu, '');

/** Een nummer of code zonder betekenis voor de lezer: `732`, `FIL4068`, `A0005ER6WC`. */
const isCode = (woord: string): boolean =>
  /^\d{3,}$/.test(woord) ||
  /^[A-Za-z]{1,4}\d{3,}$/.test(woord) ||
  (/^[A-Za-z0-9]{6,}$/.test(woord) && /\d/.test(woord) && /[A-Za-z]/.test(woord));

/** Haalt het achterste stuk weg dat geen naam is: land, plaats, filiaalcode. Geeft `true` als er iets weg is. */
function haalAchterAf(woorden: string[]): boolean {
  if (woorden.length < 2) return false;
  const laatste = woorden[woorden.length - 1] ?? '';
  const plat = platteTekst(laatste);
  if (LANDEN.has(plat) && plat.length >= 2 && plat.length === laatste.length) {
    woorden.pop();
    return true;
  }
  if (isCode(laatste)) {
    woorden.pop();
    return true;
  }
  const twee = woorden.length >= 3 ? platteTekst(`${woorden[woorden.length - 2]}${laatste}`) : '';
  if (twee && PLAATSEN.has(twee)) {
    woorden.length -= 2;
    return true;
  }
  if (PLAATSEN.has(plat)) {
    woorden.pop();
    // De bank kort een plaats soms af en zet de hele plaats erachter: "ROTTERD ROTTERDAM".
    const ervoor = platteTekst(woorden[woorden.length - 1] ?? '');
    if (woorden.length > 1 && ervoor.length >= 4 && plat.startsWith(ervoor)) woorden.pop();
    return true;
  }
  return false;
}

/** Een lange referentie zoals `TRIP8F3K2`; een korte als `Wok010` kan gewoon een naam zijn. */
const isReferentie = (woord: string): boolean =>
  /^\d{5,}$/.test(woord) || (/^[A-Za-z0-9]{7,}$/.test(woord) && /\d/.test(woord) && /[A-Za-z]/.test(woord));

/** `CCV*Kalok ROTTERDAM` wordt `Kalok ROTTERDAM`; `UBER *TRIP8F3K2` wordt `UBER`. */
function haalDienstAf(tekst: string): string {
  const m = DIENST_VOORVOEGSEL.exec(tekst);
  if (!m) return tekst;
  const [heel, voor = '', erna = ''] = m;
  return isReferentie(erna) ? `${voor} ${tekst.slice(heel.length)}` : tekst.slice(heel.length - erna.length);
}

/**
 * De woorden van de bankomschrijving die de winkel noemen, in de hoofdletters
 * van de bank: zonder betaaldienst, filiaalnummer, plaats en land.
 */
function bankWoorden(bank: string): string[] {
  const woorden = inelkaar(haalDienstAf(inelkaar(bank)))
    .split(' ')
    .filter(Boolean);
  // Vanaf het eerste nummer of de eerste code komt alleen nog de locatie: filiaal, straat, plaats.
  const code = woorden.findIndex((w, i) => i > 0 && isCode(w));
  if (code > 0) woorden.length = code;
  let stappen = 0;
  while (stappen < MAX_STAPPEN && haalAchterAf(woorden)) stappen++;
  // Een filiaalnummer voorop: `2355 INTERTOYS`.
  while (woorden.length > 1 && /^\d{3,}$/.test(woorden[0] ?? '')) woorden.shift();
  // Cijfers vast aan een lange naam zijn een filiaalnummer: `SUBWAY439780`.
  return woorden.map((w) => w.replace(/^(\p{L}{5,})\d{4,}$/u, '$1'));
}

/** Maakt van wat de bank doorgaf een naam die je kunt lezen; leeg als er niets van overblijft. */
function opschonen(bank: string): string {
  return inelkaar(metHoofdletters(bankWoorden(bank).join(' ')));
}

/**
 * De tekst waarmee je een winkel terugvindt in wat de bank doorgeeft, ook als
 * filiaal of plaats wisselen: `BAKKERIJ DE GRAAF 5521 UTRECHT NLD` wordt
 * `BAKKERIJ DE GRAAF`. Leeg als er niets bruikbaars overblijft.
 */
/** De naam als er van de tegenpartij niets bekend is. */
export const ONBEKENDE_TEGENPARTIJ = 'Onbekende tegenpartij';

export function zoekSleutel(bank: string | null | undefined): string {
  return inelkaar(bankWoorden(bank ?? '').join(' '));
}

/**
 * @param betaler de naam van de betaler in Actual, of leeg
 * @param bank wat de bank als tegenpartij doorgaf
 *
 * De betaler gaat voor. Ook die naam krijgt dezelfde opschoning: de bank-sync
 * maakt betalers van wat de bank meegeeft (`Albert Heijn 1079`), en een
 * filiaalnummer of `STICHTING DIERENLOT` in hoofdletters is geen naam die je
 * wilt zien. Een naam zonder nummers, plaatsen en hoofdletterlawaai blijft zoals hij is.
 */
export function schoneNaam(betaler: string | null | undefined, bank: string | null | undefined): string {
  const bron = inelkaar(betaler ?? '') || (bank ?? '');
  const schoon = opschonen(bron);
  return schoon ? inkorten(schoon) : ONBEKENDE_TEGENPARTIJ;
}

/** De bankomschrijving als aanvulling, alleen als die iets toevoegt aan de getoonde naam. */
export function bankTekst(naam: string, bank: string | null | undefined): string | null {
  const tekst = inelkaar(bank ?? '');
  if (!tekst) return null;
  return tekst.toLowerCase() === naam.toLowerCase() ? null : tekst;
}

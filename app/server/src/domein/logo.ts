/**
 * Welk logo bij een transactie hoort. De app levert de logo's zelf mee en haalt
 * niets van buiten op: dat zou elke winkel die je bekijkt naar derden lekken.
 *
 * - Een overboeking tussen eigen rekeningen krijgt het logo van de bank van de
 *   andere rekening (PayPal, Klarna, Freo), en anders dat van ING.
 * - Een bekend merk in de naam (Albert Heijn, Netflix, Shell) krijgt zijn logo.
 * - Geld van of naar een persoon krijgt het logo van diens bank, uit de
 *   bankcode in het IBAN. Bij een bedrijf zegt de bank niets, dus daar niet.
 * - De rest: `null`; de frontend toont dan een icoon bij de categorie.
 */
import type { Logo, Transactie } from '@finos/shared';

/** Merk in de naam → logo. De eerste die past wint, dus specifiek vóór algemeen. */
const MERKEN: readonly [RegExp, Logo][] = [
  [/albert ?heijn|\bah to go\b/i, 'albertheijn'],
  [/\bjumbo\b/i, 'jumbo'],
  [/\blidl\b/i, 'lidl'],
  [/\bdirk v ?d ?broek|\bdirk van den broek/i, 'dirk'],
  [/kruidvat/i, 'kruidvat'],
  [/^action\b/i, 'action'],
  [/\betos\b/i, 'etos'],
  [/\bikea\b/i, 'ikea'],
  [/gamma/i, 'gamma'],
  [/decathlon/i, 'decathlon'],
  [/\bzara\b/i, 'zara'],
  [/\bnike(pos)?\b/i, 'nike'],
  [/\badidas\b/i, 'adidas'],
  [/\bzalando\b/i, 'zalando'],
  [/media ?markt/i, 'mediamarkt'],
  [/aliexpress/i, 'aliexpress'],
  [/\bbol\.com\b|^bol\b/i, 'bol'],
  [/\bkfc\b/i, 'kfc'],
  [/takeaway|thuisbezorgd|just ?eat/i, 'justeat'],
  [/uber ?eats/i, 'ubereats'],
  [/\buber\b/i, 'uber'],
  [/\bshell\b|shellstation/i, 'shell'],
  [/\besso\b/i, 'esso'],
  [/\btesla\b/i, 'tesla'],
  [/^ns\b|ns reizigers/i, 'ns'],
  [/q-? ?park/i, 'qpark'],
  [/anthropic|claude\.ai/i, 'anthropic'],
  [/openai|chatgpt/i, 'openai'],
  [/apple\.com|itunes|\bapple\b/i, 'apple'],
  [/youtube/i, 'youtube'],
  [/\bgoogle\b/i, 'google'],
  [/netflix/i, 'netflix'],
  [/spotify/i, 'spotify'],
  [/\bsteam(games|powered)?\b/i, 'steam'],
  [/playstation|\bsony interactive/i, 'playstation'],
  [/\btwitch\b/i, 'twitch'],
  [/discord/i, 'discord'],
  [/obsidian/i, 'obsidian'],
  [/github/i, 'github'],
  [/\bvercel\b/i, 'vercel'],
  [/cloudflare/i, 'cloudflare'],
  [/hetzner/i, 'hetzner'],
  [/digitalocean/i, 'digitalocean'],
  [/hostinger/i, 'hostinger'],
  [/\bngrok\b/i, 'ngrok'],
  [/\bnotion\b/i, 'notion'],
  [/\bfigma\b/i, 'figma'],
  [/tradingview/i, 'tradingview'],
  [/sorare/i, 'sorare'],
  [/coinbase/i, 'coinbase'],
  [/bitvavo/i, 'bitvavo'],
  [/bybit/i, 'bybit'],
  [/\bokx\b/i, 'okx'],
  [/\bvgz\b/i, 'vgz'],
  [/belastingdienst/i, 'belastingdienst'],
  [/sport ?city/i, 'sportcity'],
  [/brand new day/i, 'brandnewday'],
  [/\bfreo\b/i, 'freo'],
  [/klarna/i, 'klarna'],
  [/paypal/i, 'paypal'],
  [/\bodido\b|t-?mobile/i, 'odido'],
  [/vodafone/i, 'vodafone'],
  [/\bziggo\b/i, 'ziggo'],
  [/\bbunq\b/i, 'bunq'],
  [/revolut/i, 'revolut'],
  [/\brabo(bank)?\b/i, 'rabobank'],
  [/\bing\b|oranjepakket|oranje ?spaar/i, 'ing'],
  [/tikkie/i, 'tikkie'],
];

/** Bankcode in een IBAN (de vier letters na land en controlegetal) → logo. */
const BANKCODES: Readonly<Record<string, Logo>> = {
  INGB: 'ing',
  RABO: 'rabobank',
  BUNQ: 'bunq',
  REVO: 'revolut',
  NTSB: 'n26',
  COBA: 'commerzbank',
  DEUT: 'deutschebank',
  BARC: 'barclays',
};

/** Categorieën waarin het geld van of naar mensen gaat, niet naar bedrijven. */
const PERSOONLIJK = /^(personen|giften|terugbetalingen)$/i;
/** "Mw S Jansen", "Hr B de Vries", "L. Bakker", "RA Visser": een persoon zoals de bank hem schrijft. */
const AANHEF = /^(?:hr|mw|dhr|mevr|fam)\.?\s+\S/i;
const VOORLETTERS =
  /^(?:[A-Z]\.?){1,4}\s+(?:(?:van|de|den|der|ter|te|het|el|al)\s+)*[A-Z][\p{L}'-]+(?:\s+[\p{L}'-]+){0,3}$/u;

export function merkIn(tekst: string | null | undefined): Logo | null {
  if (!tekst) return null;
  for (const [patroon, logo] of MERKEN) if (patroon.test(tekst)) return logo;
  return null;
}

/** Het logo van de bank achter het IBAN in de tekst van de bank. */
export function bankVanIban(banktekst: string | null | undefined): Logo | null {
  const code = /IBAN:\s*[A-Z]{2}\d{2}([A-Z]{4})/.exec(banktekst ?? '')?.[1];
  return code ? (BANKCODES[code] ?? null) : null;
}

interface Gegevens {
  naam: string;
  /** De tegenpartij zoals de bank hem doorgaf. */
  bank: string | null;
  banktekst: string | null;
  categorie: string | null;
  overboeking: Transactie['overboeking'];
}

export function logoVan(g: Gegevens): Logo | null {
  if (g.overboeking) return merkIn(g.overboeking.rekening) ?? 'ing';
  const merk = merkIn(g.naam) ?? merkIn(g.bank);
  if (merk) return merk;
  const persoon =
    (g.categorie !== null && PERSOONLIJK.test(g.categorie)) || AANHEF.test(g.naam) || VOORLETTERS.test(g.naam);
  return persoon ? bankVanIban(g.banktekst) : null;
}

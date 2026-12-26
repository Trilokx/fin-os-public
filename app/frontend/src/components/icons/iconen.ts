/**
 * De icoonset van Fin OS: eigen, ranke lijniconen (1,7 px) op een raster
 * van 24. Elk icoon is een lijst van basisvormen; `Icon` tekent ze.
 */
export interface Vorm {
  tag: 'rect' | 'path' | 'circle' | 'line';
  attrs: Record<string, string>;
}

export const ICONEN = {
  dash: [
    { tag: 'rect', attrs: { x: '3.5', y: '3.5', width: '7', height: '7', rx: '2' } },
    { tag: 'rect', attrs: { x: '13.5', y: '3.5', width: '7', height: '7', rx: '2' } },
    { tag: 'rect', attrs: { x: '3.5', y: '13.5', width: '7', height: '7', rx: '2' } },
    { tag: 'rect', attrs: { x: '13.5', y: '13.5', width: '7', height: '7', rx: '2' } },
  ],
  bank: [
    { tag: 'path', attrs: { d: 'M3 9.5 12 4l9 5.5' } },
    { tag: 'path', attrs: { d: 'M5.5 10.5V18M10 10.5V18M14 10.5V18M18.5 10.5V18' } },
    { tag: 'path', attrs: { d: 'M3.5 20.5h17' } },
  ],
  swap: [
    { tag: 'path', attrs: { d: 'M7 4 3.5 7.5 7 11' } },
    { tag: 'path', attrs: { d: 'M3.5 7.5H16' } },
    { tag: 'path', attrs: { d: 'M17 13l3.5 3.5L17 20' } },
    { tag: 'path', attrs: { d: 'M20.5 16.5H8' } },
  ],
  flow: [
    { tag: 'path', attrs: { d: 'M3 17l5-5 4 3 8-9' } },
    { tag: 'path', attrs: { d: 'M16 6h4v4' } },
  ],
  wallet: [
    { tag: 'rect', attrs: { x: '3', y: '6', width: '18', height: '14', rx: '3.5' } },
    { tag: 'path', attrs: { d: 'M3 10h18' } },
    { tag: 'circle', attrs: { cx: '16.5', cy: '15', r: '1' } },
  ],
  repeat: [
    { tag: 'path', attrs: { d: 'M17 3l3 3-3 3' } },
    { tag: 'path', attrs: { d: 'M4 11V9a3 3 0 0 1 3-3h13' } },
    { tag: 'path', attrs: { d: 'M7 21l-3-3 3-3' } },
    { tag: 'path', attrs: { d: 'M20 13v2a3 3 0 0 1-3 3H4' } },
  ],
  goal: [
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '8.5' } },
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '4.5' } },
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '1', fill: 'currentColor' } },
  ],
  bars: [{ tag: 'path', attrs: { d: 'M5 20V11M12 20V5M19 20v-7' } }],
  spark: [
    { tag: 'path', attrs: { d: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z' } },
    { tag: 'path', attrs: { d: 'M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z' } },
  ],
  sliders: [
    { tag: 'path', attrs: { d: 'M4 7h9M17 7h3M4 17h3M11 17h9' } },
    { tag: 'circle', attrs: { cx: '15', cy: '7', r: '2' } },
    { tag: 'circle', attrs: { cx: '9', cy: '17', r: '2' } },
  ],
  search: [
    { tag: 'circle', attrs: { cx: '11', cy: '11', r: '6.5' } },
    { tag: 'path', attrs: { d: 'M16 16l4.5 4.5' } },
  ],
  bell: [
    { tag: 'path', attrs: { d: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z' } },
    { tag: 'path', attrs: { d: 'M10 21h4' } },
  ],
  eye: [
    { tag: 'path', attrs: { d: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z' } },
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '3' } },
  ],
  eyeoff: [
    { tag: 'path', attrs: { d: 'M3 3l18 18' } },
    {
      tag: 'path',
      attrs: {
        d: 'M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.9 8.3 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6',
      },
    },
    { tag: 'path', attrs: { d: 'M9.9 9.9a3 3 0 0 0 4.2 4.2' } },
  ],
  sun: [
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '4' } },
    {
      tag: 'path',
      attrs: { d: 'M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4' },
    },
  ],
  moon: [{ tag: 'path', attrs: { d: 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z' } }],
  right: [{ tag: 'path', attrs: { d: 'M9 6l6 6-6 6' } }],
  down: [{ tag: 'path', attrs: { d: 'M6 9l6 6 6-6' } }],
  left: [{ tag: 'path', attrs: { d: 'M15 6l-6 6 6 6' } }],
  x: [{ tag: 'path', attrs: { d: 'M18 6 6 18M6 6l12 12' } }],
  check: [{ tag: 'path', attrs: { d: 'M5 12.5l4.5 4.5L19 7.5' } }],
  plus: [{ tag: 'path', attrs: { d: 'M12 5v14M5 12h14' } }],
  arrow: [{ tag: 'path', attrs: { d: 'M5 12h14M13 6l6 6-6 6' } }],
  up: [{ tag: 'path', attrs: { d: 'M7 17 17 7M8 7h9v9' } }],
  omhoog: [{ tag: 'path', attrs: { d: 'M6 15l6-6 6 6' } }],
  down2: [
    { tag: 'path', attrs: { d: 'M7 7l10 10' } },
    { tag: 'path', attrs: { d: 'M17 8v9H8' } },
  ],
  filter: [{ tag: 'path', attrs: { d: 'M4 6h16M7 12h10M10 18h4' } }],
  cal: [
    { tag: 'rect', attrs: { x: '3.5', y: '5', width: '17', height: '15.5', rx: '3' } },
    { tag: 'path', attrs: { d: 'M3.5 10h17M8 3v4M16 3v4' } },
  ],
  card: [
    { tag: 'rect', attrs: { x: '2.5', y: '5', width: '19', height: '14', rx: '3' } },
    { tag: 'path', attrs: { d: 'M2.5 10h19' } },
  ],
  sprout: [
    { tag: 'path', attrs: { d: 'M12 21v-9' } },
    { tag: 'path', attrs: { d: 'M12 12c0-4 3-6.5 7-6.5 0 4-3 6.5-7 6.5z' } },
    { tag: 'path', attrs: { d: 'M12 15c0-3-2.3-5-5.5-5 0 3 2.3 5 5.5 5z' } },
  ],
  chart: [
    { tag: 'path', attrs: { d: 'M4 19V5M4 19h16' } },
    { tag: 'path', attrs: { d: 'M8 15l3.5-4 3 2.5L19 8' } },
  ],
  minus: [
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '8.5' } },
    { tag: 'path', attrs: { d: 'M8 12h8' } },
  ],
  home: [
    { tag: 'path', attrs: { d: 'M3.5 10.5 12 4l8.5 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-4v-6h-6v6H5A1.5 1.5 0 0 1 3.5 19z' } },
  ],
  bag: [
    { tag: 'path', attrs: { d: 'M4 8h16l-1.5 10a2 2 0 0 1-2 1.7H7.5a2 2 0 0 1-2-1.7z' } },
    { tag: 'path', attrs: { d: 'M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8' } },
  ],
  car: [
    { tag: 'path', attrs: { d: 'M4 15v-3l2-5h12l2 5v3z' } },
    { tag: 'circle', attrs: { cx: '8', cy: '16.5', r: '1.6' } },
    { tag: 'circle', attrs: { cx: '16', cy: '16.5', r: '1.6' } },
  ],
  heart: [{ tag: 'path', attrs: { d: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z' } }],
  cloud: [{ tag: 'path', attrs: { d: 'M7 18a4 4 0 0 1-.5-8A5.5 5.5 0 0 1 17 8.5 4.5 4.5 0 0 1 17 18z' } }],
  star: [{ tag: 'path', attrs: { d: 'M12 4l2.4 5 5.4.7-4 3.7 1 5.4L12 16.2 7.2 18.8l1-5.4-4-3.7 5.4-.7z' } }],
  pulse: [{ tag: 'path', attrs: { d: 'M3 12h4l3-7 4 14 3-7h4' } }],
  inbox: [
    { tag: 'path', attrs: { d: 'M4 13l2-7h12l2 7v5H4z' } },
    { tag: 'path', attrs: { d: 'M4 13h5l1 2h4l1-2h5' } },
  ],
  incoming: [{ tag: 'path', attrs: { d: 'M17 7 7 17M16 17H7V8' } }],
  more: [
    { tag: 'circle', attrs: { cx: '5.5', cy: '12', r: '1.3', fill: 'currentColor' } },
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '1.3', fill: 'currentColor' } },
    { tag: 'circle', attrs: { cx: '18.5', cy: '12', r: '1.3', fill: 'currentColor' } },
  ],
  download: [{ tag: 'path', attrs: { d: 'M12 4v11M7 11l5 5 5-5M4.5 20h15' } }],
  tag: [
    { tag: 'path', attrs: { d: 'M3.5 12.5V5a1.5 1.5 0 0 1 1.5-1.5h7.5l8 8-9 9z' } },
    { tag: 'circle', attrs: { cx: '8.5', cy: '8.5', r: '1.2' } },
  ],
  undo: [
    { tag: 'path', attrs: { d: 'M9 14 4 9l5-5' } },
    { tag: 'path', attrs: { d: 'M4 9h10.5a5.5 5.5 0 0 1 0 11H11' } },
  ],
  edit: [
    { tag: 'path', attrs: { d: 'M4 20h4L19 9l-4-4L4 16z' } },
    { tag: 'path', attrs: { d: 'M13.5 6.5l4 4' } },
  ],
  info: [
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '8.5' } },
    { tag: 'path', attrs: { d: 'M12 11v5M12 8h.01' } },
  ],
  alert: [
    { tag: 'path', attrs: { d: 'M12 3.5 2.8 19.5h18.4z' } },
    { tag: 'path', attrs: { d: 'M12 10v4.5M12 17.2h.01' } },
  ],
  /* Categorie-iconen, overgenomen uit Lucide (ISC-licentie, lucide.dev). */
  kar: [
    { tag: 'path', attrs: { d: 'm2.05 2.05 1.099-.028a1 1 0 0 1 1.008.815l2.69 14.347A1 1 0 0 0 7.83 18H18' } },
    { tag: 'path', attrs: { d: 'M4.563 5h16.435a1 1 0 0 1 .981 1.204l-1.026 6.226A2 2 0 0 1 18.962 14H6.25' } },
    { tag: 'circle', attrs: { cx: '18', cy: '20', r: '2' } },
    { tag: 'circle', attrs: { cx: '8', cy: '20', r: '2' } },
  ],
  bestek: [
    { tag: 'path', attrs: { d: 'M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2' } },
    { tag: 'path', attrs: { d: 'M7 2v20' } },
    { tag: 'path', attrs: { d: 'M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7' } },
  ],
  parkeren: [
    { tag: 'rect', attrs: { width: '18', height: '18', x: '3', y: '3', rx: '2' } },
    { tag: 'path', attrs: { d: 'M9 17V7h4a3 3 0 0 1 0 6H9' } },
  ],
  trein: [
    { tag: 'path', attrs: { d: 'M8 3.1V7a4 4 0 0 0 8 0V3.1' } },
    { tag: 'path', attrs: { d: 'm9 15-1-1' } },
    { tag: 'path', attrs: { d: 'm15 15 1-1' } },
    { tag: 'path', attrs: { d: 'M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5Z' } },
    { tag: 'path', attrs: { d: 'm8 19-2 3' } },
    { tag: 'path', attrs: { d: 'm16 19 2 3' } },
  ],
  brandstof: [
    { tag: 'path', attrs: { d: 'M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6.998a2 2 0 0 0-.59-1.42L18 5' } },
    { tag: 'path', attrs: { d: 'M14 21V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16' } },
    { tag: 'path', attrs: { d: 'M2 21h13' } },
    { tag: 'path', attrs: { d: 'M3 9h11' } },
  ],
  shirt: [
    {
      tag: 'path',
      attrs: {
        d: 'M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z',
      },
    },
  ],
  ticket: [
    {
      tag: 'path',
      attrs: {
        d: 'M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z',
      },
    },
    { tag: 'path', attrs: { d: 'M13 5v2' } },
    { tag: 'path', attrs: { d: 'M13 17v2' } },
    { tag: 'path', attrs: { d: 'M13 11v2' } },
  ],
  vliegtuig: [
    {
      tag: 'path',
      attrs: {
        d: 'M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z',
      },
    },
  ],
  gamepad: [
    { tag: 'line', attrs: { x1: '6', x2: '10', y1: '11', y2: '11' } },
    { tag: 'line', attrs: { x1: '8', x2: '8', y1: '9', y2: '13' } },
    { tag: 'line', attrs: { x1: '15', x2: '15.01', y1: '12', y2: '12' } },
    { tag: 'line', attrs: { x1: '18', x2: '18.01', y1: '10', y2: '10' } },
    {
      tag: 'path',
      attrs: {
        d: 'M17.32 5H6.68a4 4 0 0 0-3.978 3.59c-.006.052-.01.101-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258-.007-.05-.011-.1-.017-.151A4 4 0 0 0 17.32 5z',
      },
    },
  ],
  cadeau: [
    { tag: 'path', attrs: { d: 'M12 7v14' } },
    { tag: 'path', attrs: { d: 'M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8' } },
    { tag: 'path', attrs: { d: 'M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5' } },
    { tag: 'rect', attrs: { x: '3', y: '7', width: '18', height: '4', rx: '1' } },
  ],
  overheid: [
    { tag: 'path', attrs: { d: 'M10 18v-7' } },
    {
      tag: 'path',
      attrs: { d: 'M11.119 2.205a2 2 0 0 1 1.762 0l7.84 3.846A.5.5 0 0 1 20.5 7h-17a.5.5 0 0 1-.22-.949z' },
    },
    { tag: 'path', attrs: { d: 'M14 18v-7' } },
    { tag: 'path', attrs: { d: 'M18 18v-7' } },
    { tag: 'path', attrs: { d: 'M3 22h18' } },
    { tag: 'path', attrs: { d: 'M6 18v-7' } },
  ],
  bon: [
    { tag: 'path', attrs: { d: 'M12 17V7' } },
    { tag: 'path', attrs: { d: 'M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8' } },
    {
      tag: 'path',
      attrs: {
        d: 'M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z',
      },
    },
  ],
  biljet: [
    { tag: 'rect', attrs: { width: '20', height: '12', x: '2', y: '6', rx: '2' } },
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '2' } },
    { tag: 'path', attrs: { d: 'M6 12h.01M18 12h.01' } },
  ],
  studie: [
    {
      tag: 'path',
      attrs: {
        d: 'M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z',
      },
    },
    { tag: 'path', attrs: { d: 'M22 10v6' } },
    { tag: 'path', attrs: { d: 'M6 12.5V16a6 3 0 0 0 12 0v-3.5' } },
  ],
  lening: [
    { tag: 'path', attrs: { d: 'M11 15h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 17' } },
    {
      tag: 'path',
      attrs: { d: 'm7 21 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9' },
    },
    { tag: 'path', attrs: { d: 'm2 16 6 6' } },
    { tag: 'circle', attrs: { cx: '16', cy: '9', r: '2.9' } },
    { tag: 'circle', attrs: { cx: '6', cy: '5', r: '3' } },
  ],
  klok: [
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '10' } },
    { tag: 'path', attrs: { d: 'M12 6v6l4 2' } },
  ],
  schild: [
    {
      tag: 'path',
      attrs: {
        d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
      },
    },
  ],
  procent: [
    { tag: 'line', attrs: { x1: '19', x2: '5', y1: '5', y2: '19' } },
    { tag: 'circle', attrs: { cx: '6.5', cy: '6.5', r: '2.5' } },
    { tag: 'circle', attrs: { cx: '17.5', cy: '17.5', r: '2.5' } },
  ],
  koffer: [
    { tag: 'path', attrs: { d: 'M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16' } },
    { tag: 'rect', attrs: { width: '20', height: '14', x: '2', y: '6', rx: '2' } },
  ],
  persoon: [
    { tag: 'path', attrs: { d: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2' } },
    { tag: 'circle', attrs: { cx: '12', cy: '7', r: '4' } },
  ],
  vraag: [
    { tag: 'circle', attrs: { cx: '12', cy: '12', r: '10' } },
    { tag: 'path', attrs: { d: 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3' } },
    { tag: 'path', attrs: { d: 'M12 17h.01' } },
  ],
  spaarpot: [
    {
      tag: 'path',
      attrs: {
        d: 'M11 17h3v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a3.16 3.16 0 0 0 2-2h1a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-1a5 5 0 0 0-2-4V3a4 4 0 0 0-3.2 1.6l-.3.4H11a6 6 0 0 0-6 6v1a5 5 0 0 0 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1z',
      },
    },
    { tag: 'path', attrs: { d: 'M16 10h.01' } },
    { tag: 'path', attrs: { d: 'M2 8v1a2 2 0 0 0 2 2h1' } },
  ],
  bitcoin: [
    {
      tag: 'path',
      attrs: {
        d: 'M11.767 19.089c4.924.868 6.14-6.025 1.216-6.894m-1.216 6.894L5.86 18.047m5.908 1.042-.347 1.97m1.563-8.864c4.924.869 6.14-6.025 1.215-6.893m-1.215 6.893-3.94-.694m5.155-6.2L8.29 4.26m5.908 1.042.348-1.97M7.48 20.364l3.126-17.727',
      },
    },
  ],
  stijging: [
    { tag: 'path', attrs: { d: 'M16 7h6v6' } },
    { tag: 'path', attrs: { d: 'm22 7-8.5 8.5-5-5L2 17' } },
  ],
  tv: [
    { tag: 'path', attrs: { d: 'm17 2-5 5-5-5' } },
    { tag: 'rect', attrs: { width: '20', height: '15', x: '2', y: '7', rx: '2' } },
  ],
  zorg: [
    {
      tag: 'path',
      attrs: {
        d: 'M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5',
      },
    },
    { tag: 'path', attrs: { d: 'M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27' } },
  ],
  halter: [
    {
      tag: 'path',
      attrs: {
        d: 'M17.596 12.768a2 2 0 1 0 2.829-2.829l-1.768-1.767a2 2 0 0 0 2.828-2.829l-2.828-2.828a2 2 0 0 0-2.829 2.828l-1.767-1.768a2 2 0 1 0-2.829 2.829z',
      },
    },
    { tag: 'path', attrs: { d: 'm2.5 21.5 1.4-1.4' } },
    { tag: 'path', attrs: { d: 'm20.1 3.9 1.4-1.4' } },
    {
      tag: 'path',
      attrs: {
        d: 'M5.343 21.485a2 2 0 1 0 2.829-2.828l1.767 1.768a2 2 0 1 0 2.829-2.829l-6.364-6.364a2 2 0 1 0-2.829 2.829l1.768 1.767a2 2 0 0 0-2.828 2.829z',
      },
    },
    { tag: 'path', attrs: { d: 'm9.6 14.4 4.8-4.8' } },
  ],
  schaar: [
    { tag: 'circle', attrs: { cx: '6', cy: '6', r: '3' } },
    { tag: 'path', attrs: { d: 'M8.12 8.12 12 12' } },
    { tag: 'path', attrs: { d: 'M20 4 8.12 15.88' } },
    { tag: 'circle', attrs: { cx: '6', cy: '18', r: '3' } },
    { tag: 'path', attrs: { d: 'M14.8 14.8 20 20' } },
  ],
  kaarsen: [
    { tag: 'path', attrs: { d: 'M9 5v4' } },
    { tag: 'rect', attrs: { width: '4', height: '6', x: '7', y: '9', rx: '1' } },
    { tag: 'path', attrs: { d: 'M9 15v2' } },
    { tag: 'path', attrs: { d: 'M17 3v2' } },
    { tag: 'rect', attrs: { width: '4', height: '8', x: '15', y: '5', rx: '1' } },
    { tag: 'path', attrs: { d: 'M17 13v3' } },
    { tag: 'path', attrs: { d: 'M3 3v16a2 2 0 0 0 2 2h16' } },
  ],
  telefoon: [
    { tag: 'rect', attrs: { width: '14', height: '20', x: '5', y: '2', rx: '2', ry: '2' } },
    { tag: 'path', attrs: { d: 'M12 18h.01' } },
  ],
  post: [
    { tag: 'path', attrs: { d: 'm22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7' } },
    { tag: 'rect', attrs: { x: '2', y: '4', width: '20', height: '16', rx: '2' } },
  ],
  meubel: [
    { tag: 'path', attrs: { d: 'M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3' } },
    {
      tag: 'path',
      attrs: {
        d: 'M2 16a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0z',
      },
    },
    { tag: 'path', attrs: { d: 'M4 18v2' } },
    { tag: 'path', attrs: { d: 'M20 18v2' } },
    { tag: 'path', attrs: { d: 'M12 4v9' } },
  ],
  bliksem: [
    {
      tag: 'path',
      attrs: {
        d: 'M15.914 4a1.5 1.5 0 00-2.474-1.561l-9 9A1.5 1.5 0 005.5 14h4.002a.5.5 0 01.471.666L8.086 20a1.5 1.5 0 002.475 1.56l9-9A1.5 1.5 0 0018.5 10h-3.997a.5.5 0 01-.472-.667z',
      },
    },
  ],
} as const satisfies Record<string, readonly Vorm[]>;

export type IcoonNaam = keyof typeof ICONEN;

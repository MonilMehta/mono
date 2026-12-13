import type { ReactNode } from 'react';
import type { ToolId } from '@/lib/tools-registry';
import styles from './tools/workbench.module.css';

// Small prints for the catalogue. The same viewBox fits the desktop and compact layouts.
const inks = {
  sage: ['#c4d0bb', '#283c2d'],
  clay: ['#e2cabb', '#533529'],
  sky: ['#cad5e4', '#253749'],
  butter: ['#e7d9b0', '#504020'],
  lilac: ['#d5cde1', '#40334e'],
  sea: ['#bad5d1', '#214642'],
  rose: ['#e3c6c3', '#553433'],
};
const paper = '#fffdf3';
const arrow = <path d="M78 44h20m-5-5 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>;
const art: Record<Exclude<ToolId, 'library'>, [keyof typeof inks, ReactNode]> = {
  image: ['sage', <>
    <g fill={paper} fillOpacity=".5" stroke="currentColor" strokeOpacity=".7">
      <rect x="21" y="28" width="49" height="32" rx="4"/><rect x="106" y="28" width="56" height="32" rx="4"/>
    </g>
    <text x="45" y="49">JPG</text>{arrow}<text x="134" y="49">WebP</text>
  </>],
  checksum: ['clay', <>
    <text transform="translate(32 44) rotate(-90)" fontSize="11">SHA-256</text>
    <path d="M43 20v48" stroke="currentColor" opacity=".45"/>
    <g fontSize="19"><text x="105" y="40">e3b0 c442</text><text x="105" y="61">98fc 1c14</text></g>
  </>],
  clamp: ['sky', <g fontFamily="var(--font-playfair),serif" fontStyle="italic">
    <text x="34" y="61" fontSize="21">Aa</text><text x="70" y="61" fontSize="34">Aa</text><text x="126" y="61" fontSize="51">Aa</text>
  </g>],
  json: ['lilac', <>
    <g fontSize="56" fontWeight="300"><text x="37" y="62">{'{'}</text><text x="139" y="62">{'}'}</text></g>
    <path stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" d="M60 28h33m-21 11h41m-41 11h27m-39 11h28"/>
    <path stroke={paper} strokeWidth="4.5" strokeLinecap="round" d="M102 28h10m-4 22h8M97 61h10"/>
  </>],
  'json-editor': ['butter', <>
    <rect x="33" y="14" width="110" height="60" rx="5" fill={paper} fillOpacity=".37" stroke="currentColor"/>
    <path d="M34 29h108m-64 0v-15m28 0v15" fill="none" stroke="currentColor" strokeOpacity=".55"/>
    <path d="M43 22h23" stroke="currentColor" strokeWidth="2"/>
    <text x="80" y="57" fontSize="18">{'"id": 1'}</text><path d="M122 40v22" stroke="#af5535" strokeWidth="2"/>
  </>],
  markdown: ['sea', <>
    <text x="49" y="53" fontSize="26"># H1</text><g transform="translate(4)">{arrow}</g>
    <text x="132" y="59" fontSize="44" fontFamily="var(--font-playfair),serif" fontWeight="600">H</text>
  </>],
  diff: ['clay', <>
    <rect x="24" y="19" width="128" height="23" rx="4" fill="#c8765e" opacity=".35"/>
    <rect x="24" y="46" width="128" height="23" rx="4" fill="#a2ba8c"/>
    <text x="78" y="35" fontSize="15">− before</text><text x="74" y="62" fontSize="15">+ after</text>
  </>],
  csv: ['sky', <>
    <rect x="32" y="16" width="112" height="56" rx="4" fill={paper} fillOpacity=".26" stroke="currentColor"/>
    <path fill="currentColor" opacity=".15" d="M32 16h112v19H32z"/>
    <path d="M32 35h112M32 53h112M61 16v56m51-56v56" stroke="currentColor" opacity=".65"/>
    <g fontSize="11"><text x="46" y="30">A</text><text x="86" y="30">B</text><text x="128" y="30">C</text></g>
    <path stroke="currentColor" strokeWidth="3" d="M39 44h14m16 0h20m30 0h17M39 62h8m22 0h33m17 0h11"/>
  </>],
  text: ['sage', <>
    <text x="45" y="55" fontFamily="var(--font-playfair),serif" fontStyle="italic" fontSize="36">ab</text>
    {arrow}<text x="135" y="56" fontSize="34" fontWeight="550">AB</text>
  </>],
  typegen: ['sea', <>
    <text x="44" y="54" fontSize="34">{'{}'}</text>{arrow}
    <rect x="111" y="22" width="44" height="44" rx="5" fill="currentColor"/>
    <text x="136" y="60" fontSize="24" fontFamily="var(--font-sans),sans-serif" fontWeight="650" fill={paper}>TS</text>
  </>],
  'mock-api': ['rose', <>
    <g stroke="currentColor" fill={paper} fillOpacity=".35"><rect x="26" y="19" width="124" height="50" rx="25"/></g>
    <circle cx="48" cy="44" r="5" fill="#527457"/><text x="99" y="50" fontSize="18">200 OK</text>
  </>],
  transfer: ['butter', <>
    <g stroke="currentColor" fill={paper} fillOpacity=".4"><rect x="24" y="20" width="36" height="48" rx="4"/><rect x="116" y="20" width="36" height="48" rx="4"/></g>
    <path stroke="currentColor" strokeWidth="2" d="M32 31h20M32 38h20M32 45h12m80-14h20m-20 7h20m-20 7h12"/>
    <g transform="translate(-1 -7)">{arrow}</g><g transform="rotate(180 88 47.5)">{arrow}</g>
  </>],
  curl: ['lilac', <>
    <rect x="23" y="17" width="130" height="54" rx="6" fill="currentColor"/>
    <g fill={paper}><circle cx="34" cy="27" r="2"/><circle cx="42" cy="27" r="2"/><circle cx="50" cy="27" r="2"/>
    <text x="87" y="57" fontSize="19">$ curl _</text></g>
  </>],
  deeplink: ['sage', <>
    <rect x="89" y="9" width="40" height="70" rx="7" stroke="currentColor" strokeWidth="1.6" fill={paper} fillOpacity=".32"/>
    <path d="M104 16h10m-13 56h16M43 61V46a8 8 0 018-8h58m-8-8 8 8-8 8" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
    <circle cx="43" cy="62" r="5"/>
  </>],
  svg: ['sky', <>
    <path d="M30 61L58 11M118 77l28-50" fill="none" stroke="currentColor"/>
    <path d="M30 61C58 11 118 77 146 27" fill="none" stroke="currentColor" strokeWidth="2.7"/>
    <g fill={paper} stroke="currentColor"><circle cx="58" cy="11" r="3"/><circle cx="118" cy="77" r="3"/>
    <rect x="26" y="57" width="8" height="8"/><rect x="142" y="23" width="8" height="8"/></g>
  </>],
  blurhash: ['butter', <>
    <defs><filter id="mono-blur-print" x="-35%" y="-40%" width="170%" height="180%"><feGaussianBlur stdDeviation="7"/></filter>
      <clipPath id="mono-blur-edge"><rect x="39" y="14" width="98" height="60" rx="6"/></clipPath></defs>
    <g clipPath="url(#mono-blur-edge)"><g filter="url(#mono-blur-print)">
      <path fill="#9abdc5" d="M23 0h128v90H23z"/><circle cx="99" cy="36" r="18" fill="#ffe0aa"/>
      <path d="M23 78L54 27l41 42 33-30 26 44H23" fill="#665776"/><path d="M23 61l71-7 30-17 35 51H23" fill="#cb7752"/>
    </g></g>
  </>],
  'app-asset': ['sea', <>
    {[0,1,2].map(n => <g key={n} transform={`translate(${61 + 23*n} ${22 - n*4}) rotate(${n*11-11} 24 24)`}>
      <rect width="49" height="49" rx="12" fill={['#6b9589','#def0dc',paper][n]} stroke="currentColor"/>
      <path d="M16 17v15m8-15v15m8-15v15" stroke="currentColor" strokeWidth="5" strokeLinecap="round"/>
    </g>)}
  </>],
  color: ['lilac', <>
    {['#5a7967','#dbc275','#c7775f'].map((fill,i) => <circle key={fill} cx={56 + i*32} cy="44" r="24" fill={fill} stroke={paper} strokeWidth="1.7"/>)}
  </>],
  base64: ['sky', <>
    <text x="88" y="36" fontSize="16" letterSpacing="1.6">01001101</text>
    <path stroke="currentColor" opacity=".45" d="M37 44h102"/>
    <text x="88" y="64" fontSize="16" fontWeight="550" letterSpacing="1.6">TW9ubw==</text>
  </>],
  url: ['sage', <>
    <text x="47" y="49" fontSize="15">a b</text>{arrow}<text x="136" y="49" fontSize="15">a%20b</text>
    <path stroke="currentColor" d="M32 54h30m50 0h48"/>
  </>],
  timestamp: ['rose', <>
    <circle cx="46" cy="44" r="24" strokeWidth="1.5" stroke="currentColor" fill={paper} fillOpacity=".42"/>
    <path stroke="currentColor" fill="none" strokeWidth="2" strokeLinecap="round" d="M46 30v14l10 6"/>
    <circle cx="46" cy="44" r="2.5"/><text x="117" y="49" fontSize="17">12:20Z</text>
  </>],
  regex: ['sea', <>
    <rect x="52" y="26" width="72" height="36" rx="4" fill={paper} fillOpacity=".54"/>
    <text x="88" y="52" fontSize="23">{'/[a-z]+/g'}</text>
  </>],
  log: ['clay', <>
    {[0,1,2,3].map(n => <g key={n} transform={`translate(29 ${25+n*13})`} fill={n === 2 ? '#a34634' : 'currentColor'}>
      <circle r="3"/><rect x="12" y="-2" width={[99,82,111,72][n]} height="4" rx="2" opacity={n===2 ? 1 : .66}/>
    </g>)}
  </>],
  qr: ['sky', <>
    <path d="M56 26V12h14m36 0h14v14M56 62v14h14m36 0h14V62" fill="none" stroke="currentColor" strokeWidth="1.6"/>
    <g transform="translate(62 18) scale(4)">
      {[[0,0],[8,0],[0,8]].map(([x,y]) => <g key={x+'-'+y} transform={`translate(${x} ${y})`}>
        <path d="M0 0h5v5H0zM1 1v3h3V1Z" fillRule="evenodd"/><rect x="2" y="2" width="1" height="1"/>
      </g>)}
      <path d="M6 0h1v2H6zM6 3h1v4H5V6h1ZM0 6h2v1H0zm3 0h1v1H3zm5 0h1v2H8zm2 0h3v1h-3zM6 8h1v3H6zm2 1h3v2h-1v-1H8zm4-1h1v2h-1zm-4 3h1v2H8zm3 1h2v1h-2zM6 12h1v1H6z"/>
    </g>
  </>],
};

export function ToolArt({ id }: { id: ToolId }) {
  if (id === 'library') return null;
  const [ink, print] = art[id];
  const [background, color] = inks[ink];
  return <div aria-hidden="true" className={styles.toolArt} style={{ background, color }}>
    <svg viewBox="0 0 176 88" textAnchor="middle" fill="currentColor" fontSize="13" focusable="false">{print}</svg>
  </div>;
}

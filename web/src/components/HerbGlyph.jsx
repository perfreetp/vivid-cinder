// 药材封面图形：为 21 种模型提供统一风格的 SVG 意象图（展馆卡片 / 维护台列表 / 模型选择器共用）
const TONE_BG = {
  cinnabar: 'linear-gradient(145deg,#7d2a1e 0%,#b3402f 100%)',
  gold: 'linear-gradient(145deg,#8a6428 0%,#c9a86a 100%)',
  brown: 'linear-gradient(145deg,#6b4429 0%,#a0714a 100%)',
  cream: 'linear-gradient(145deg,#c3b290 0%,#f0e6cf 100%)',
  tan: 'linear-gradient(145deg,#8f6f45 0%,#c8a878 100%)',
  amber: 'linear-gradient(145deg,#9c6b2f 0%,#d2a45c 100%)',
  red: 'linear-gradient(145deg,#8e2418 0%,#d23b2a 100%)',
  ink: 'linear-gradient(145deg,#1c1612 0%,#4a3a2c 100%)',
  earth: 'linear-gradient(145deg,#7a5c36 0%,#b3925f 100%)',
  jade: 'linear-gradient(145deg,#3a5d4b 0%,#7fa58e 100%)',
  silver: 'linear-gradient(145deg,#6d7a86 0%,#c7d0d8 100%)',
  yellow: 'linear-gradient(145deg,#b8862b 0%,#f0d27a 100%)',
  mint: 'linear-gradient(145deg,#3f6b52 0%,#8fc0a0 100%)',
  olive: 'linear-gradient(145deg,#6b6b35 0%,#b3b36a 100%)',
  orange: 'linear-gradient(145deg,#b35e1e 0%,#e8944a 100%)',
  'red-brown': 'linear-gradient(145deg,#6f3a24 0%,#a9603c 100%)',
  sage: 'linear-gradient(145deg,#5c6b4a 0%,#a8b890 100%)',
  white: 'linear-gradient(145deg,#b9ad92 0%,#f2ead8 100%)',
  'date-red': 'linear-gradient(145deg,#7a2418 0%,#b8402e 100%)',
  honey: 'linear-gradient(145deg,#9c7430 0%,#e0b86a 100%)',
  'amber-dark': 'linear-gradient(145deg,#2e160c 0%,#6b3a20 100%)'
}
export function toneBackground(tone) { return TONE_BG[tone] || TONE_BG.cinnabar }

const S = { strokeLinecap: 'round', strokeLinejoin: 'round' }

function RootBase({ body = '#e7d6b2', line = '#cbb489', rootlets = true }) {
  return (
    <g {...S}>
      <path d="M60 40 C52 46 50 60 52 74 C54 88 58 96 60 100 C62 96 66 88 68 74 C70 60 68 46 60 40 Z" fill={body} stroke={line} strokeWidth="2" />
      <path d="M60 40 L60 28" stroke={line} strokeWidth="7" />
      {[30, 35, 40].map((y) => <ellipse key={y} cx="60" cy={y} rx="5" ry="2" fill="none" stroke="#a9885c" strokeWidth="1.6" />)}
      {rootlets && (
        <g stroke={line} strokeWidth="2" fill="none">
          <path d="M56 96 C50 104 46 108 42 112" /><path d="M64 96 C70 104 74 108 78 112" />
          <path d="M60 100 L60 114" /><path d="M52 92 C46 98 40 100 34 104" /><path d="M68 92 C74 98 80 100 86 104" />
        </g>
      )}
    </g>
  )
}

const GLYPHS = {
  ginseng: () => (
    <g {...S}>
      <path d="M60 46 C52 52 50 66 52 80 C54 92 58 100 60 104 C62 100 66 92 68 80 C70 66 68 52 60 46 Z" fill="#e7d6b2" stroke="#cbb489" strokeWidth="2" />
      <path d="M60 46 L60 32" stroke="#cbb489" strokeWidth="8" />
      {[34, 39, 44].map((y) => <ellipse key={y} cx="60" cy={y} rx="5.5" ry="2.2" fill="none" stroke="#a9885c" strokeWidth="1.6" />)}
      <g stroke="#d9c7a2" strokeWidth="2.2" fill="none"><path d="M55 100 C49 108 45 111 40 115" /><path d="M65 100 C71 108 75 111 80 115" /><path d="M60 104 L60 116" /></g>
      <g fill="#5f8148"><ellipse cx="60" cy="26" rx="4" ry="12" /><ellipse cx="50" cy="28" rx="4" ry="11" transform="rotate(-38 50 28)" /><ellipse cx="70" cy="28" rx="4" ry="11" transform="rotate(38 70 28)" /></g>
      <g fill="#c63a2b">{[[55, 16], [62, 13], [67, 18], [58, 20], [64, 22]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="4.2" />)}</g>
    </g>
  ),
  astragalus: () => (
    <g {...S}>
      <path d="M58 34 C54 55 52 80 55 108 L65 108 C68 80 66 55 62 34 Z" fill="#d8b574" stroke="#b8914f" strokeWidth="2" />
      <path d="M60 34 L60 18" stroke="#7a8a4e" strokeWidth="3.5" />
      <g fill="#6c9055">{[22, 30, 38].map((y, i) => (<g key={y}><ellipse cx={48 - i} cy={y} rx="5" ry="11" transform={`rotate(-55 ${48 - i} ${y})`} /><ellipse cx={72 + i} cy={y + 2} rx="5" ry="11" transform={`rotate(55 ${72 + i} ${y + 2})`} /></g>))}</g>
      <g transform="rotate(18 88 96)"><ellipse cx="88" cy="96" rx="17" ry="9" fill="#f0e0b8" stroke="#c39a58" strokeWidth="3" /><ellipse cx="88" cy="96" rx="9" ry="4.5" fill="none" stroke="#c39a58" strokeWidth="1.6" /></g>
    </g>
  ),
  licorice: () => (
    <g {...S}>
      <path d="M52 26 C48 50 48 84 52 106 L68 106 C72 84 72 50 68 26 Z" fill="#96603c" stroke="#74482c" strokeWidth="2" />
      <g stroke="#74482c" strokeWidth="1.6" fill="none"><path d="M57 30 C55 55 55 85 57 104" /><path d="M63 30 C65 55 65 85 63 104" /></g>
      <ellipse cx="60" cy="26" rx="8" ry="4" fill="#e8d3a2" />
      <g transform="rotate(-12 88 100)"><ellipse cx="88" cy="100" rx="16" ry="8.5" fill="#f2e2b6" stroke="#7d4f30" strokeWidth="3.5" /><g stroke="#c9a86a" strokeWidth="1.4"><path d="M88 92 L88 108" /><path d="M80 96 L96 104" /><path d="M96 96 L80 104" /></g></g>
    </g>
  ),
  yam: () => (
    <g {...S}>
      <path d="M58 14 C50 40 66 60 58 106 C64 108 70 106 70 104 C78 60 62 40 66 14 Z" fill="#e6dac0" stroke="#c9b890" strokeWidth="2" />
      {[30, 48, 66, 84].map((y, i) => <circle key={y} cx={i % 2 ? 63 : 58} cy={y} r="2" fill="#b39a6e" />)}
      <circle cx="70" cy="40" r="4" fill="#dcece6" opacity=".8" />
      <g transform="rotate(14 90 100)"><ellipse cx="90" cy="100" rx="15" ry="8" fill="#f8f3e4" stroke="#d8c9a4" strokeWidth="3" /><ellipse cx="90" cy="100" rx="9" ry="4" fill="none" stroke="#e0d3b0" strokeWidth="1.5" /></g>
    </g>
  ),
  codonopsis: () => (
    <g {...S}>
      <path d="M57 44 C53 66 53 90 56 108 L64 108 C67 90 67 66 63 44 Z" fill="#c9a878" stroke="#a3824f" strokeWidth="2" />
      {[50, 57, 64, 71, 78].map((y) => <ellipse key={y} cx="60" cy={y} rx="6.5" ry="2" fill="none" stroke="#a3824f" strokeWidth="1.8" />)}
      <g fill="#b3925f">{[[54, 40], [60, 37], [66, 40], [57, 34], [63, 34], [60, 30]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="4.6" />)}</g>
      <rect x="57" y="20" width="6" height="12" rx="3" fill="#8f7044" />
    </g>
  ),
  angelica: () => (
    <g {...S}>
      <path d="M60 24 C48 30 46 48 50 62 C53 72 56 78 60 82 C64 78 67 72 70 62 C74 48 72 30 60 24 Z" fill="#c2a06e" stroke="#a07c4c" strokeWidth="2" />
      <ellipse cx="60" cy="30" rx="13" ry="4" fill="none" stroke="#a07c4c" strokeWidth="1.8" />
      <g stroke="#b08a5a" strokeWidth="5" fill="none"><path d="M56 80 C50 92 46 100 42 110" /><path d="M64 80 C70 92 74 100 78 110" /><path d="M60 82 L60 112" /></g>
      <g fill="#8a5a2b">{[[54, 44], [66, 48], [58, 58], [64, 66], [55, 68]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.4" />)}</g>
    </g>
  ),
  goji: () => (
    <g {...S}>
      <path d="M28 108 C40 80 46 56 62 40 C72 30 82 24 92 18" fill="none" stroke="#7a5a38" strokeWidth="4" />
      <g fill="#6f8f52"><ellipse cx="44" cy="70" rx="6" ry="13" transform="rotate(-40 44 70)" /><ellipse cx="70" cy="44" rx="6" ry="13" transform="rotate(50 70 44)" /><ellipse cx="84" cy="26" rx="5" ry="11" transform="rotate(60 84 26)" /></g>
      <g fill="#d23b2a">{[[78, 40], [88, 34], [82, 52], [70, 58], [50, 84], [42, 92], [90, 58]].map(([x, y], i) => <ellipse key={i} cx={x} cy={y} rx="6" ry="8" />)}</g>
    </g>
  ),
  rehmannia: () => (
    <g {...S}>
      <ellipse cx="40" cy="78" rx="20" ry="26" fill="#d8b98a" stroke="#b8945f" strokeWidth="2" />
      <path d="M40 52 L42 34" stroke="#8a7a4e" strokeWidth="4" />
      <path d="M66 60 C82 56 92 68 88 82 C84 96 66 98 58 88 C52 80 54 64 66 60 Z" fill="#241a14" />
      <path d="M74 92 C88 90 96 100 92 110 C86 118 70 116 66 106 C63 99 66 94 74 92 Z" fill="#1c130e" />
      <ellipse cx="66" cy="70" rx="5" ry="2.5" fill="#5a4636" opacity=".8" />
    </g>
  ),
  baizhu: () => (
    <g {...S}>
      <path d="M40 70 C30 58 40 44 54 46 C60 34 78 38 80 52 C94 54 96 72 86 80 C88 94 70 100 60 92 C48 98 34 88 40 70 Z" fill="#c9a878" stroke="#a9854f" strokeWidth="2" />
      <g fill="#b3925f">{[[52, 52], [70, 50], [78, 66], [58, 82], [44, 74]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="6" />)}</g>
      <g fill="#8a5a2b">{[[60, 60], [72, 72], [52, 68]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.2" />)}</g>
      <g transform="rotate(20 92 102)"><rect x="80" y="96" width="24" height="12" rx="5" fill="#e3d0a4" stroke="#a9854f" strokeWidth="2.5" /></g>
    </g>
  ),
  ophiopogon: () => (
    <g {...S}>
      <g stroke="#4f7a4a" strokeWidth="4" fill="none">
        <path d="M60 78 C52 50 44 30 34 14" /><path d="M60 78 C58 48 58 28 60 10" /><path d="M60 78 C68 50 76 30 86 14" />
        <path d="M60 78 C48 56 38 44 26 36" /><path d="M60 78 C72 56 82 44 94 36" /><path d="M60 78 C54 54 50 40 46 22" /><path d="M60 78 C66 54 70 40 74 22" />
      </g>
      <g fill="#e6d7b2" stroke="#cbb489" strokeWidth="1.5">
        <ellipse cx="44" cy="96" rx="7" ry="13" /><ellipse cx="60" cy="100" rx="7" ry="14" /><ellipse cx="76" cy="96" rx="7" ry="13" /><ellipse cx="52" cy="106" rx="6" ry="11" /><ellipse cx="68" cy="106" rx="6" ry="11" />
      </g>
    </g>
  ),
  honeysuckle: () => (
    <g {...S}>
      <path d="M26 108 C44 84 40 60 58 44 C74 30 86 26 96 16" fill="none" stroke="#6b5236" strokeWidth="3.5" />
      <g fill="#557a48"><ellipse cx="44" cy="72" rx="6" ry="12" transform="rotate(-45 44 72)" /><ellipse cx="72" cy="40" rx="6" ry="12" transform="rotate(50 72 40)" /></g>
      <g>
        <g transform="rotate(-24 78 36)"><rect x="74" y="24" width="8" height="26" rx="4" fill="#f2efe2" /><path d="M78 24 L72 14 M78 24 L84 14 M78 24 L78 12" stroke="#e8c95a" strokeWidth="3" /></g>
        <g transform="rotate(18 90 48)"><rect x="86" y="38" width="8" height="24" rx="4" fill="#f2efe2" /><ellipse cx="90" cy="36" rx="4.5" ry="7" fill="#e8c95a" /></g>
        <g transform="rotate(-40 40 44)"><rect x="36" y="34" width="8" height="22" rx="4" fill="#f2efe2" /><path d="M40 34 L35 26 M40 34 L45 26" stroke="#e8c95a" strokeWidth="2.6" /></g>
      </g>
    </g>
  ),
  chrysanthemum: () => (
    <g {...S}>
      <path d="M60 112 L60 58" stroke="#5d7d4a" strokeWidth="4" />
      <ellipse cx="48" cy="86" rx="7" ry="16" fill="#648a52" transform="rotate(-40 48 86)" />
      <ellipse cx="72" cy="78" rx="7" ry="16" fill="#648a52" transform="rotate(40 72 78)" />
      <g transform="translate(60 44)">
        {Array.from({ length: 14 }).map((_, i) => <ellipse key={`o${i}`} cx="0" cy="-26" rx="5" ry="15" fill="#f5efd9" transform={`rotate(${i * (360 / 14)})`} />)}
        {Array.from({ length: 10 }).map((_, i) => <ellipse key={`i${i}`} cx="0" cy="-17" rx="4.5" ry="11" fill="#e9c46a" transform={`rotate(${i * 36 + 18})`} />)}
        <circle r="11" fill="#d9a441" />
      </g>
    </g>
  ),
  mint: () => (
    <g {...S}>
      <rect x="57" y="30" width="6" height="84" rx="2" fill="#6f8f5a" transform="rotate(4 60 72)" />
      {[52, 72, 92].map((y, ni) => (<g key={y}>
        <ellipse cx={44 - ni * 2} cy={y} rx="9" ry="17" fill="#5c8a52" transform={`rotate(-52 ${44 - ni * 2} ${y})`} />
        <ellipse cx={76 + ni * 2} cy={y + 3} rx="9" ry="17" fill="#5c8a52" transform={`rotate(52 ${76 + ni * 2} ${y + 3})`} />
      </g>))}
      <g fill="#b9a7c9">{[20, 26, 32].map((y) => [0, 1, 2, 3, 4].map((i) => <circle key={`${y}-${i}`} cx={60 + Math.cos(i * 1.25) * 7} cy={y + Math.sin(i * 1.25) * 3} r="3.4" />))}</g>
    </g>
  ),
  forsythia: () => (
    <g {...S}>
      <path d="M26 108 C44 84 40 60 60 44 C76 32 88 26 96 14" fill="none" stroke="#7d6244" strokeWidth="3.5" />
      <g fill="#6f8f52"><ellipse cx="42" cy="74" rx="6" ry="12" transform="rotate(-45 42 74)" /><ellipse cx="74" cy="40" rx="6" ry="12" transform="rotate(50 74 40)" /></g>
      <g fill="#c9a24b" stroke="#a8843a" strokeWidth="1.5">
        <ellipse cx="76" cy="44" rx="8" ry="13" /><path d="M76 31 L76 26" stroke="#a8843a" strokeWidth="2.5" />
        <ellipse cx="88" cy="58" rx="7" ry="11" /><ellipse cx="58" cy="62" rx="7" ry="11" />
        <ellipse cx="46" cy="88" rx="7" ry="11" />
      </g>
      <path d="M92 84 C102 80 106 90 100 98 C94 104 84 100 86 90 Z" fill="#d8b86a" />
    </g>
  ),
  tangerine: () => (
    <g {...S}>
      <path d="M30 70 A34 34 0 1 1 84 96" fill="none" stroke="#d97b2b" strokeWidth="17" />
      <path d="M38 74 A26 26 0 1 1 76 92" fill="none" stroke="#b35e1e" strokeWidth="2" strokeDasharray="2 7" />
      <path d="M34 96 A24 24 0 1 0 66 104" fill="none" stroke="#f0e6cf" strokeWidth="10" />
      <g fill="#b35e1e">{[[52, 36], [70, 44], [84, 62], [80, 84], [60, 100], [40, 92]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="2.6" />)}</g>
    </g>
  ),
  cinnamon: () => (
    <g {...S}>
      <g>
        <path d="M44 22 C38 40 38 80 44 100 L58 100 C52 80 52 40 58 22 Z" fill="#96603c" />
        <ellipse cx="51" cy="22" rx="7" ry="4" fill="none" stroke="#6f4528" strokeWidth="3" />
        <path d="M70 30 C66 46 66 78 70 96 L82 96 C78 78 78 46 82 30 Z" fill="#a06a42" />
        <ellipse cx="76" cy="30" rx="6" ry="3.5" fill="none" stroke="#6f4528" strokeWidth="2.6" />
      </g>
      <g transform="rotate(10 92 102)"><ellipse cx="92" cy="102" rx="14" ry="7" fill="#c98f5a" stroke="#7d4f30" strokeWidth="3" /><ellipse cx="92" cy="102" rx="8" ry="3.6" fill="none" stroke="#d9b06a" strokeWidth="1.6" /></g>
    </g>
  ),
  mugwort: () => (
    <g {...S}>
      <path d="M60 112 L60 30" stroke="#7a8a5e" strokeWidth="4" />
      {[44, 62, 80, 98].map((y, ni) => (<g key={y}>
        <path d={`M60 ${y} C${48 - ni} ${y - 6} ${40 - ni} ${y - 16} ${34 - ni * 2} ${y - 26} C${46 - ni} ${y - 18} 54 ${y - 10} 60 ${y}`} fill="#6f8f5a" />
        <path d={`M60 ${y} C${72 + ni} ${y - 6} ${80 + ni} ${y - 16} ${86 + ni * 2} ${y - 26} C${74 + ni} ${y - 18} 66 ${y - 10} 60 ${y}`} fill="#6f8f5a" />
        <path d={`M60 ${y + 2} C${50} ${y - 2} ${44} ${y - 10} ${40} ${y - 18}`} stroke="#e8ecdd" strokeWidth="3" fill="none" />
      </g>))}
    </g>
  ),
  poria: () => (
    <g {...S}>
      <path d="M24 70 C18 52 34 38 52 42 C66 34 84 44 84 62 C96 72 88 92 72 94 C60 104 40 100 34 88 C26 86 22 78 24 70 Z" fill="#6b5138" />
      <g stroke="#4e3a28" strokeWidth="2" fill="none"><path d="M32 60 C46 64 60 62 78 58" /><path d="M30 74 C48 78 66 76 82 72" /><path d="M38 88 C52 90 66 88 76 86" /></g>
      <g fill="#f2ead8" stroke="#d8cbae" strokeWidth="1.5">
        <rect x="70" y="86" width="18" height="18" rx="3" transform="rotate(12 79 95)" />
        <rect x="88" y="74" width="15" height="15" rx="3" transform="rotate(-10 95 81)" />
        <rect x="60" y="100" width="15" height="15" rx="3" />
      </g>
    </g>
  ),
  jujube: () => (
    <g {...S}>
      <path d="M26 106 C44 84 40 58 60 42 C76 30 88 24 96 14" fill="none" stroke="#8a6238" strokeWidth="3.5" />
      <g fill="#6f8f52"><ellipse cx="42" cy="76" rx="6" ry="12" transform="rotate(-45 42 76)" /><ellipse cx="74" cy="40" rx="6" ry="12" transform="rotate(50 74 40)" /></g>
      <g fill="#9e2f22">{[[74, 42], [86, 56], [60, 60], [46, 88], [70, 84], [56, 98]].map(([x, y], i) => <ellipse key={i} cx={x} cy={y} rx="7" ry="10" />)}</g>
      <ellipse cx="92" cy="96" rx="9" ry="12" fill="#9e2f22" /><ellipse cx="92" cy="98" rx="5" ry="7" fill="#c98a5a" />
    </g>
  ),
  longan: () => (
    <g {...S}>
      <path d="M30 108 C44 80 44 56 60 40 C72 28 84 22 94 12" fill="none" stroke="#7a5a38" strokeWidth="3.5" />
      <g stroke="#4f7a4a" strokeWidth="3.5" fill="none"><path d="M52 52 C40 44 32 38 24 30" /><path d="M64 40 C76 34 84 28 92 20" /></g>
      <g fill="#b08a5a" stroke="#8f6c42" strokeWidth="1.5">
        <circle cx="56" cy="66" r="13" /><circle cx="74" cy="60" r="12" /><circle cx="66" cy="82" r="12" /><circle cx="48" cy="84" r="11" />
      </g>
      <circle cx="90" cy="92" r="13" fill="#b08a5a" /><circle cx="90" cy="92" r="9.5" fill="#f7f2e2" /><circle cx="90" cy="92" r="4" fill="#3a2a1c" />
    </g>
  ),
  ejiao: () => (
    <g {...S}>
      <g transform="rotate(-8 60 52)"><rect x="30" y="30" width="60" height="40" rx="4" fill="#43200f" /><rect x="38" y="38" width="44" height="24" rx="2" fill="none" stroke="#e8c878" strokeWidth="2" /><text x="60" y="57" textAnchor="middle" fontSize="17" fill="#e8c878" fontFamily="SimSun,serif" fontWeight="bold">阿胶</text></g>
      <g transform="rotate(6 62 88)"><rect x="34" y="78" width="56" height="34" rx="4" fill="#35180c" /></g>
      <rect x="86" y="86" width="12" height="22" rx="2" fill="#6b3a20" opacity=".85" transform="rotate(18 92 97)" />
    </g>
  )
}

export default function HerbGlyph({ kind, className, label }) {
  const draw = GLYPHS[kind] || GLYPHS.ginseng
  return (
    <svg className={className} viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" role="img" aria-label={label || kind}>
      {draw()}
    </svg>
  )
}

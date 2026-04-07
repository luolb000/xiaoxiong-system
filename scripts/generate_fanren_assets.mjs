import fs from 'node:fs/promises'
import path from 'node:path'

const root = '/home/luolb/.openclaw/workspace/xiaoxiong-system'
const assetRoot = path.join(root, 'frontend/src/assets/fanren')

const toneMap = {
  jade: { start: '#1f6f63', end: '#7ed0b9', glow: '#dff8ef', line: '#b8e8d8' },
  ink: { start: '#172231', end: '#496179', glow: '#dde7f4', line: '#bfcce0' },
  amber: { start: '#6a3e18', end: '#f0b96b', glow: '#fff0d6', line: '#f7d7a0' },
  crimson: { start: '#5c1f2a', end: '#d96b7e', glow: '#ffe1e7', line: '#f1b0bf' },
  sky: { start: '#244a70', end: '#7ebef2', glow: '#e0f1ff', line: '#bbdcfb' },
  violet: { start: '#44356f', end: '#a88ef1', glow: '#ede7ff', line: '#d3c7ff' },
  gold: { start: '#584317', end: '#f1d27a', glow: '#fff5d7', line: '#f3e0a2' },
}

const catalog = [
  { category: 'characters', key: 'hanli', name: '韩立', title: '青衫修士', glyph: '韩', tone: 'jade', shape: 'character' },
  { category: 'bosses', key: 'mo-dafu', name: '墨大夫', title: '七玄门旧影', glyph: '墨', tone: 'ink', shape: 'boss' },
  { category: 'bosses', key: 'wangchan', name: '王蝉', title: '血灵大法', glyph: '蝉', tone: 'amber', shape: 'boss' },
  { category: 'bosses', key: 'jiyin', name: '极阴祖师', title: '阴魂缠身', glyph: '极', tone: 'violet', shape: 'boss' },
  { category: 'bosses', key: 'yuancha', name: '元刹圣祖分魂', title: '圣祖残影', glyph: '元', tone: 'crimson', shape: 'boss' },
  { category: 'bosses', key: 'kongjian', name: '空间节点与界面之力', title: '终局界障', glyph: '界', tone: 'sky', shape: 'boss' },
  { category: 'skills', key: 'changchun', name: '长春功', title: '木灵养气', glyph: '功', tone: 'jade', shape: 'skill' },
  { category: 'skills', key: 'qingyuan', name: '青元剑诀', title: '剑诀主修', glyph: '剑', tone: 'sky', shape: 'skill' },
  { category: 'skills', key: 'dayan', name: '大衍诀', title: '神识推演', glyph: '衍', tone: 'violet', shape: 'skill' },
  { category: 'skills', key: 'mingwang', name: '明王诀', title: '护体强身', glyph: '王', tone: 'amber', shape: 'skill' },
  { category: 'skills', key: 'yuanci', name: '元磁神光', title: '重压破防', glyph: '磁', tone: 'crimson', shape: 'skill' },
  { category: 'skills', key: 'tianmo', name: '梵圣真魔功', title: '真魔合流', glyph: '魔', tone: 'ink', shape: 'skill' },
  { category: 'artifacts', key: 'qingzhu', name: '青竹蜂云剑', title: '剑阵锋芒', glyph: '青', tone: 'jade', shape: 'artifact' },
  { category: 'artifacts', key: 'xutian', name: '虚天鼎', title: '鼎影镇压', glyph: '鼎', tone: 'gold', shape: 'artifact' },
  { category: 'artifacts', key: 'fenglei', name: '风雷翅', title: '机动先手', glyph: '翅', tone: 'sky', shape: 'artifact' },
  { category: 'artifacts', key: 'gui', name: '鬼罗幡', title: '控场压制', glyph: '幡', tone: 'violet', shape: 'artifact' },
  { category: 'artifacts', key: 'wuzi', name: '五子同心魔', title: '魔影连动', glyph: '魔', tone: 'crimson', shape: 'artifact' },
  { category: 'artifacts', key: 'yuanci-shan', name: '元磁山', title: '重宝镇界', glyph: '山', tone: 'ink', shape: 'artifact' },
  { category: 'artifacts', key: 'zhangtianping', name: '掌天瓶', title: '藏锋底牌', glyph: '瓶', tone: 'gold', shape: 'artifact' },
]

const frameCatalog = [
  { key: 'frame-jade', tone: 'jade', label: '青木框' },
  { key: 'frame-ink', tone: 'ink', label: '玄墨框' },
  { key: 'frame-gold', tone: 'gold', label: '鎏金框' },
]

function buildSymbol(shape, lineColor) {
  if (shape === 'artifact') {
    return `
      <path d="M256 140 L324 220 L286 380 L226 380 L188 220 Z" fill="none" stroke="${lineColor}" stroke-width="8" stroke-linejoin="round"/>
      <circle cx="256" cy="228" r="18" fill="none" stroke="${lineColor}" stroke-width="8"/>
      <path d="M228 382 L284 382" stroke="${lineColor}" stroke-width="8" stroke-linecap="round"/>
    `
  }
  if (shape === 'skill') {
    return `
      <path d="M180 310 C220 208 274 176 334 166 C314 218 302 268 308 344 C250 336 212 326 180 310 Z" fill="none" stroke="${lineColor}" stroke-width="8" stroke-linejoin="round"/>
      <path d="M214 298 C248 260 280 230 315 200" stroke="${lineColor}" stroke-width="6" stroke-linecap="round"/>
      <path d="M194 332 L322 176" stroke="${lineColor}" stroke-width="4" stroke-linecap="round" opacity="0.6"/>
    `
  }
  return `
    <path d="M174 372 C202 286 224 198 258 150 C293 198 316 286 338 372" fill="none" stroke="${lineColor}" stroke-width="8" stroke-linejoin="round"/>
    <circle cx="256" cy="144" r="42" fill="none" stroke="${lineColor}" stroke-width="8"/>
    <path d="M214 238 C236 254 276 254 298 238" fill="none" stroke="${lineColor}" stroke-width="6" stroke-linecap="round"/>
  `
}

function buildCardSvg(item) {
  const tone = toneMap[item.tone] || toneMap.jade
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg width="768" height="1024" viewBox="0 0 768 1024" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bg-${item.key}" x1="96" y1="80" x2="672" y2="944" gradientUnits="userSpaceOnUse">
      <stop stop-color="${tone.start}" />
      <stop offset="1" stop-color="${tone.end}" />
    </linearGradient>
    <radialGradient id="glow-${item.key}" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(570 198) rotate(134.116) scale(332.815 287.139)">
      <stop stop-color="${tone.glow}" stop-opacity="0.95" />
      <stop offset="1" stop-color="${tone.glow}" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect x="26" y="26" width="716" height="972" rx="46" fill="url(#bg-${item.key})"/>
  <rect x="44" y="44" width="680" height="936" rx="34" stroke="${tone.line}" stroke-opacity="0.86" stroke-width="3"/>
  <circle cx="606" cy="198" r="210" fill="url(#glow-${item.key})"/>
  <circle cx="152" cy="180" r="84" fill="${tone.glow}" fill-opacity="0.16"/>
  <path d="M92 876 C188 810 300 812 374 876 C452 944 572 946 676 852" stroke="${tone.line}" stroke-opacity="0.28" stroke-width="8" stroke-linecap="round"/>
  <g opacity="0.96">
    <rect x="106" y="128" width="300" height="48" rx="24" fill="rgba(255,255,255,0.12)"/>
    <text x="132" y="160" fill="#F7F3EA" font-size="22" font-family="'Microsoft YaHei', 'PingFang SC', sans-serif" letter-spacing="6">${item.category.toUpperCase()}</text>
  </g>
  <g transform="translate(0 12)">
    ${buildSymbol(item.shape, tone.line)}
  </g>
  <circle cx="256" cy="282" r="116" fill="rgba(255,255,255,0.08)"/>
  <text x="256" y="318" text-anchor="middle" fill="#FBF7EE" font-size="92" font-weight="700" font-family="'Microsoft YaHei', 'PingFang SC', sans-serif">${item.glyph}</text>
  <text x="96" y="704" fill="#F7F3EA" font-size="58" font-weight="700" font-family="'Microsoft YaHei', 'PingFang SC', sans-serif">${item.name}</text>
  <text x="96" y="758" fill="${tone.glow}" font-size="28" font-family="'Microsoft YaHei', 'PingFang SC', sans-serif">${item.title}</text>
  <rect x="96" y="804" width="576" height="1" fill="${tone.line}" fill-opacity="0.38"/>
  <text x="96" y="856" fill="#EEF4F8" font-size="24" font-family="'Microsoft YaHei', 'PingFang SC', sans-serif">本地统一卡面 · 后续可按动画参考替换</text>
  <text x="96" y="902" fill="#EEF4F8" fill-opacity="0.74" font-size="20" font-family="'Microsoft YaHei', 'PingFang SC', sans-serif">key: ${item.key}</text>
  <text x="624" y="942" text-anchor="end" fill="${tone.glow}" font-size="22" font-family="'Microsoft YaHei', 'PingFang SC', sans-serif">凡人修仙传</text>
</svg>`
}

function buildFrameSvg(item) {
  const tone = toneMap[item.tone] || toneMap.jade
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg width="768" height="1024" viewBox="0 0 768 1024" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect x="28" y="28" width="712" height="968" rx="44" fill="none" stroke="${tone.line}" stroke-width="8"/>
  <rect x="52" y="52" width="664" height="920" rx="30" fill="none" stroke="${tone.glow}" stroke-opacity="0.72" stroke-width="2"/>
  <path d="M112 94 H656" stroke="${tone.line}" stroke-opacity="0.3" stroke-width="4"/>
  <path d="M112 930 H656" stroke="${tone.line}" stroke-opacity="0.3" stroke-width="4"/>
  <circle cx="116" cy="116" r="18" fill="${tone.glow}" fill-opacity="0.5"/>
  <circle cx="652" cy="908" r="18" fill="${tone.glow}" fill-opacity="0.5"/>
  <text x="384" y="104" text-anchor="middle" fill="${tone.glow}" font-size="20" font-family="'Microsoft YaHei', 'PingFang SC', sans-serif">${item.label}</text>
</svg>`
}

async function ensureDir(dirPath) {
  await fs.mkdir(dirPath, { recursive: true })
}

async function main() {
  const categories = ['characters', 'bosses', 'artifacts', 'skills', 'frames']
  await Promise.all(categories.map((category) => ensureDir(path.join(assetRoot, category))))

  for (const item of catalog) {
    const filePath = path.join(assetRoot, item.category, `${item.key}-card.svg`)
    await fs.writeFile(filePath, buildCardSvg(item), 'utf8')
  }

  for (const item of frameCatalog) {
    const filePath = path.join(assetRoot, 'frames', `${item.key}.svg`)
    await fs.writeFile(filePath, buildFrameSvg(item), 'utf8')
  }

  console.log(`Generated ${catalog.length + frameCatalog.length} fanren SVG assets.`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

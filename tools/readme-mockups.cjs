// Draws the mock-ups shown in the README: the mods as they look in the Code tab of Claude, in French and
// English, dark and light, written to docs/readme/<scene>.<lang>.<theme>.png.
//
// These are mock-ups, said so under each image: the mods are drawn only inside the Claude app, which no
// script can capture. Texts, icons, colours and layout follow the mods' own code (locales, ICONS, COLORS,
// GAUGE_FILL_WARNING, DIAL_COLORS…); the figures are an example.
//
// Run from the repository root: npm run readme-mockups
// The app's own face can be given as a .woff2 file in README_FONT; without it, the system face stands in.
const { app, BrowserWindow } = require('electron')
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const OUT = path.join(ROOT, 'docs', 'readme')
const ZOOM = 2
const WIDTH = 760

const THEMES = {
  dark: {
    page: '#1f1e1d', panel: '#262624', row: '#30302e', btn: '#454545', text: '#f5f4ef', text2: '#a6a39b', faint: '#73716b',
    border: 'rgba(255,255,255,.10)', strong: 'rgba(255,255,255,.20)', fill: 'rgba(255,255,255,.16)',
    warn: '#e49c06', warnFill: '#b36b004d', warnBorder: '#f2a60099', claude: '#d97757', success: '#3fb950', error: '#f85149',
  },
  light: {
    page: '#faf9f5', panel: '#ffffff', row: '#f0eee6', btn: '#dedcd3', text: '#141413', text2: '#5e5d59', faint: '#8f8d86',
    border: 'rgba(20,20,19,.10)', strong: 'rgba(20,20,19,.22)', fill: 'rgba(20,20,19,.12)',
    warn: '#8a5a00', warnFill: '#f2a60040', warnBorder: '#c98a0099', claude: '#c96442', success: '#1a7f37', error: '#cf222e',
  },
}

const NB = '\u00a0'
const TEXTS = {
  fr: {
    reply: [
      'T42 est fait\u00a0: 12 tests ajoutés, `npm test` vert.',
      '**Le test de capture «\u00a0scène vide\u00a0» échoue encore**\u00a0: le rendu attend une caméra qui n\'existe pas.',
      'L\'export PNG passe jusqu\'à 4096 px. **Le rendu à 125\u00a0% n\'est pas vérifié**, faute de second écran.',
      'Je passe à T43, le bouton d\'export.',
    ],
    boxTitle: (n) => `${n} point${n > 1 ? 's' : ''} à voir`,
    items: ['Le test de capture «\u00a0scène vide\u00a0» échoue encore', 'Le rendu à 125\u00a0% n\'est pas vérifié'],
    more: (n) => `+ ${n} autres`,
    agentsMore: (n) => `+ ${n} autres agents`,
    agents: [
      ['running', 'T43 · bouton d\'export', 'Sonnet', 'Edit src/export.mjs', '6m12', 34, '68.4k'],
      ['running', 'Chercher les appels de toPng', 'Haiku', 'Grep toPng', '48s', 6, '12.1k'],
      ['running', 'T45 · migration du format', 'Opus', 'Read src/store.mjs', '14m03', 76, '152k'],
      ['done', 'T42 · captures headless', 'Sonnet', '', '12m40', 71, '142k'],
    ],
    gauge: [
      [`Conversation${NB}: 82${NB}%`, '164k / 200k tokens · résumé auto à 180k', 82],
      [`Quota 5 h${NB}: 41${NB}%`, `remis à zéro à 14${NB}h`, 41],
      [`Semaine${NB}: 18${NB}%`, `lundi à 9${NB}h`, 18],
    ],
    short: [`Conv. 82${NB}%`, `5 h 41${NB}%`, `Sem. 18${NB}%`],
    regie: `· 50${NB}% max`,
    prompt: 'Réponds à Claude…',
    stop: '● Dictée · stop',
  },
  en: {
    reply: [
      'T42 is done: 12 tests added, `npm test` green.',
      '**The “empty scene” capture test still fails**: the render waits for a camera that does not exist.',
      'PNG export works up to 4096 px. **Rendering at 125% is not verified**, as there is no second screen.',
      'Moving on to T43, the export button.',
    ],
    boxTitle: (n) => `${n} point${n > 1 ? 's' : ''} to check`,
    items: ['The “empty scene” capture test still fails', 'Rendering at 125% is not verified'],
    more: (n) => `+ ${n} more`,
    agentsMore: (n) => `+ ${n} other agents`,
    agents: [
      ['running', 'T43 · export button', 'Sonnet', 'Edit src/export.mjs', '6m12', 34, '68.4k'],
      ['running', 'Find the calls to toPng', 'Haiku', 'Grep toPng', '48s', 6, '12.1k'],
      ['running', 'T45 · format migration', 'Opus', 'Read src/store.mjs', '14m03', 76, '152k'],
      ['done', 'T42 · headless captures', 'Sonnet', '', '12m40', 71, '142k'],
    ],
    gauge: [
      ['Context: 82%', '164k / 200k tokens · auto-compact at 180k', 82],
      ['5 h quota: 41%', 'resets at 2 PM', 41],
      ['Week: 18%', 'Mon 9 AM', 18],
    ],
    short: ['Ctx 82%', '5 h 41%', 'Wk 18%'],
    regie: '· 50% max',
    prompt: 'Reply to Claude…',
    stop: '● Dictée · stop',
  },
}

const ICONS = { running: '●', done: '✓', failed: '✗', stopped: '■' }
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>')

const mic = (color) =>
  `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2.5" width="6" height="11.5" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3.5M8.5 21.5h7"/></svg>`
const dial = (used, color) => {
  const a = (used / 100) * 2 * Math.PI
  const x = 8 + 6 * Math.sin(a)
  const y = 8 - 6 * Math.cos(a)
  const big = used > 50 ? 1 : 0
  return `<svg width="16" height="16" viewBox="0 0 16 16" style="flex:0 0 16px"><circle cx="8" cy="8" r="7" fill="none" stroke="${color}" stroke-width="1.5"/><path d="M8 8V2A6 6 0 ${big} 1 ${x.toFixed(2)} ${y.toFixed(2)}Z" fill="${color}"/></svg>`
}
const wave = (color) => {
  const levels = [1, 3, 5, 2, 7, 8, 4, 2, 1, 3, 6, 5, 4, 2, 1, 0, 1, 3, 5, 7, 8, 6, 3, 1]
  const w = 96
  const h = 18
  const step = w / (levels.length - 1)
  const top = levels.map((l, i) => `${(i * step).toFixed(1)},${(h / 2 - (l / 8) * (h / 2 - 1)).toFixed(1)}`)
  const bottom = levels.map((l, i) => `${(i * step).toFixed(1)},${(h / 2 + (l / 8) * (h / 2 - 1)).toFixed(1)}`).reverse()
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="flex:0 0 ${w}px"><polygon points="${[...top, ...bottom].join(' ')}" fill="${color}"/></svg>`
}

function gaugeRow(t, x, recording) {
  // While dictating, the wave takes room: the Régie gives up its text, then the labels go short (the mod's order).
  const cells = x.gauge
    .map(([long, detail, percent], index) => {
      const label = recording ? x.short[index] : long
      const warn = percent >= 80
      // As the mod shares the room: a gauge whose second line fits keeps its width, the context one takes what is left.
      const grow = index === 0 ? 'flex:1 1 auto' : 'flex:0 0 auto'
      return `<div class="cell${warn ? ' warn' : ''}" style="${grow}"><div class="fill" style="width:${percent}%"></div><div class="in"><div class="l1">${esc(label)}</div><div class="l2">${esc(detail)}</div></div></div>`
    })
    .join('')
  const button = recording
    ? `<span class="btn on">${esc(x.stop)} ${mic(t.page)}</span>${wave(t.success)}`
    : `<span class="btn">Dictée ${mic(t.text)}</span>`
  return `<div class="dictee">${button}<div class="cells">${cells}</div><div class="regie">${dial(50, t.success)}<span class="sq">−</span><span>P5</span><span class="sq">+</span>${recording ? '' : `<span class="dim">${esc(x.regie)}</span>`}</div></div>`
}

function band(t, x, rows, more) {
  const lines = rows
    .map(([state, description, model, action, duration, percent, tokens]) => {
      const bar = percent >= 90 ? t.error : percent >= 70 ? t.warn : t.success
      const color = { running: t.claude, done: t.success, failed: t.error, stopped: t.warn }[state]
      return `<div class="agent"><span style="color:${color}">${ICONS[state]}</span><span>${esc(description)}</span><span class="dim">${model}</span><span class="dim">${esc(action)}</span><span style="flex:1"></span><span class="dim">${duration}</span><span class="bar"><i style="width:${percent}%;background:${bar}"></i></span><span class="dim">${percent}%</span><span class="dim">${tokens}</span></div>`
    })
    .join('')
  return `<div class="band">${lines}${more ? `<div class="dim">${esc(x.agentsMore(more))}</div>` : ''}</div>`
}

function reply(t, x, more) {
  const items = x.items.map((item) => `<div>• ${esc(item)}</div>`).join('')
  const count = x.items.length + more
  return `<div class="reply"><div class="box"><div class="title">${esc(x.boxTitle(count))}</div>${items}${more ? `<div class="dim">${esc(x.more(more))}</div>` : ''}</div>${x.reply.map((p) => `<p>${inline(p)}</p>`).join('')}</div>`
}

const prompt = (x) => `<div class="prompt">${esc(x.prompt)}</div>`

const SCENES = {
  hero: (t, x) => `${reply(t, x, 0)}${band(t, x, x.agents.slice(0, 2), 0)}${gaugeRow(t, x, false)}${prompt(x)}`,
  gauges: (t, x) => gaugeRow(t, x, false),
  dictation: (t, x) => gaugeRow(t, x, true),
  agents: (t, x) => band(t, x, x.agents, 2),
  highlights: (t, x) => reply(t, x, 0),
}

function page(scene, lang, theme) {
  const t = THEMES[theme]
  const x = TEXTS[lang]
  const font = process.env.README_FONT && fs.existsSync(process.env.README_FONT)
    ? `@font-face{font-family:app;src:url(data:font/woff2;base64,${fs.readFileSync(process.env.README_FONT).toString('base64')});font-weight:300 800}`
    : ''
  return `<!doctype html><meta charset="utf-8"><style>${font}
html{zoom:${ZOOM}} body{margin:0;background:${t.page};color:${t.text};font:13px/1.45 app,system-ui,"Segoe UI",sans-serif;font-feature-settings:"pnum" 1}
#shot{width:${WIDTH}px;padding:16px;box-sizing:border-box;display:flex;flex-direction:column;gap:8px;background:${t.page}}
.dim{color:${t.text2}} b{font-weight:600} code{font:12px ui-monospace,Consolas,monospace;background:${t.row};padding:1px 4px;border-radius:4px}
.reply{padding:4px 6px} .reply p{margin:6px 0;color:${t.text}}
.box{border:1px solid ${t.warn};border-radius:8px;padding:6px 12px;margin-bottom:8px} .box .title{color:${t.warn};font-weight:600}
.band{display:flex;flex-direction:column;gap:3px;padding:2px 4px}
.agent{display:flex;align-items:center;gap:8px;white-space:nowrap}
.bar{flex:0 0 80px;height:4px;border-radius:2px;background:${t.strong};overflow:hidden} .bar i{display:block;height:100%}
.dictee{display:flex;align-items:center;gap:10px;height:38px;padding:0 4px}
.btn{flex:0 0 auto;display:inline-flex;align-items:center;gap:7px;height:26px;padding:0 12px;border-radius:6px;background:${t.btn}}
.btn.on{background:${t.text};color:${t.page}}
.cells{flex:1 1 0;min-width:0;display:flex;gap:6px;justify-content:center}
.cell{position:relative;max-width:240px;min-width:0;border:1px solid ${t.strong};border-radius:8px;padding:2px 10px;overflow:hidden}
.cell .fill{position:absolute;left:0;top:0;bottom:0;background:${t.fill}}
.cell.warn{border-color:${t.warnBorder}} .cell.warn .fill{background:${t.warnFill}} .cell.warn .l1{color:${t.warn}}
.in{position:relative} .l1{white-space:nowrap} .l2{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:11.7px;color:${t.text}}
.regie{flex:0 0 auto;display:flex;align-items:center;gap:6px}
.sq{display:inline-flex;align-items:center;justify-content:center;width:26px;height:24px;border-radius:6px;background:${t.btn}}
.prompt{border:1px solid ${t.strong};border-radius:12px;padding:12px 14px;color:${t.faint};background:${t.panel}}
</style><body><div id="shot">${SCENES[scene](t, x)}</div></body>`
}

app.disableHardwareAcceleration()
app.on('window-all-closed', () => {})
app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const tmp = fs.mkdtempSync(path.join(app.getPath('temp'), 'readme-mockups-'))
  for (const scene of Object.keys(SCENES)) {
    for (const lang of Object.keys(TEXTS)) {
      for (const theme of Object.keys(THEMES)) {
        const file = path.join(tmp, `${scene}.${lang}.${theme}.html`)
        fs.writeFileSync(file, page(scene, lang, theme))
        const win = new BrowserWindow({ show: false, width: WIDTH * ZOOM + 40, height: 1400, webPreferences: { offscreen: true } })
        await win.loadFile(file)
        await new Promise((resolve) => setTimeout(resolve, 400))
        const rect = await win.webContents.executeJavaScript(
          // Under the page's zoom the box is measured in device pixels already.
          `(() => { const b = document.getElementById('shot').getBoundingClientRect(); return { width: Math.ceil(b.width), height: Math.ceil(b.height) } })()`,
        )
        const image = await win.webContents.capturePage({ x: 0, y: 0, ...rect })
        fs.writeFileSync(path.join(OUT, `${scene}.${lang}.${theme}.png`), image.toPNG())
        win.destroy()
      }
    }
  }
  fs.rmSync(tmp, { recursive: true, force: true })
  app.quit()
})

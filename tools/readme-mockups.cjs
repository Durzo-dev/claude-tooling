// Draws the mock-ups shown in the README: the mods as they look in the Code tab of Claude, in French and
// English, dark and light, written to docs/readme/<scene>.<lang>.<theme>.png (a still) and, for the
// scenes that move, <scene>.<lang>.<theme>.anim.png (an APNG, looping, see tools/apng.cjs).
//
// These are mock-ups, said so under each image: the mods are drawn only inside the Claude app, which no
// script can capture. Texts, icons, colours and layout follow the mods' own code (locales, ICONS, COLORS,
// GAUGE_FILL_WARNING, DIAL_COLORS, marquee.ts…); the figures are an example.
//
// Each scene is a function of the time `s` in seconds: the still is the scene at s = 0, without motion;
// the animation is the scene drawn FPS times a second over its loop, in the page, then captured.
//
// Run from the repository root: npm run readme-mockups
// The app's own face can be given as a .woff2 file in README_FONT; without it, the system face stands in.
const { app, BrowserWindow } = require('electron')
const fs = require('fs')
const path = require('path')
const { encodeApng } = require('./apng.cjs')

const ROOT = path.join(__dirname, '..')
const OUT = path.join(ROOT, 'docs', 'readme')
const ZOOM = 2
const WIDTH = 760
const FPS = 12
// The mod's marquee (dictee-button/hooks/marquee.ts): 24 px a second, 32 px between the text and its copy,
// a rest of 15 % of each loop with the text at its start.
const MARQUEE_SPEED = 24
const MARQUEE_GAP = 32
const MARQUEE_PAUSE = 0.15

// The Code tab's own colours, read on a capture of the real app (dark); light: the same roles in the light theme.
// page: the conversation; panel: the band above the prompt that holds the mods' rows; input: the prompt box.
const THEMES = {
  dark: {
    page: '#191919', panel: '#252525', input: '#303030', inputBorder: '#404040', btn: '#454545', send: '#c6613f',
    text: '#f0f0f0', text2: '#a6a6a6', faint: '#8c8c8c', code: '#2e2e2e',
    fill: '#515151', cellBorder: '#414141', track: 'rgba(255,255,255,.16)',
    warn: '#e49c06', warnFill: '#b36b004d', warnBorder: '#f2a60099', claude: '#d97757', success: '#3fb950', error: '#f85149',
  },
  light: {
    page: '#f9f9f7', panel: '#eeeeea', input: '#ffffff', inputBorder: '#d6d6d1', btn: '#dfdfda', send: '#c6613f',
    text: '#1a1a1a', text2: '#5f5f5b', faint: '#8f8f8a', code: '#e9e9e5',
    fill: '#d0d0cb', cellBorder: '#c6c6c1', track: 'rgba(0,0,0,.14)',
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
    agentsMore: (n) => (n > 1 ? `+ ${n} autres agents` : `+ ${n} autre agent`),
    // state, task, model, last action, seconds run, context fill (%)
    agents: [
      ['running', 'T43 · bouton d\'export', 'Sonnet', 'Edit src/export.mjs', 372, 34],
      ['running', 'Chercher les appels de toPng', 'Haiku', 'Grep toPng', 48, 6],
      ['running', 'T45 · migration du format', 'Opus', 'Read src/store.mjs', 843, 76],
      ['done', 'T42 · captures headless', 'Sonnet', '', 760, 71],
    ],
    newcomer: ['running', 'T47 · traductions', 'Haiku', 'Read locales/fr.json', 0, 3],
    gauge: [
      (p) => `Conversation${NB}: ${p}${NB}%`,
      (p) => `Quota 5 h${NB}: ${p}${NB}%`,
      (p) => `Semaine${NB}: ${p}${NB}%`,
    ],
    short: [(p) => `Conv. ${p}${NB}%`, (p) => `5 h ${p}${NB}%`, (p) => `Sem. ${p}${NB}%`],
    details: ['164k / 200k tokens · résumé auto à 180k', `remis à zéro à 14${NB}h`, `lundi à 9${NB}h`],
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
    agentsMore: (n) => (n > 1 ? `+ ${n} other agents` : `+ ${n} other agent`),
    agents: [
      ['running', 'T43 · export button', 'Sonnet', 'Edit src/export.mjs', 372, 34],
      ['running', 'Find the calls to toPng', 'Haiku', 'Grep toPng', 48, 6],
      ['running', 'T45 · format migration', 'Opus', 'Read src/store.mjs', 843, 76],
      ['done', 'T42 · headless captures', 'Sonnet', '', 760, 71],
    ],
    newcomer: ['running', 'T47 · translations', 'Haiku', 'Read locales/en.json', 0, 3],
    gauge: [(p) => `Context: ${p}%`, (p) => `5 h quota: ${p}%`, (p) => `Week: ${p}%`],
    short: [(p) => `Ctx ${p}%`, (p) => `5 h ${p}%`, (p) => `Wk ${p}%`],
    details: ['164k / 200k tokens · auto-compact at 180k', 'resets at 2 PM', 'Mon 9 AM'],
    regie: '· 50% max',
    prompt: 'Reply to Claude…',
    stop: '● Dictée · stop',
  },
}

const ICONS = { running: '●', done: '✓', failed: '✗', stopped: '■' }
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`(.+?)`/g, '<code>$1</code>')
// As the band words them (agents/hooks/rows.ts formatDuration, formatTokens).
const duration = (seconds) => {
  const whole = Math.max(0, Math.floor(seconds))
  return whole < 60 ? `${whole}s` : `${Math.floor(whole / 60)}m${String(whole % 60).padStart(2, '0')}`
}
const tokens = (count) => (count < 1000 ? String(Math.round(count)) : count < 100000 ? `${(count / 1000).toFixed(1)}k` : `${Math.round(count / 1000)}k`)
const ramp = (s, from, to, start, end) => from + (to - from) * Math.min(1, Math.max(0, (s - start) / (end - start)))

const mic = (color) =>
  `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2.5" width="6" height="11.5" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3.5M8.5 21.5h7"/></svg>`
const dial = (used, color) => {
  const a = (used / 100) * 2 * Math.PI
  const x = 8 + 6 * Math.sin(a)
  const y = 8 - 6 * Math.cos(a)
  const big = used > 50 ? 1 : 0
  return `<svg width="16" height="16" viewBox="0 0 16 16" style="flex:0 0 16px"><circle cx="8" cy="8" r="7" fill="none" stroke="${color}" stroke-width="1.5"/><path d="M8 8V2A6 6 0 ${big} 1 ${x.toFixed(2)} ${y.toFixed(2)}Z" fill="${color}"/></svg>`
}
// The 24 last microphone levels (0 to 8) at time s, as a voice would move them: the wave of the mod, mirrored.
const levels = (s) =>
  Array.from({ length: 24 }, (_, i) => {
    const at = s * FPS - (23 - i)
    const voice = Math.abs(Math.sin(at * 0.37)) * 0.6 + Math.abs(Math.sin(at * 0.11 + 1)) * 0.4
    return Math.round(Math.min(8, Math.max(0, voice * 8 * (0.55 + 0.45 * Math.sin(at * 0.9) ** 2))))
  })
const wave = (color, s) => {
  const values = levels(s)
  const w = 96
  const h = 18
  const step = w / (values.length - 1)
  const half = (l) => (l / 8) * (h / 2 - 1) + 0.5
  // A smooth line through the points (each corner rounded by a curve to the middle of the next segment).
  const smooth = (points) =>
    points.reduce((d, [px, py], i) => {
      if (i === 0) return `M${px.toFixed(1)} ${py.toFixed(1)}`
      const [qx, qy] = points[i - 1]
      return `${d} Q${qx.toFixed(1)} ${qy.toFixed(1)} ${((qx + px) / 2).toFixed(1)} ${((qy + py) / 2).toFixed(1)}`
    }, '') + ` L${points.at(-1)[0].toFixed(1)} ${points.at(-1)[1].toFixed(1)}`
  const top = values.map((l, i) => [i * step, h / 2 - half(l)])
  const bottom = values.map((l, i) => [i * step, h / 2 + half(l)]).reverse()
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="flex:0 0 ${w}px"><path d="${smooth(top)} ${smooth(bottom).replace('M', 'L')} Z" fill="${color}"/></svg>`
}

/** Where the sliding second line stands at time s: rests at its start, then slides one way by its period. */
function marqueeOffset(s, period) {
  const loop = period / MARQUEE_SPEED / (1 - MARQUEE_PAUSE)
  const at = (s % loop) / loop
  return at <= MARQUEE_PAUSE ? 0 : ((at - MARQUEE_PAUSE) / (1 - MARQUEE_PAUSE)) * period
}

// The Dictée row. `o.recording`: the stop button and the wave; `o.percents`: the three gauges;
// `o.slide`: null for a still (a long second line cut by "…"), else the offset of the sliding line.
function gaugeRow(t, x, o) {
  const cells = o.percents
    .map((percent, index) => {
      const label = o.recording ? x.short[index](percent) : x.gauge[index](percent)
      const warn = percent >= 80
      // As the mod shares the room: a gauge whose second line fits keeps its width, the context one takes what is left.
      const grow = index === 0 ? 'flex:1 1 auto' : 'flex:0 0 auto'
      const detail = esc(x.details[index])
      const line2 = index === 0 && o.slide !== null
        ? `<div class="l2 slide"><span class="run" style="transform:translateX(-${o.slide.toFixed(2)}px)"><span class="copy">${detail}</span><span class="copy" style="margin-left:${MARQUEE_GAP}px">${detail}</span></span></div>`
        : `<div class="l2">${detail}</div>`
      return `<div class="cell${warn ? ' warn' : ''}${index === 0 ? ' ctx' : ''}" style="${grow}"><div class="fill" style="width:${percent}%"></div><div class="in"><div class="l1">${esc(label)}</div>${line2}</div></div>`
    })
    .join('')
  const button = o.recording
    ? `<span class="btn on">${esc(x.stop)} ${mic(t.page)}</span>${wave(t.success, o.s)}`
    : `<span class="btn">Dictée ${mic(t.text)}</span>`
  return `<div class="dictee">${button}<div class="cells">${cells}</div><div class="regie">${dial(50, t.success)}<span class="sq">−</span><span>P5</span><span class="sq">+</span>${o.recording ? '' : `<span class="dim">${esc(x.regie)}</span>`}</div></div>`
}

function band(t, x, rows, more) {
  const lines = rows
    .map(([state, description, model, action, seconds, percent]) => {
      const bar = percent >= 90 ? t.error : percent >= 70 ? t.warn : t.success
      const color = { running: t.claude, done: t.success, failed: t.error, stopped: t.warn }[state]
      return `<div class="agent"><span style="color:${color}">${ICONS[state]}</span><span>${esc(description)}</span><span class="dim">${model}</span><span class="dim">${esc(action)}</span><span style="flex:1"></span><span class="dim">${duration(seconds)}</span><span class="bar"><i style="width:${Math.round(percent)}%;background:${bar}"></i></span><span class="dim">${Math.round(percent)}%</span><span class="dim">${tokens(percent * 2000)}</span></div>`
    })
    .join('')
  return `<div class="band">${lines}${more ? `<div class="dim">${esc(x.agentsMore(more))}</div>` : ''}</div>`
}

// The agents at time s: running ones age and fill; the toPng search ends at 3 s; at 5 s the finished
// T42 is gone from the band and T47, until then one of the "other agents", takes its place.
function agentsAt(x, time, count) {
  // The band moves once a second (the mod reads the agents every 2 s): whole seconds only.
  const s = Math.floor(time)
  const rows = x.agents.slice(0, count).map(([state, description, model, action, seconds, percent], index) => {
    const ended = index === 1 && s >= 3
    if (state === 'done') return [state, description, model, action, seconds, percent]
    if (ended) return ['done', description, model, '', seconds + 3, percent + 3 * 0.9]
    return [state, description, model, action, seconds + s, percent + s * (index === 2 ? 0.5 : 0.9)]
  })
  if (count < 4 || s < 5.5) return { rows, more: count < 4 ? 0 : 2 }
  const [state, description, model, action, seconds, percent] = x.newcomer
  return { rows: [...rows.slice(0, 3), [state, description, model, action, seconds + (s - 5), percent + (s - 5) * 1.2]], more: 1 }
}

function reply(t, x) {
  const items = x.items.map((item) => `<div>• ${esc(item)}</div>`).join('')
  return `<div class="reply"><div class="box"><div class="title">${esc(x.boxTitle(x.items.length))}</div>${items}</div>${x.reply.map((p) => `<p>${inline(p)}</p>`).join('')}</div>`
}

// The prompt box of the Code tab: + on the left, the text, the microphone and the send button on the right.
const prompt = (t, x) =>
  `<div class="prompt"><svg width="16" height="16" viewBox="0 0 16 16" stroke="${t.text}" stroke-width="1.6" stroke-linecap="round"><path d="M8 2.5v11M2.5 8h11"/></svg><span class="ph">${esc(x.prompt)}</span>${mic(t.text)}<span class="send"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 13V3M3.5 7.5 8 3l4.5 4.5"/></svg></span></div>`
// The band above the prompt, where the mods draw their rows.
const panel = (...rows) => `<div class="panel">${rows.join('')}</div>`

// The 5-hour quota crosses 80 % while the gauges move: the box turns orange on the way.
const quotaAt = (s, loop) => Math.round(ramp(s, 78, 81, 0.2 * loop, 0.8 * loop))

// Each scene: `draw(t, x, s, slide)` and, for those that move, the length of a loop in seconds
// (null: as long as the sliding line's loop, measured in the page).
const SCENES = {
  hero: {
    loop: null,
    draw: (t, x, s, slide, loop) => {
      const agents = agentsAt(x, s % 8, 2)
      return `${reply(t, x)}${panel(band(t, x, agents.rows, 0), gaugeRow(t, x, { s, recording: false, percents: [82, 41, 18], slide }))}${prompt(t, x)}`
    },
  },
  gauges: {
    loop: null,
    draw: (t, x, s, slide, loop) => `${panel(gaugeRow(t, x, { s, recording: false, percents: [82, slide === null ? 41 : quotaAt(s, loop), 18], slide }))}${prompt(t, x)}`,
  },
  dictation: {
    loop: 6,
    draw: (t, x, s, slide) => {
      const recording = slide === null || (s >= 1 && s < 5)
      return `${panel(gaugeRow(t, x, { s, recording, percents: [82, 41, 18], slide: recording ? null : slide }))}${prompt(t, x)}`
    },
  },
  agents: {
    loop: 8,
    draw: (t, x, s) => {
      const { rows, more } = agentsAt(x, s, 4)
      return `${panel(band(t, x, rows, more), gaugeRow(t, x, { s, recording: false, percents: [82, 41, 18], slide: null }))}${prompt(t, x)}`
    },
  },
  highlights: { loop: undefined, draw: (t, x) => reply(t, x) },
}

function page(lang, theme) {
  const t = THEMES[theme]
  const font = process.env.README_FONT && fs.existsSync(process.env.README_FONT)
    ? `@font-face{font-family:app;src:url(data:font/woff2;base64,${fs.readFileSync(process.env.README_FONT).toString('base64')});font-weight:300 800}`
    : ''
  return `<!doctype html><meta charset="utf-8"><style>${font}
html{zoom:${ZOOM}} body{margin:0;background:${t.page};color:${t.text};font:13px/1.45 app,system-ui,"Segoe UI",sans-serif;font-feature-settings:"pnum" 1}
#shot{width:${WIDTH}px;padding:18px 18px 20px;box-sizing:border-box;display:flex;flex-direction:column;gap:10px;background:${t.page}}
.dim{color:${t.text2}} b{font-weight:600} code{font:12px ui-monospace,Consolas,monospace;background:${t.code};padding:1px 4px;border-radius:4px}
.reply{padding:4px 6px} .reply p{margin:6px 0;color:${t.text}}
.box{border:1px solid ${t.warn};border-radius:8px;padding:6px 12px;margin-bottom:8px} .box .title{color:${t.warn};font-weight:600}
.panel{background:${t.panel};border-radius:16px;padding:6px 12px;display:flex;flex-direction:column;gap:4px}
.band{display:flex;flex-direction:column;gap:3px;padding:4px 4px 2px}
.agent{display:flex;align-items:center;gap:8px;white-space:nowrap}
.bar{flex:0 0 80px;height:4px;border-radius:2px;background:${t.track};overflow:hidden} .bar i{display:block;height:100%}
.dictee{display:flex;align-items:center;gap:10px;height:38px;padding:0 4px}
.btn{flex:0 0 auto;display:inline-flex;align-items:center;gap:7px;height:26px;padding:0 12px;border-radius:6px;background:${t.btn}}
.btn.on{background:${t.text};color:${t.page}}
.cells{flex:1 1 0;min-width:0;display:flex;gap:6px;justify-content:center}
.cell{position:relative;max-width:240px;min-width:0;border:1px solid ${t.cellBorder};border-radius:8px;padding:2px 10px;overflow:hidden}
.cell .fill{position:absolute;left:0;top:0;bottom:0;background:${t.fill}}
.cell.warn{border-color:${t.warnBorder}} .cell.warn .fill{background:${t.warnFill}} .cell.warn .l1{color:${t.warn}}
.in{position:relative} .l1{white-space:nowrap} .l2{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:11.7px;color:${t.text}}
.l2.slide{text-overflow:clip} .run{display:inline-block;white-space:nowrap} .copy{display:inline-block}
.regie{flex:0 0 auto;display:flex;align-items:center;gap:6px}
.sq{display:inline-flex;align-items:center;justify-content:center;width:26px;height:24px;border-radius:6px;background:${t.btn}}
.prompt{display:flex;align-items:center;gap:14px;height:52px;box-sizing:border-box;border:1px solid ${t.inputBorder};border-radius:14px;padding:0 9px 0 16px;background:${t.input}}
.prompt .ph{flex:1;color:${t.faint}} .send{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:8px;background:${t.send}}
</style><body><div id="shot"></div></body>`
}

app.disableHardwareAcceleration()
app.on('window-all-closed', () => {})
app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const tmp = fs.mkdtempSync(path.join(app.getPath('temp'), 'readme-mockups-'))
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null
  for (const lang of Object.keys(TEXTS)) {
    for (const theme of Object.keys(THEMES)) {
      const file = path.join(tmp, `${lang}.${theme}.html`)
      fs.writeFileSync(file, page(lang, theme))
      const win = new BrowserWindow({ show: false, width: WIDTH * ZOOM + 40, height: 1600, webPreferences: { offscreen: true } })
      await win.loadFile(file)
      await win.webContents.executeJavaScript('document.fonts.ready.then(() => true)')
      const t = THEMES[theme]
      const x = TEXTS[lang]
      // Draws the scene's HTML, waits for two paints, and answers the box of the shot in device pixels
      // (under the page's zoom the box is measured in device pixels already).
      const draw = (html) =>
        win.webContents.executeJavaScript(
          `new Promise((done) => { document.getElementById('shot').innerHTML = ${JSON.stringify(html)}; requestAnimationFrame(() => requestAnimationFrame(() => { const b = document.getElementById('shot').getBoundingClientRect(); const run = document.querySelector('.ctx .copy'); done({ width: Math.ceil(b.width), height: Math.ceil(b.height), copy: run ? run.getBoundingClientRect().width / ${ZOOM} : 0 }) })) })`,
        )
      for (const [name, scene] of Object.entries(SCENES)) {
        if (only && !only.includes(name)) continue
        // The still.
        const still = await draw(scene.draw(t, x, 0, null, 0))
        const image = await win.webContents.capturePage({ x: 0, y: 0, width: still.width, height: still.height })
        fs.writeFileSync(path.join(OUT, `${name}.${lang}.${theme}.png`), image.toPNG())
        if (scene.loop === undefined) continue
        // The animation: the loop of the sliding line when the scene has one, measured on its first frame.
        const first = await draw(scene.draw(t, x, 0, 0, 1))
        const period = first.copy + MARQUEE_GAP
        const loop = scene.loop ?? period / MARQUEE_SPEED / (1 - MARQUEE_PAUSE)
        const count = Math.round(loop * FPS)
        const frames = []
        let size = null
        for (let i = 0; i < count; i++) {
          const s = i / FPS
          const box = await draw(scene.draw(t, x, s, marqueeOffset(s, period), loop))
          size ??= box
          const shot = await win.webContents.capturePage({ x: 0, y: 0, width: size.width, height: size.height })
          const { width, height } = shot.getSize()
          // The capture is BGRA on Windows: to RGBA for the PNG.
          const rgba = Buffer.from(shot.toBitmap())
          for (let p = 0; p < rgba.length; p += 4) {
            const blue = rgba[p]
            rgba[p] = rgba[p + 2]
            rgba[p + 2] = blue
          }
          if (width !== size.width || height !== size.height) throw new Error(`${name}: a frame changed size`)
          frames.push({ rgba, delayMs: 1000 / FPS })
        }
        fs.writeFileSync(path.join(OUT, `${name}.${lang}.${theme}.anim.png`), encodeApng(frames, size.width, size.height))
      }
      win.destroy()
    }
  }
  fs.rmSync(tmp, { recursive: true, force: true })
  app.quit()
})

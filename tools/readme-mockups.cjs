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
// To look at a moving scene at one moment: STILL_AT=<seconds> writes <scene>.<lang>.<theme>.at.png in STILL_DIR instead.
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
    accent: '#6aa9f2', accentLit: '#a8cdf8', accentGround: 'rgba(37,125,224,.18)', switchOff: '#5a5a5a',
  },
  light: {
    page: '#f9f9f7', panel: '#eeeeea', input: '#ffffff', inputBorder: '#d6d6d1', btn: '#dfdfda', send: '#c6613f',
    text: '#1a1a1a', text2: '#5f5f5b', faint: '#8f8f8a', code: '#e9e9e5',
    fill: '#d0d0cb', cellBorder: '#c6c6c1', track: 'rgba(0,0,0,.14)',
    warn: '#8a5a00', warnFill: '#f2a60040', warnBorder: '#c98a0099', claude: '#c96442', success: '#1a7f37', error: '#cf222e',
    accent: '#1f6fd1', accentLit: '#0a4fa8', accentGround: 'rgba(37,125,224,.12)', switchOff: '#b9b9b4',
  },
}

const NB = '\u00a0'
const TEXTS = {
  fr: {
    lang: 'fr',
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
    fold: 'Réduire',
    // What the band shows in a bar's place with the pointer on it: the time left (agents/hooks/progress.ts etaChoices).
    etaLeft: (minutes) => `fin dans ${minutes}${NB}min`,
    steps: { 'Conversation principale': { done: 2, total: 5, step: 70, minutes: [1, 3, 2, 2, 2] }, 'T45 · migration du format': { done: 2, total: 5, step: 45, minutes: [2, 6, 4, 4, 4] }, 'T46 · captures headless': { done: 4, total: 6, step: 20, minutes: [1, 1, 4, 2, 2, 2] }, 'T47 · traductions': { done: 0, total: 3, step: 60 }, 'T42 · relecture du format': { done: 4, total: 4 } },
    listSteps: ['Lister les clés', 'Comparer les langues', 'Résumer'],
    demoSteps: ['Lire l\'ancien format', 'Écrire la migration', 'Convertir les fichiers de test', 'Vérifier les captures', 'Mettre à jour la doc'],
    // state, task, model, last action, seconds run, context fill (%). The running ones in the band's order: the one
    // that will be done soonest first (the mod orders them by their estimated end).
    agents: [
      ['running', 'Conversation principale', 'Opus', 'Edit src/export.mjs', 372, 34],
      ['running', 'Chercher les appels de toPng', 'Haiku', 'Grep toPng', 48, 6],
      ['running', 'T45 · migration du format', 'Sonnet', 'Read src/store.mjs', 843, 76],
      ['running', 'T46 · captures headless', 'Sonnet', 'Bash npm test', 760, 61],
      ['running', 'T47 · traductions', 'Haiku', 'Read locales/fr.json', 95, 12],
      ['done', 'T42 · relecture du format', 'Haiku', '', 410, 22],
    ],
    gauge: [
      (p) => `Conversation${NB}: ${p}${NB}%`,
      (p) => `Quota 5 h${NB}: ${p}${NB}%`,
      (p) => `Semaine${NB}: ${p}${NB}%`,
    ],
    short: [(p) => `Conv. ${p}${NB}%`, (p) => `5 h ${p}${NB}%`, (p) => `Sem. ${p}${NB}%`],
    details: ['164k / 200k tokens', `remis à zéro à 14${NB}h`, `lundi à 9${NB}h`],
    regie: `50${NB}%`,
    update: {
      available: (v) => `claude-tooling ${v} disponible`,
      running: (v) => `Mise à jour vers ${v}…`,
      done: (v) => `claude-tooling ${v} installé`,
      news: 'Nouveautés', later: 'Plus tard', install: 'Mettre à jour', ok: 'OK',
      steps: ['Téléchargement de la nouvelle version', 'Arrêt de la Dictée et de la Régie', 'Dictée : dépendances', 'Régie : compilation du régulateur', 'Chargement des mods dans Claude', 'Relance de la Dictée'],
    },
    prompt: 'Réponds à Claude…',
    stop: '● Dictée · stop',
  },
  en: {
    lang: 'en',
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
    fold: 'Fold',
    etaLeft: (minutes) => `done in ${minutes} min`,
    steps: { 'Main conversation': { done: 2, total: 5, step: 70, minutes: [1, 3, 2, 2, 2] }, 'T45 · format migration': { done: 2, total: 5, step: 45, minutes: [2, 6, 4, 4, 4] }, 'T46 · headless captures': { done: 4, total: 6, step: 20, minutes: [1, 1, 4, 2, 2, 2] }, 'T47 · translations': { done: 0, total: 3, step: 60 }, 'T42 · format review': { done: 4, total: 4 } },
    listSteps: ['List the keys', 'Compare the languages', 'Sum up'],
    demoSteps: ['Read the old format', 'Write the migration', 'Convert the test files', 'Check the screenshots', 'Update the docs'],
    agents: [
      ['running', 'Main conversation', 'Opus', 'Edit src/export.mjs', 372, 34],
      ['running', 'Find the calls to toPng', 'Haiku', 'Grep toPng', 48, 6],
      ['running', 'T45 · format migration', 'Sonnet', 'Read src/store.mjs', 843, 76],
      ['running', 'T46 · headless captures', 'Sonnet', 'Bash npm test', 760, 61],
      ['running', 'T47 · translations', 'Haiku', 'Read locales/en.json', 95, 12],
      ['done', 'T42 · format review', 'Haiku', '', 410, 22],
    ],
    gauge: [(p) => `Context: ${p}%`, (p) => `5 h quota: ${p}%`, (p) => `Week: ${p}%`],
    short: [(p) => `Ctx ${p}%`, (p) => `5 h ${p}%`, (p) => `Wk ${p}%`],
    details: ['164k / 200k tokens', 'resets at 2 PM', 'Mon 9 AM'],
    regie: '50%',
    update: {
      available: (v) => `claude-tooling ${v} available`,
      running: (v) => `Updating to ${v}…`,
      done: (v) => `claude-tooling ${v} installed`,
      news: 'What’s new', later: 'Later', install: 'Update', ok: 'OK',
      steps: ['Downloading the new version', 'Closing the Dictée and the Régie', 'Dictée: dependencies', 'Régie: building the regulator', 'Loading the mods in Claude', 'Starting the Dictée again'],
    },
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
  return `<div class="dictee">${button}<div class="cells">${cells}</div><div class="regie">${dial(50, t.success)}<span class="sq">−</span><span>${esc(x.regie)}</span><span class="sq">+</span></div></div>`
}

// The agents band (agents/hooks/register.tsx): a rounded border from one edge of the panel to the other, the lines
// as a table (every column lined up), a thin rule between two lines, and the agents left out counted on a line of
// their own, centred; pressed, it unfolds them and becomes « Fold ». `o.unfolded`: the hidden lines shown;
// `o.cursor`: the pointer drawn on the count's line; `o.hover`: { row, text, steps, stepName, cursor }, the pointer on
// a line's bar, which gives its place to the time left over a thin bar of the steps done, the share giving way to the
// steps and the task to the step at hand, in the accent; `o.list`: { row, steps, current, open }, the pointer on a
// line's task, which opens the card of its steps.
// The card of an agent's steps, shown with the pointer on its task's name: the done ones ticked, the current one in
// the accent, the ones to come dimmed, under the task's whole name. `list`: { title, steps, current }.
function stepsCard(t, list) {
  const items = list.steps.map((step, index) => index < list.current
    ? `<div class="si done"><span>✓</span>${esc(step)}</div>`
    : index === list.current
      ? `<div class="si now" style="color:${t.accent}"><span>›</span>${esc(step)}</div>`
      : `<div class="si todo"><span></span>${esc(step)}</div>`).join('')
  return `<div class="scard"><div class="sh">${esc(list.title)}</div>${items}</div>`
}

function band(t, x, rows, hidden, o = {}) {
  const pointer = `<svg class="cursor" width="14" height="18" viewBox="0 0 14 18"><path d="M1 1v14l3.6-3.4 2.4 5.4 2.4-1-2.4-5.3H12z" fill="#fff" stroke="#000" stroke-width="1"/></svg>`
  // The bar is the task's progress, one segment per step (x.steps: per task, { done, total, step } or none): the done
  // ones green, the one at hand in the accent filled to its share (lit on hover), a dotted track without steps.
  const segBar = (steps, thin, lit) => steps == null
    ? `<span class="sbar${thin ? ' thin' : ''}"><i class="none"></i></span>`
    : `<span class="sbar${thin ? ' thin' : ''}">${Array.from({ length: steps.total }, (_, k) => (k === steps.done ? `<i style="flex:${steps.minutes?.[k] ?? 1};background:linear-gradient(90deg,${lit ? t.accentLit : t.accent} ${steps.step ?? 0}%,${t.track} ${steps.step ?? 0}%)"></i>` : `<i style="flex:${steps.minutes?.[k] ?? 1};background:${k < steps.done ? t.success : t.track}"></i>`)).join('')}</span>`
  // The task done, as the mod says it (agents/hooks/progress.ts taskPercent): the share of its time, else of its steps.
  const taskShare = (steps) => {
    if (steps.done >= steps.total) return 100
    if (!steps.minutes) return Math.round((steps.done / steps.total) * 100)
    const all = steps.minutes.reduce((sum, m) => sum + m, 0)
    const past = steps.minutes.slice(0, steps.done).reduce((sum, m) => sum + m, 0) + (steps.minutes[steps.done] * (steps.step ?? 0)) / 100
    return Math.min(99, Math.floor((past / all) * 100))
  }
  const line = ([state, description, model, action, seconds, percent], index) => {
    const color = { running: t.claude, done: t.success, failed: t.error, stopped: t.warn }[state]
    const steps = x.steps[description] ?? null
    const isHovered = o.hover?.row === index && o.hover.text !== null
    const task = isHovered && o.hover.stepName ? `<span class="task" style="color:${t.accent}">${esc(o.hover.stepName)}</span>` : `<span class="task">${esc(description)}</span>`
    const cell = o.list?.row === index ? `<span class="tcell">${task}${o.list.open ? stepsCard(t, { ...o.list, title: description }) : ''}${pointer}</span>` : task
    const share = steps === null ? '<span class="dim num">–</span>' : isHovered ? `<span class="num" style="color:${t.accent}">${steps.step}%</span>` : `<span class="dim num">${taskShare(steps)}%</span>`
    const ctx = percent >= 90 ? t.error : percent >= 70 ? t.warn : null
    const tok = `<span class="${ctx ? 'num' : 'dim num'}"${ctx ? ` style="color:${ctx}"` : ''}>${tokens(percent * 2000)}</span>`
    const barCell = isHovered ? `<span class="eta"><span class="txt">${esc(o.hover.text)}</span>${segBar(steps, true, true)}${pointer}</span>` : o.hover?.row === index ? `<span class="eta">${segBar(steps, false)}${pointer}</span>` : segBar(steps, false)
    return `<span style="color:${color}">${ICONS[state]}</span>${cell}<span class="dim">${model}</span><span class="dim act">${esc(action)}</span><span></span><span class="dim num">${duration(seconds)}</span>${barCell}${share}${tok}`
  }
  const shown = o.unfolded ? [...rows, ...hidden] : rows
  const lines = shown.map((row, index) => `${index > 0 ? '<i class="rule"></i>' : ''}${line(row, index)}`).join('')
  const cursor = o.cursor ? pointer : ''
  const count = hidden.length > 0 ? `<i class="rule"></i><span class="more dim">${esc(o.unfolded ? x.fold : x.agentsMore(hidden.length))}${cursor}</span>` : ''
  return `<div class="band"><div class="grid">${lines}${count}</div></div>`
}

// The agents at time s: the running ones age and fill; the toPng search ends at 3 s.
function agentsAt(x, time) {
  // The band moves once a second (the mod reads the agents every 2 s): whole seconds only.
  const s = Math.floor(time)
  const all = x.agents.map(([state, description, model, action, seconds, percent], index) => {
    if (state === 'done') return [state, description, model, action, seconds, percent]
    if (index === 1 && s >= 3) return ['done', description, model, '', seconds + 3, percent + 3 * 0.9]
    return [state, description, model, action, seconds + s, percent + s * (index === 2 ? 0.4 : 0.8)]
  })
  // As the band orders them: running first, finished after; four shown, the rest left out.
  const ordered = [...all.filter((row) => row[0] === 'running'), ...all.filter((row) => row[0] !== 'running')]
  return { rows: ordered.slice(0, 4), hidden: ordered.slice(4) }
}

// The update row (update/hooks/register.tsx), alone above the prompt while it shows: `phase` available, running
// (the setup's step and a bar that takes the room left) or done (OK filling in 5 s, then pressed by itself).
function updateRow(t, x, phase, progress) {
  const u = x.update
  const version = '1.1.0'
  const button = (label, fill) => `<span class="ubtn">${fill === undefined ? '' : `<i style="width:${(fill * 100).toFixed(1)}%"></i>`}<span>${esc(label)}</span></span>`
  if (phase === 'available') {
    return `<div class="update"><span style="color:${t.claude}">⬆</span><span>${esc(u.available(version))}</span><span style="flex:1"></span>${button(u.news)}${button(u.later)}${button(u.install)}</div>`
  }
  if (phase === 'running') {
    const step = Math.min(u.steps.length - 1, Math.floor(progress * u.steps.length))
    return `<div class="update"><span style="color:${t.claude}">⬆</span><span>${esc(u.running(version))}</span><span class="dim">${esc(u.steps[step])}</span><span class="ubar"><i style="width:${(progress * 100).toFixed(1)}%"></i></span><span class="dim">${step + 1}/${u.steps.length}</span></div>`
  }
  return `<div class="update"><span style="color:${t.success}">✓</span><span>${esc(u.done(version))}</span><span style="flex:1"></span>${button(u.ok, progress)}</div>`
}

// The texts of the settings row, read from the update mod's own locale files (an object of 'key': 'text' lines).
const settingsTexts = (lang) => {
  const source = fs.readFileSync(path.join(ROOT, 'mods', 'update', 'hooks', 'locales', `${lang}.ts`), 'utf8')
  return Object.fromEntries([...source.matchAll(/^\s*'([\w.]+)':\s*(['"])(.*)\2,\s*$/gm)].map(([, key, , text]) => [key, text.replace(/\\'/g, "'")]))
}
const SETTINGS_TEXTS = { fr: settingsTexts('fr'), en: settingsTexts('en') }

// The /claude-tooling row (update/hooks/settings-row.tsx): a table of the mods, their settings and a button for each
// value, the chosen one and the name of a mod that is on in the accent, a switch per mod but the update one.
// `o.isHighlightsOn`, `o.maxLines`, `o.check`: what the presses change; `o.cursor`: the key of the button the pointer is on.
function settingsRow(t, lang, o) {
  const k = SETTINGS_TEXTS[lang]
  const pointer = `<svg class="cursor" width="14" height="18" viewBox="0 0 14 18"><path d="M1 1v14l3.6-3.4 2.4 5.4 2.4-1-2.4-5.3H12z" fill="#fff" stroke="#000" stroke-width="1"/></svg>`
  const at = (key) => (o.cursor === key ? pointer : '')
  const chip = (text, isChosen, key = '') => `<span class="chip${isChosen ? ' on' : ''}">${esc(text)}${at(key)}</span>`
  const number = (value, key) => `<span class="chips">${chip('−', false)}<b class="val">${value}</b>${chip('+', false, key)}</span>`
  const sw = (isOn, key) => `<span class="sw${isOn ? ' on' : ''}"><i></i>${at(key)}</span>`
  const name = (text, isOn) => `<span class="mname${isOn ? ' on' : ''}">${esc(text)}</span>`
  const line = (switchCell, nameCell, label, value) => `<span>${switchCell}</span>${nameCell}<span>${esc(label)}</span><span class="chips">${value}</span>`
  const rule = '<i class="srule"></i>'
  const choices = (values, chosen, cursorKey) => values.map(([value, key]) => chip(k[key], value === chosen, value === cursorKey ? value : '')).join('')
  const sections = [
    line(sw(true), name(k['mod.regie'], true), k['setting.language'], choices([['auto', 'value.auto'], ['fr', 'value.fr'], ['en', 'value.en']], 'auto')),
    line(sw(true), name(k['mod.gauge'], true), k['setting.gauges'], chip(k['value.context'], true) + chip(k['value.fiveHour'], true) + chip(k['value.sevenDay'], true)),
    line(sw(true), name(k['mod.agents'], true), k['setting.maxLines'], number(o.maxLines, 'more')) +
      line('', '<span></span>', k['setting.showMain'], chip(k['value.shown.f'], true) + chip(k['value.hidden.f'], false)),
    o.isHighlightsOn
      ? line(sw(true, 'switch'), name(k['mod.highlights'], true), k['setting.maxItems'], number(5, ''))
      : `<span>${sw(false, 'switch')}</span>${name(k['mod.highlights'], false)}<span class="dim">${esc(k['settings.off'])}</span><span></span>`,
    line(sw(true), name(k['mod.dictee'], true), k['setting.showWave'], chip(k['value.shown.f'], true) + chip(k['value.hidden.f'], false)) +
      line('', '<span></span>', k['setting.showRegie'], chip(k['value.shown.m'], true) + chip(k['value.hidden.m'], false)),
    line('', name(k['mod.update'], true), k['setting.check'], choices([['daily', 'value.daily'], ['weekly', 'value.weekly'], ['never', 'value.never']], o.check, o.cursor)),
  ]
  const head = `<div class="shead"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="${t.text2}" stroke-width="1.5" stroke-linecap="round"><path d="M2 4h12M2 8h12M2 12h12"/><g fill="${t.text2}" stroke="none"><circle cx="10" cy="4" r="2"/><circle cx="5" cy="8" r="2"/><circle cx="11" cy="12" r="2"/></g></svg><b>${esc(k['settings.title'])}</b><span class="dim">${esc(k['settings.hint'])}</span><span style="flex:1"></span>${chip(k['button.close'], false)}</div>`
  return `<div class="settings">${head}<div class="sgrid">${sections.map((section) => rule + section).join('')}</div></div>`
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

// Each scene: `draw(t, x, s, slide)` and, for those that move, the length of a loop in seconds (undefined: a still).
const SCENES = {
  hero: {
    loop: 8,
    draw: (t, x, s) => {
      const agents = agentsAt(x, s % 8)
      return `${reply(t, x)}${panel(band(t, x, agents.rows.slice(0, 3), []), gaugeRow(t, x, { s, recording: false, percents: [82, 41, 18], slide: null }))}${prompt(t, x)}`
    },
  },
  gauges: {
    loop: 6,
    draw: (t, x, s, slide, loop) => `${panel(gaugeRow(t, x, { s, recording: false, percents: [82, slide === null ? 41 : quotaAt(s, loop), 18], slide: null }))}${prompt(t, x)}`,
  },
  dictation: {
    loop: 6,
    draw: (t, x, s, slide) => {
      const recording = slide === null || (s >= 1 && s < 5)
      return `${panel(gaugeRow(t, x, { s, recording, percents: [82, 41, 18], slide: null }))}${prompt(t, x)}`
    },
  },
  // The pointer on a subagent's bar: the task takes the bar's place (its end over its steps, 2/5), the step at hand
  // the task's. Then on its task: the card of its steps. Then a press on the count unfolds the agents left out
  // (« Fold » in its place), then folds them again.
  agents: {
    loop: 16,
    draw: (t, x, s, slide) => {
      const { rows, hidden } = agentsAt(x, s)
      // The still is the folded band with no pointer.
      const isMoving = slide !== null
      // Off the bar before the search ends at 3 s: the line moves up then.
      const onBar = isMoving && s >= 0.6 && s < 2.9
      const onTask = isMoving && s >= 4.4 && s < 7.4
      // The migration agent, a subagent at the third of its five steps (agents/hooks/progress.ts etaSteps, stepsOfReports),
      // found by its task: its line moves up once the search above it is done.
      const row = rows.findIndex((line) => line[1] === x.agents[2][1])
      const hover = onBar ? { row, text: s >= 1.2 ? x.etaLeft(9) : null, stepName: x.demoSteps[2], cursor: true } : undefined
      // The card, on the translations agent's name: it opens right of the names, its foot level with the line's.
      const listRow = rows.findIndex((line) => line[1] === x.agents[4][1])
      const list = onTask ? { row: listRow, steps: x.listSteps, current: 0, open: s >= 4.8 } : undefined
      const unfolded = isMoving && s >= 9.4 && s < 13.4
      const cursor = isMoving && ((s >= 8.4 && s < 9.8) || (s >= 12.4 && s < 13.8))
      return `${panel(band(t, x, rows, hidden, { unfolded, cursor, hover, list }), gaugeRow(t, x, { s, recording: false, percents: [82, 41, 18], slide: null }))}${prompt(t, x)}`
    },
  },
  // A new release: the row alone above the prompt, then the update under way, then OK filling and pressed by itself.
  update: {
    loop: 12,
    draw: (t, x, s, slide) => {
      if (slide === null) return `${panel(updateRow(t, x, 'available', 0))}${prompt(t, x)}`
      const row = s < 3 ? updateRow(t, x, 'available', 0) : s < 7 ? updateRow(t, x, 'running', (s - 3) / 4) : updateRow(t, x, 'done', Math.min(1, (s - 7) / 5))
      return `${panel(row)}${prompt(t, x)}`
    },
  },
  highlights: { loop: undefined, draw: (t, x) => reply(t, x) },
  // /claude-tooling: the switch of a mod turned off, a number raised, a choice made; the still is the row as it opens.
  settings: {
    loop: 9,
    draw: (t, x, s, slide) => {
      const isMoving = slide !== null
      const o = {
        isHighlightsOn: !(isMoving && s >= 2),
        maxLines: isMoving && s >= 4.4 ? 5 : 4,
        check: isMoving && s >= 6.8 ? 'weekly' : 'daily',
        cursor: !isMoving ? null : s >= 1.2 && s < 2.8 ? 'switch' : s >= 3.6 && s < 5.2 ? 'more' : s >= 6 && s < 7.8 ? 'weekly' : null,
      }
      return `${panel(settingsRow(t, x.lang, o))}${prompt(t, x)}`
    },
  },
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
.panel{background:${t.panel};border-radius:16px;display:flex;flex-direction:column}
.band{border:1px solid ${t.fill};border-radius:14px;padding:9px 15px}
.grid{display:grid;grid-template-columns:auto auto auto auto 1fr auto 122px auto auto;column-gap:13px;row-gap:8px;align-items:center;white-space:nowrap}
.grid .task,.grid .act{overflow:hidden;text-overflow:ellipsis} .num{text-align:right}
.rule{grid-column:1/-1;height:1px;background:${t.fill}} .more{grid-column:1/-1;text-align:center;position:relative}
.cursor{position:absolute;margin-left:6px;top:6px}
.tcell{position:relative;overflow:visible} .tcell .cursor{left:70px;top:8px;margin-left:0;z-index:3}
.scard{position:absolute;left:calc(100% + 4px);bottom:-4px;z-index:2;background:${t.input};border:1px solid ${t.fill};border-radius:8px;padding:6px 10px;box-shadow:0 4px 14px rgba(0,0,0,.35);font-size:12px;line-height:1.7}
.sh{font-weight:600;color:${t.text}} .si{display:flex;gap:7px} .si span{width:10px;text-align:center} .si.done{color:${t.text2}} .si.now{font-weight:600} .si.todo{color:${t.faint}}
.sbar{display:flex;gap:3px;height:5px} .sbar i{flex:1;border-radius:2px} .sbar i.none{background:transparent;border:1px dashed ${t.track}} .eta .sbar.thin{position:absolute;left:0;right:0;bottom:-3px;height:4px}
.eta{position:relative;display:flex;align-items:center;justify-content:center;height:18px} .eta .bar{flex:1} .eta .txt{font-size:11.5px;position:relative;top:-7px} .eta .steps{position:absolute;left:0;right:0;bottom:-2px;height:4px;border-radius:2px;background:${t.track};overflow:hidden} .eta .steps i{display:block;height:100%} .eta .cursor{left:58px;top:13px;margin-left:0}
.bar{height:4px;border-radius:2px;background:${t.track};overflow:hidden} .bar i{display:block;height:100%}
.update{display:flex;align-items:center;gap:10px;height:44px;padding:0 16px;white-space:nowrap}
.ubtn{position:relative;overflow:hidden;display:inline-flex;align-items:center;height:22px;margin:4px 0;padding:0 9px;border-radius:6px;background:${t.btn};font-size:11.5px} .ubtn i{position:absolute;left:0;top:0;bottom:0;background:${t.text2};opacity:.45} .ubtn span{position:relative}
.ubar{flex:1 1 auto;min-width:60px;height:4px;border-radius:2px;background:${t.track};overflow:hidden} .ubar i{display:block;height:100%;background:${t.success}}
.dictee{display:flex;align-items:center;gap:10px;height:38px;padding:10px 16px}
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
.settings{padding:10px 16px 12px} .shead{display:flex;align-items:center;gap:8px;padding-bottom:6px;white-space:nowrap}
.sgrid{display:grid;grid-template-columns:30px auto auto 1fr;column-gap:12px;align-items:center;white-space:nowrap}
.sgrid>span{padding:7px 0;min-height:22px;display:flex;align-items:center} .srule{grid-column:1/-1;height:1px;background:${t.fill}}
.chips{display:flex;align-items:center;gap:6px} .val{color:${t.accent};min-width:10px;text-align:center}
.chip{position:relative;display:inline-flex;align-items:center;justify-content:center;height:20px;padding:0 9px;border:1px solid ${t.fill};border-radius:11px;color:${t.text2};font-size:12px}
.chip.on{border-color:${t.accent};background:${t.accentGround};color:${t.accent};font-weight:600}
.chip .cursor,.sw .cursor{left:62%;top:13px;margin-left:0}
.mname{color:${t.text2}} .mname.on{color:${t.accent};font-weight:600}
.sw{position:relative;display:inline-block;width:28px;height:16px;border-radius:8px;background:${t.switchOff};vertical-align:middle}
.sw i{position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:#fff}
.sw.on{background:#257de0} .sw.on i{left:14px}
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
      // Draws the scene's HTML, waits for two paints and a little more (the first capture of a window came out blank
      // once), and answers the box of the shot in device pixels
      // (under the page's zoom the box is measured in device pixels already).
      const draw = (html) =>
        win.webContents.executeJavaScript(
          `new Promise((done) => { document.getElementById('shot').innerHTML = ${JSON.stringify(html)}; requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => { const b = document.getElementById('shot').getBoundingClientRect(); const run = document.querySelector('.ctx .copy'); done({ width: Math.ceil(b.width), height: Math.ceil(b.height), copy: run ? run.getBoundingClientRect().width / ${ZOOM} : 0 }) }, 30))) })`,
        )
      for (const [name, scene] of Object.entries(SCENES)) {
        if (only && !only.includes(name)) continue
        if (process.env.STILL_AT) {
          const at = Number(process.env.STILL_AT)
          const box = await draw(scene.draw(t, x, at, 0, scene.loop ?? 1))
          const shot = await win.webContents.capturePage({ x: 0, y: 0, width: box.width, height: box.height })
          fs.writeFileSync(path.join(process.env.STILL_DIR ?? OUT, `${name}.${lang}.${theme}.at.png`), shot.toPNG())
          continue
        }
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

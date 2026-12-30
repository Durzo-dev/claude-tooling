// The decisions of the mod, with no engine: versions, the required mark, the daily check, what the row
// shows, the lines of the setup.
import type { Release } from '../types'
import type { Language } from './i18n'

export const CHECK_EVERY_MS = 24 * 60 * 60 * 1000
/** How long the [OK] gauge takes to fill; it then validates by itself. */
export const OK_AFTER_MS = 5000
export const FILL_EVERY_MS = 250

const REPOSITORY = 'https://github.com/Durzo-dev/claude-tooling'
/** The recent releases, newest first (drafts and pre-releases are left out here): one request a day. */
export const RELEASES_URL = 'https://api.github.com/repos/Durzo-dev/claude-tooling/releases?per_page=30'
/** A release whose notes hold this comment must be installed. */
const REQUIRED_MARK = /<!--\s*required\s*-->/i

/** The other mods of claude-tooling: their rows are hidden while the update's is shown. */
export const HIDDEN_ROWS = ['dictee-button', 'regie', 'agents', 'highlights', 'gauge']

export const hideRows = <Row extends { plugin: string }>(rows: readonly Row[]): Row[] => rows.filter(row => !HIDDEN_ROWS.includes(row.plugin))

/** The rows with the named plugin's first and the others after it, in their order. */
export const putFirst = <Row extends { plugin: string }>(rows: readonly Row[], plugin: string): Row[] => [
  ...rows.filter(row => row.plugin === plugin),
  ...rows.filter(row => row.plugin !== plugin),
]

/** "v1.2.3" or "1.2.3" as its three numbers; anything else (a pre-release too) is null. */
export function parseVersion(text: string): [number, number, number] | null {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(text.trim())

  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null
}

/** Whether `candidate` is a later version than `current`; false when either is not a version. */
export function isNewer(candidate: string, current: string): boolean {
  const a = parseVersion(candidate)
  const b = parseVersion(current)

  if (!a || !b) {
    return false
  }

  const at = a.findIndex((part, index) => part !== b[index])

  return at >= 0 && a[at]! > b[at]!
}

/** The setting `check`: how often the releases are asked; « never » still asks daily, for the required ones. */
export type CheckMode = 'daily' | 'weekly' | 'never'

export const checkEvery = (mode: CheckMode): number => (mode === 'weekly' ? 7 * CHECK_EVERY_MS : CHECK_EVERY_MS)

/** A check is due `every` ms (a day) after the last one (or when the clock went back before it). */
export const isCheckDue = (checkedAt: number | undefined, now: number, every = CHECK_EVERY_MS): boolean =>
  checkedAt === undefined || now - checkedAt >= every || now < checkedAt

/** The release GitHub answered with, or null when the body is not one. */
export function parseRelease(body: string): Release | null {
  let data: { tag_name?: unknown; body?: unknown; html_url?: unknown }

  try {
    data = JSON.parse(body)
  } catch {
    return null
  }

  const version = parseVersion(typeof data?.tag_name === 'string' ? data.tag_name : '')

  if (!version) {
    return null
  }

  const page = typeof data.html_url === 'string' && data.html_url.startsWith(`${REPOSITORY}/`) ? data.html_url : `${REPOSITORY}/releases`

  return { version: version.join('.'), required: typeof data.body === 'string' && REQUIRED_MARK.test(data.body), url: page }
}

/**
 * The latest release of a list GitHub answered with, or null when there is none. It also keeps the versions of the
 * list that are required: a required version stays required when an optional one comes after it.
 */
export function parseReleases(body: string): Release | null {
  let list: unknown

  try {
    list = JSON.parse(body)
  } catch {
    return null
  }

  if (!Array.isArray(list)) {
    return null
  }

  const releases = list
    .filter(item => item && typeof item === 'object' && item.draft !== true && item.prerelease !== true)
    .map(item => parseRelease(JSON.stringify(item)))
    .filter((release): release is Release => release !== null)
  const latest = releases.reduce<Release | null>((best, release) => (best === null || isNewer(release.version, best.version) ? release : best), null)

  return latest ? { ...latest, requiredVersions: releases.filter(release => release.required).map(release => release.version) } : null
}

/**
 * The release the row offers, or null for no row. It is required when it is, or when one of the versions between
 * the clone's and it is (`requiredVersions`). `local` is the clone's last tag (null without one: nothing is
 * announced). An update that started but did not finish (`unfinished`, the setup not yet through: `installed` is
 * the version of the last setup that was) is offered again, although the clone already has the new tag.
 */
export function offeredRelease(known: {
  release: Release | null
  local: string | null
  dismissed: unknown
  unfinished: unknown
  installed: string | null
  /** Set to « never »: an optional release is not offered. */
  isRequiredOnly?: boolean
}): Release | null {
  const { release, local, dismissed, unfinished, installed, isRequiredOnly = false } = known

  if (!release || release.isClosed || !local) {
    return null
  }

  const isHalfDone = unfinished === release.version && (installed === null || isNewer(release.version, installed))

  if (!isHalfDone && !isNewer(release.version, local)) {
    return null
  }

  const required = release.required || (release.requiredVersions ?? []).some(version => isNewer(version, local))

  return !required && (isRequiredOnly || dismissed === release.version) ? null : { ...release, required }
}

/** What the setup kept of the install, from `.install.json`. */
export type Choice = { light: boolean | null; autostart: boolean; version: string | null }

export function parseChoice(text: unknown): Choice {
  let data: { light?: unknown; autostart?: unknown; version?: unknown } = {}

  try {
    data = JSON.parse(String(text)) ?? {}
  } catch {
    // No file, or not readable: as unknown.
  }

  return {
    light: typeof data.light === 'boolean' ? data.light : null,
    autostart: data.autostart !== false,
    version: typeof data.version === 'string' ? data.version : null,
  }
}

/** The arguments of the setup that keep the install as it was chosen. */
export const setupOptions = (light: boolean, autostart: boolean): string[] => [
  '--yes',
  ...(light ? ['--light'] : []),
  ...(autostart ? [] : ['--no-autostart']),
]

/** A step line of the setup, "[3/5] …" (tools/setup-lib.mjs writes it), or null. */
export function parseStep(line: string): { n: number; total: number; text: string } | null {
  const match = /^\[(\d+)\/(\d+)\]\s+(.*)$/.exec(line.trim())

  return match ? { n: Number(match[1]), total: Number(match[2]), text: match[3]! } : null
}

/** The share of the steps done, 0 to 100: the step under way is not. */
export const barPercent = (step: { n: number; total: number } | null): number =>
  step && step.n > 0 && step.total > 0 ? Math.round(((step.n - 1) / step.total) * 100) : 0

/** How full the [OK] gauge is after `elapsed` ms. */
export const fillPercent = (elapsed: number): number => Math.max(0, Math.min(100, Math.floor((elapsed / OK_AFTER_MS) * 100)))

/** The page that says how to update by hand. */
export const instructionsUrl = (language: Language): string =>
  language === 'fr'
    ? `${REPOSITORY}/blob/main/mods/update/README.fr.md#mise-%C3%A0-jour-%C3%A0-la-main`
    : `${REPOSITORY}/blob/main/mods/update/README.md#update-by-hand`

/** The root of the clone, from this mod's folder (`mods/update`). */
export function cloneRoot(pluginRoot: string): string {
  return pluginRoot.replace(/[\\/]+$/, '').split(/[\\/]/).slice(0, -2).join(pluginRoot.includes('\\') ? '\\' : '/')
}

export const inClone = (root: string, ...parts: string[]): string => [root, ...parts].join(root.includes('\\') ? '\\' : '/')

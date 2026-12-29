import { expect, test } from 'claude-code/testing'

import {
  barPercent, CHECK_EVERY_MS, cloneRoot, fillPercent, hideRows, isCheckDue, isNewer, offeredRelease, OK_AFTER_MS,
  parseChoice, parseRelease, parseReleases, parseStep, parseVersion, setupOptions,
} from '../hooks/update'

const release = (version: string, required = false) => ({ version, required, url: 'u' })
const known = { release: release('1.3.0'), local: 'v1.2.0', dismissed: undefined, unfinished: undefined, installed: null }

test('versions are compared number by number, and only versions are compared', () => {
  expect(isNewer('1.3.0', 'v1.2.9')).toBe(true)
  expect(isNewer('1.10.0', '1.9.0')).toBe(true)
  expect(isNewer('2.0.0', '1.99.99')).toBe(true)
  expect(isNewer('1.2.0', 'v1.2.0')).toBe(false)
  expect(isNewer('1.2.0', '1.3.0')).toBe(false)
  expect(isNewer('1.3.0-beta', '1.2.0')).toBe(false)
  expect(isNewer('1.3.0', 'nightly')).toBe(false)
  expect(parseVersion(' v1.2.3\n')).toEqual([1, 2, 3])
})

test('a check is due a day after the last one, not a millisecond before', () => {
  expect(CHECK_EVERY_MS).toBe(86_400_000)
  expect(isCheckDue(undefined, 0)).toBe(true)
  expect(isCheckDue(1000, 1000 + CHECK_EVERY_MS - 1)).toBe(false)
  expect(isCheckDue(1000, 1000 + CHECK_EVERY_MS)).toBe(true)
  expect(isCheckDue(1000, 999)).toBe(true)
})

test('a release is required by the mark in its notes, and only a page of this repository is opened', () => {
  const body = (notes: string, page = 'https://github.com/Durzo-dev/claude-tooling/releases/tag/v1.3.0') =>
    JSON.stringify({ tag_name: 'v1.3.0', body: notes, html_url: page })

  expect(parseRelease(body('Fixes <!-- required -->'))).toEqual({ version: '1.3.0', required: true, url: 'https://github.com/Durzo-dev/claude-tooling/releases/tag/v1.3.0' })
  expect(parseRelease(body('Fixes, nothing required'))!.required).toBe(false)
  expect(parseRelease(body('', 'https://elsewhere.example.com/x'))!.url).toBe('https://github.com/Durzo-dev/claude-tooling/releases')
  expect(parseRelease('{"tag_name":"latest"}')).toBeNull()
  expect(parseRelease('<html>')).toBeNull()
})

test('what is offered: a newer release, not the one put off unless required, none in a clone without a tag', () => {
  expect(offeredRelease(known)).toEqual(release('1.3.0'))
  expect(offeredRelease({ ...known, local: 'v1.3.0' })).toBeNull()
  expect(offeredRelease({ ...known, local: null })).toBeNull()
  expect(offeredRelease({ ...known, release: null })).toBeNull()
  expect(offeredRelease({ ...known, dismissed: '1.3.0' })).toBeNull()
  expect(offeredRelease({ ...known, dismissed: '1.2.5' })).not.toBeNull()
  expect(offeredRelease({ ...known, dismissed: '1.3.0', release: release('1.3.0', true) })).not.toBeNull()
  expect(offeredRelease({ ...known, release: { ...release('1.3.0'), isClosed: true } })).toBeNull()
})

test('an update pulled but not set up is offered again until a setup of that version went through', () => {
  const pulled = { ...known, local: 'v1.3.0', unfinished: '1.3.0' }

  expect(offeredRelease({ ...pulled, installed: 'v1.2.0' })).not.toBeNull()
  expect(offeredRelease(pulled)).not.toBeNull()
  expect(offeredRelease({ ...pulled, installed: 'v1.3.0' })).toBeNull()
})

test('the install choice kept by the setup, and the options that keep it', () => {
  expect(parseChoice('{"light":true,"autostart":false,"version":"v1.2.0"}')).toEqual({ light: true, autostart: false, version: 'v1.2.0' })
  expect(parseChoice('no')).toEqual({ light: null, autostart: true, version: null })
  expect(parseChoice('null')).toEqual({ light: null, autostart: true, version: null })
  expect(setupOptions(false, true)).toEqual(['--yes'])
  expect(setupOptions(true, false)).toEqual(['--yes', '--light', '--no-autostart'])
})

test('a step line of the setup, the bar it gives, the gauge of [OK], the rows that give way', () => {
  expect(parseStep('[3/5] Régie : compilation')).toEqual({ n: 3, total: 5, text: 'Régie : compilation' })
  expect(parseStep('  100 %  39 MB / 39 MB')).toBeNull()
  expect(barPercent({ n: 3, total: 5 })).toBe(40)
  expect(barPercent({ n: 0, total: 0 })).toBe(0)
  expect(fillPercent(OK_AFTER_MS - 1)).toBe(99)
  expect(fillPercent(OK_AFTER_MS)).toBe(100)
  expect(OK_AFTER_MS).toBe(5000)
  expect(cloneRoot('D:\\x\\tool\\mods\\update')).toBe('D:\\x\\tool')
  expect(hideRows([{ plugin: 'agents' }, { plugin: 'other' }, { plugin: 'dictee-button' }, { plugin: 'update' }]).map(row => row.plugin)).toEqual(['other', 'update'])
})

test('from the list of releases: the latest one, drafts and pre-releases left out, with the versions that are required', () => {
  const release = (tag: string, notes = '', more: Record<string, unknown> = {}) => ({ tag_name: tag, body: notes, html_url: `https://github.com/Durzo-dev/claude-tooling/releases/tag/${tag}`, ...more })
  const list = [release('v1.5.0'), release('v1.6.0-beta', '', { prerelease: true }), release('v2.0.0', '', { draft: true }), release('v1.4.0', '<!-- required -->'), release('v1.3.0')]

  expect(parseReleases(JSON.stringify(list))).toMatchObject({ version: '1.5.0', required: false, requiredVersions: ['1.4.0'] })
  expect(parseReleases('[]')).toBeNull()
  expect(parseReleases('{"message":"Not Found"}')).toBeNull()
  expect(parseReleases('<html>')).toBeNull()
})

test('an optional release after a required one the clone has not reached is required too, and cannot be put off', () => {
  const latest = { version: '1.5.0', required: false, url: 'https://github.com/Durzo-dev/claude-tooling/releases/tag/v1.5.0', requiredVersions: ['1.4.0'] }
  const offer = (local: string, dismissed: unknown = undefined) => offeredRelease({ release: latest, local, dismissed, unfinished: undefined, installed: null })

  // At 1.3.0: 1.4.0 is still to install, so 1.5.0 is required; [Later] on it changes nothing.
  expect(offer('1.3.0')?.required).toBe(true)
  expect(offer('1.3.0', '1.5.0')?.required).toBe(true)
  // At 1.4.0: the required one is installed, 1.5.0 is optional and can be put off.
  expect(offer('1.4.0')?.required).toBe(false)
  expect(offer('1.4.0', '1.5.0')).toBeNull()
  // A check kept before the list (no requiredVersions): the latest's own mark.
  expect(offeredRelease({ release: { ...latest, requiredVersions: undefined }, local: '1.3.0', dismissed: undefined, unfinished: undefined, installed: null })?.required).toBe(false)
})

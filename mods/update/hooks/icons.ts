// The drawings of the /claude-tooling row. They are images: they cannot take the theme's colours, so they carry their own.

/** The accent of the app and the grey of a switch that is off, readable on a light ground and on a dark one. */
export const ACCENT = '#257de0'
export const TRACK_OFF = '#8787874d'
const KNOB = '#ffffff'
const GREY = '#878787'

export const SWITCH_WIDTH = 28
export const SWITCH_HEIGHT = 16

/** A switch: the track in the accent with the knob on the right when on, grey with the knob on the left when off. */
export function switchSvg(isOn: boolean): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SWITCH_WIDTH}" height="${SWITCH_HEIGHT}" viewBox="0 0 28 16">` +
    `<rect width="28" height="16" rx="8" fill="${isOn ? ACCENT : TRACK_OFF}"/>` +
    `<circle cx="${isOn ? 20 : 8}" cy="8" r="6" fill="${KNOB}"/></svg>`
  )
}

export const GEAR_SIZE = 16

/** Three sliders: the settings. */
export const GEAR_SVG =
  `<svg xmlns="http://www.w3.org/2000/svg" width="${GEAR_SIZE}" height="${GEAR_SIZE}" viewBox="0 0 16 16" fill="none" stroke="${GREY}" stroke-width="1.5" stroke-linecap="round">` +
  '<path d="M2 4h12M2 8h12M2 12h12"/>' +
  `<g fill="${GREY}" stroke="none"><circle cx="10" cy="4" r="2"/><circle cx="5" cy="8" r="2"/><circle cx="11" cy="12" r="2"/></g></svg>`

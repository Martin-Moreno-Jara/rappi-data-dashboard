// Shared look for the ECharts-based views (bars and heatmap).

export const CORAL = '#ff441f'
export const CORAL_DEEP = '#d93514'
export const INK = '#1b1b22'
export const SLATE = '#6b6f7e'
export const LINE = '#ececf1'
export const CANVAS = '#f6f6f9'

/** Grey stripes: nothing was recorded. */
export const NO_DATA_DECAL = { symbol: 'rect', dashArrayX: [1, 0], dashArrayY: [2, 4], rotation: -Math.PI / 4, color: '#c9cbd3' }
/** White stripes over a coloured shape: the value is real but some readings are missing. */
export const INCOMPLETE_DECAL = { symbol: 'rect', dashArrayX: [1, 0], dashArrayY: [2, 4], rotation: -Math.PI / 4, color: 'rgba(255,255,255,0.6)' }

/** The same two patterns as CSS, for legends outside the canvas. */
export const NO_DATA_DECAL_CSS = 'repeating-linear-gradient(-45deg, #c9cbd3 0 1.5px, #ececf1 1.5px 5px)'
export const INCOMPLETE_DECAL_CSS = 'repeating-linear-gradient(-45deg, rgba(255,255,255,0.6) 0 1.5px, #ff6a3d 1.5px 5px)'

export const TOOLTIP_BASE = {
  backgroundColor: '#fff',
  borderColor: LINE,
  borderWidth: 1,
  padding: [12, 14],
  textStyle: { color: INK, fontSize: 13 },
  extraCssText: 'border-radius:16px;box-shadow:0 12px 32px -12px rgba(27,27,34,.28);font-family:inherit;',
}

/** One reading every 10 s, starting at `start` (epoch ms). `null` = no data (never 0). */
export interface Dataset {
  start: number
  stepMs: 10000
  values: (number | null)[]
}

export type Granularity = '10s' | '1m' | '10m' | '1h' | '1d'

export type Metric = 'peak' | 'avg' | 'min' | 'netChange' | 'largestDrop'

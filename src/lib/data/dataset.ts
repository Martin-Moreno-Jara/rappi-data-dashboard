import raw from '@/data/availability.json'
import type { Dataset } from './types'

export const SLOTS_PER_DAY = 8640
export const FIRST_DAY = '2026-02-01'
export const LAST_DAY = '2026-02-11'

export function getDataset(): Dataset {
  return raw as Dataset
}

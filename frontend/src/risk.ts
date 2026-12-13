import type { RiskLevel } from './api'
import type { Theme } from './theme'

/** Order matters: safest first. Colors stay distinct on both light and dark surfaces. */
export const RISK: Record<RiskLevel, { label: string; color: string; darkColor: string }> = {
  LOW: { label: 'Low', color: '#248a3d', darkColor: '#30d158' },
  MODERATE: { label: 'Moderate', color: '#d99300', darkColor: '#ffd60a' },
  HIGH: { label: 'High', color: '#e8640c', darkColor: '#ff9f0a' },
  SEVERE: { label: 'Severe', color: '#d70015', darkColor: '#ff453a' },
  NO_TRAVEL: { label: 'No travel', color: '#8944ab', darkColor: '#bf5af2' },
}

export const RISK_LEVELS = Object.keys(RISK) as RiskLevel[]

export function riskColor(level: RiskLevel, theme: Theme = 'light'): string {
  return theme === 'dark' ? RISK[level].darkColor : RISK[level].color
}

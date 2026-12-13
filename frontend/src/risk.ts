import type { RiskLevel } from './api'

/** The only warm colours in the interface. Order matters: safest first. */
export const RISK: Record<RiskLevel, { label: string; color: string }> = {
  LOW: { label: 'Low', color: '#2f8f5b' },
  MODERATE: { label: 'Moderate', color: '#e2a600' },
  HIGH: { label: 'High', color: '#e8640c' },
  SEVERE: { label: 'Severe', color: '#c4122f' },
  NO_TRAVEL: { label: 'No travel', color: '#4a1160' },
}

export const RISK_LEVELS = Object.keys(RISK) as RiskLevel[]

import { useCallback, useEffect, useMemo, useState } from 'react'
import { DEFAULT_CONFIG, cloneConfig, validateConfig, type CommissionConfig } from '../engine'

/** Only non-sensitive configuration is persisted; never names or commission amounts. */
export const STORAGE_KEY = 'fsa-commission-calculator:config:v1'

function loadConfig(): CommissionConfig {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return cloneConfig(DEFAULT_CONFIG)
    const parsed = JSON.parse(raw) as Partial<CommissionConfig>
    const merged: CommissionConfig = {
      ...cloneConfig(DEFAULT_CONFIG),
      ...parsed,
      cycleOtc: Array.isArray(parsed.cycleOtc) && parsed.cycleOtc.length === 3 ? ([...parsed.cycleOtc] as [number, number, number]) : [...DEFAULT_CONFIG.cycleOtc],
      brackets: Array.isArray(parsed.brackets) && parsed.brackets.length ? parsed.brackets.map((b) => ({ ...b })) : DEFAULT_CONFIG.brackets.map((b) => ({ ...b })),
    }
    return merged
  } catch {
    return cloneConfig(DEFAULT_CONFIG)
  }
}

export function useSettings() {
  const [config, setConfigState] = useState<CommissionConfig>(() => (typeof window === 'undefined' ? cloneConfig(DEFAULT_CONFIG) : loadConfig()))

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config))
    } catch {
      // Storage may be unavailable (private mode); the app still works in-memory.
    }
  }, [config])

  const setConfig = useCallback((next: CommissionConfig | ((prev: CommissionConfig) => CommissionConfig)) => {
    setConfigState((prev) => (typeof next === 'function' ? next(prev) : next))
  }, [])

  const reset = useCallback(() => {
    setConfigState(cloneConfig(DEFAULT_CONFIG))
    try {
      window.localStorage.removeItem(STORAGE_KEY)
    } catch {
      // ignore
    }
  }, [])

  const errors = useMemo(() => validateConfig(config), [config])
  const isDefault = useMemo(() => JSON.stringify(config) === JSON.stringify(DEFAULT_CONFIG), [config])

  return { config, setConfig, reset, errors, isDefault }
}

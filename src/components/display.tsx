import type { ReactNode } from 'react'
import { describeBracket, findBracket, formatPct, type CommissionConfig } from '../engine'

export function KpiCard({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'positive' | 'negative' | 'highlight' }) {
  return (
    <div className={`kpi ${tone ?? ''}`}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </div>
  )
}

export function AttainmentBar({ attainmentPct, config }: { attainmentPct: number; config: CommissionConfig }) {
  const maxScale = 200
  const clamped = Math.max(0, Math.min(attainmentPct, maxScale))
  const width = (clamped / maxScale) * 100
  const threshold = config.brackets.find((b) => b.multiplierPct > 0)?.minPct ?? 80
  const tone = attainmentPct >= 100 ? 'positive' : attainmentPct >= threshold ? 'partial' : ''
  const markers = [
    { pct: threshold, label: 'Threshold' },
    { pct: 100, label: 'Target' },
    { pct: 150, label: '150%' },
  ].filter((m) => m.pct > 0 && m.pct <= maxScale)
  return (
    <div className="progress">
      <div className="progress-head">
        <span>Individual attainment</span>
        <span>
          {formatPct(attainmentPct, config.roundingMethod)}
          {attainmentPct > maxScale ? ' (bar capped at 200%)' : ''}
        </span>
      </div>
      <div className="track" role="progressbar" aria-valuenow={Math.round(attainmentPct)} aria-valuemin={0} aria-valuemax={maxScale}>
        <div className={`fill ${tone}`} style={{ width: `${width}%` }} />
        {markers.map((m) => (
          <div key={m.pct} className="marker" style={{ left: `${(m.pct / maxScale) * 100}%` }} />
        ))}
      </div>
      <div className="markers">
        {markers.map((m) => (
          <span key={m.pct} className="marker-label" style={{ left: `${(m.pct / maxScale) * 100}%` }}>
            {m.label} {m.pct}%
          </span>
        ))}
      </div>
    </div>
  )
}

export function BracketTable({ config, attainmentPct }: { config: CommissionConfig; attainmentPct?: number | null }) {
  const active = attainmentPct !== null && attainmentPct !== undefined && Number.isFinite(attainmentPct) ? findBracket(attainmentPct, config.brackets) : null
  const sorted = [...config.brackets].sort((a, b) => a.minPct - b.minPct)
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            <th>Individual attainment</th>
            <th className="num">Accelerator</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((b) => (
            <tr key={`${b.minPct}-${b.maxPct}`} className={active && active.minPct === b.minPct && active.maxPct === b.maxPct ? 'active' : ''}>
              <td>{describeBracket(b)}</td>
              <td className="num">{b.multiplierPct}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function ModelBadge({ config }: { config: CommissionConfig }) {
  const label = config.individualModel === 'multiplier' ? 'Model: Provisional multiplier (unconfirmed)' : 'Model: Direct accelerator payout'
  const cap = config.individualCapPct !== null ? ` · cap ${config.individualCapPct}%` : ''
  return (
    <span className="badge model" title="Active individual commission calculation model. Change it in Settings.">
      <span className="dot" />
      {label}
      {cap}
    </span>
  )
}

export function Methodology({ title = 'Calculation methodology', children }: { title?: string; children: ReactNode }) {
  return (
    <details className="methodology">
      <summary>{title}</summary>
      <div className="body">{children}</div>
    </details>
  )
}

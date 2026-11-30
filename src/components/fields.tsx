import type { ReactNode } from 'react'
import { CYCLE_LABELS, type Cycle } from '../engine'

/** Parses user text into a number, or null when blank/invalid. */
export function parseNum(text: string): number | null {
  const trimmed = text.replace(/[$,\s%]/g, '')
  if (trimmed === '' || trimmed === '-' || trimmed === '.') return null
  const value = Number(trimmed)
  return Number.isFinite(value) ? value : Number.NaN
}

interface NumberFieldProps {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  optional?: boolean
  prefix?: string
  suffix?: string
  hint?: ReactNode
  placeholder?: string
  step?: string
  min?: string
  inputMode?: 'decimal' | 'numeric'
}

export function NumberField({ id, label, value, onChange, optional, prefix, suffix, hint, placeholder, step, min, inputMode = 'decimal' }: NumberFieldProps) {
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {optional && <span className="optional">(optional)</span>}
      </label>
      <div className="input-group">
        {prefix && <span className="affix">{prefix}</span>}
        <input
          id={id}
          type="text"
          inputMode={inputMode}
          value={value}
          placeholder={placeholder}
          step={step}
          min={min}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="off"
        />
        {suffix && <span className="affix suffix">{suffix}</span>}
      </div>
      {hint && <span className="hint">{hint}</span>}
    </div>
  )
}

interface TextFieldProps {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  optional?: boolean
  placeholder?: string
  hint?: ReactNode
}

export function TextField({ id, label, value, onChange, optional, placeholder, hint }: TextFieldProps) {
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {optional && <span className="optional">(optional)</span>}
      </label>
      <input id={id} className="plain" type="text" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} autoComplete="off" />
      {hint && <span className="hint">{hint}</span>}
    </div>
  )
}

export function CycleSelect({ id, value, onChange }: { id: string; value: Cycle; onChange: (c: Cycle) => void }) {
  return (
    <div className="field">
      <label htmlFor={id}>Commission cycle</label>
      <select id={id} className="plain" value={value} onChange={(e) => onChange(Number(e.target.value) as Cycle)}>
        {([1, 2, 3] as Cycle[]).map((c) => (
          <option key={c} value={c}>
            {CYCLE_LABELS[c]}
          </option>
        ))}
      </select>
    </div>
  )
}

export function Notice({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'danger' | 'success'; children: ReactNode }) {
  return <div className={`notice ${kind === 'info' ? '' : kind}`}>{children}</div>
}

export function NoticeList({ kind, items }: { kind: 'info' | 'warn' | 'danger' | 'success'; items: string[] }) {
  if (!items.length) return null
  return (
    <Notice kind={kind}>
      {items.length === 1 ? (
        items[0]
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </Notice>
  )
}

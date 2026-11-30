import { useEffect } from 'react'
import { formatAUD, type AcceleratorBracket, type CommissionConfig, type Cycle, type RoundingMethod } from '../engine'
import { NoticeList } from './fields'

interface Props {
  config: CommissionConfig
  errors: string[]
  isDefault: boolean
  onChange: (next: CommissionConfig) => void
  onReset: () => void
  onClose: () => void
}

function NumInput({ id, label, value, onChange, prefix, suffix, step = 'any', allowBlank = false, hint }: {
  id: string
  label: string
  value: number | null
  onChange: (v: number | null) => void
  prefix?: string
  suffix?: string
  step?: string
  allowBlank?: boolean
  hint?: string
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="input-group">
        {prefix && <span className="affix">{prefix}</span>}
        <input
          id={id}
          type="number"
          step={step}
          value={value === null || Number.isNaN(value) ? '' : value}
          onChange={(e) => {
            const text = e.target.value
            if (text === '') onChange(allowBlank ? null : Number.NaN)
            else onChange(Number(text))
          }}
        />
        {suffix && <span className="affix suffix">{suffix}</span>}
      </div>
      {hint && <span className="hint">{hint}</span>}
    </div>
  )
}

export function SettingsPanel({ config, errors, isDefault, onChange, onReset, onClose }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const patch = (p: Partial<CommissionConfig>) => onChange({ ...config, ...p })
  const setCycle = (cycle: Cycle, value: number) => {
    const next = [...config.cycleOtc] as [number, number, number]
    next[cycle - 1] = value
    patch({ cycleOtc: next })
  }
  const setBracket = (i: number, p: Partial<AcceleratorBracket>) => {
    patch({ brackets: config.brackets.map((b, idx) => (idx === i ? { ...b, ...p } : b)) })
  }
  const cycleSum = config.cycleOtc.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0)
  const sorted = [...config.brackets].map((b, i) => ({ b, i })).sort((x, y) => x.b.minPct - y.b.minPct)

  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside className="drawer" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="drawer-header">
          <div>
            <h2 id="settings-title">Settings</h2>
            <p className="small muted">Saved in this browser only. No names or amounts are stored.</p>
          </div>
          <button type="button" className="btn" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="drawer-body">
          <NoticeList kind="danger" items={errors} />

          <section className="settings-section">
            <h3>On Target Commission</h3>
            <div className="fields">
              <div className="row between">
                <NumInput id="s-annual" label="Annual OTC" value={config.annualOtc} onChange={(v) => patch({ annualOtc: v ?? Number.NaN })} prefix="$" />
                <button
                  type="button"
                  className="btn small"
                  onClick={() => {
                    const each = Math.round((config.annualOtc / 3) * 100) / 100
                    patch({ cycleOtc: [each, each, each] })
                  }}
                >
                  Split equally across cycles
                </button>
              </div>
              <div className="field-row">
                <NumInput id="s-c1" label="Cycle 1 OTC (Jan–Apr)" value={config.cycleOtc[0]} onChange={(v) => setCycle(1, v ?? Number.NaN)} prefix="$" />
                <NumInput id="s-c2" label="Cycle 2 OTC (May–Aug)" value={config.cycleOtc[1]} onChange={(v) => setCycle(2, v ?? Number.NaN)} prefix="$" />
              </div>
              <NumInput id="s-c3" label="Cycle 3 OTC (Sep–Dec)" value={config.cycleOtc[2]} onChange={(v) => setCycle(3, v ?? Number.NaN)} prefix="$" />
              {Math.abs(cycleSum - config.annualOtc) > 0.005 && (
                <div className="notice warn">
                  Cycle allocations total {formatAUD(cycleSum)}, which differs from the annual OTC of {formatAUD(config.annualOtc)}.
                </div>
              )}
              <div className="field-row">
                <NumInput id="s-iw" label="Individual weighting" value={config.individualWeightPct} onChange={(v) => patch({ individualWeightPct: v ?? Number.NaN })} suffix="%" />
                <NumInput id="s-tw" label="Team weighting" value={config.teamWeightPct} onChange={(v) => patch({ teamWeightPct: v ?? Number.NaN })} suffix="%" />
              </div>
            </div>
          </section>

          <section className="settings-section">
            <h3>Individual commission model</h3>
            <div className="radio-list">
              <label>
                <input type="radio" name="model" checked={config.individualModel === 'multiplier'} onChange={() => patch({ individualModel: 'multiplier' })} />
                <span>
                  Provisional multiplier model
                  <span className="desc">Individual OTC × attainment × accelerator. Working assumption; not confirmed by Finance. 150% attainment pays $24,000 on a $10,000 cycle.</span>
                </span>
              </label>
              <label>
                <input type="radio" name="model" checked={config.individualModel === 'direct'} onChange={() => patch({ individualModel: 'direct' })} />
                <span>
                  Direct accelerator payout
                  <span className="desc">Individual OTC × accelerator. The accelerator sets the payout percentage directly. 150% attainment pays $16,000 on a $10,000 cycle.</span>
                </span>
              </label>
            </div>
            <div className="fields" style={{ marginTop: 10 }}>
              <NumInput
                id="s-cap"
                label="Individual payout cap"
                value={config.individualCapPct}
                onChange={(v) => patch({ individualCapPct: v })}
                suffix="% of individual OTC"
                allowBlank
                hint="Leave blank for no cap. The official structure refers to a 200% cap; 200 caps a $10,000 cycle at $16,000."
              />
            </div>
          </section>

          <section className="settings-section">
            <h3>Accelerator brackets</h3>
            <p className="small muted" style={{ marginBottom: 8 }}>
              Lower bound is inclusive, upper bound exclusive. Leave the upper bound blank for the top bracket.
            </p>
            <div className="bracket-grid">
              <span className="head">From %</span>
              <span className="head">To % (excl.)</span>
              <span className="head">Accelerator %</span>
              <span />
              {sorted.map(({ b, i }) => (
                <BracketRow key={i} bracket={b} onChange={(p) => setBracket(i, p)} onRemove={() => patch({ brackets: config.brackets.filter((_, idx) => idx !== i) })} />
              ))}
            </div>
            <button
              type="button"
              className="btn small"
              style={{ marginTop: 8 }}
              onClick={() => {
                const last = sorted[sorted.length - 1]?.b
                const start = last ? (last.maxPct ?? last.minPct + 10) : 0
                patch({ brackets: [...config.brackets.map((b) => (b === last && b.maxPct === null ? { ...b, maxPct: start } : b)), { minPct: start, maxPct: null, multiplierPct: last?.multiplierPct ?? 100 }] })
              }}
            >
              + Add bracket
            </button>
          </section>

          <section className="settings-section">
            <h3>Team commission</h3>
            <div className="fields">
              <div className="field-row">
                <NumInput id="s-tt" label="Eligibility threshold" value={config.teamThresholdPct} onChange={(v) => patch({ teamThresholdPct: v ?? Number.NaN })} suffix="%" hint="Team attainment must exceed this." />
                <NumInput id="s-tc" label="Team attainment cap" value={config.teamCapPct} onChange={(v) => patch({ teamCapPct: v ?? Number.NaN })} suffix="%" />
              </div>
              <NumInput id="s-td" label="Default team attainment" value={config.defaultTeamAttainmentPct} onChange={(v) => patch({ defaultTeamAttainmentPct: v ?? Number.NaN })} suffix="%" hint="Used when team attainment is not supplied." />
            </div>
          </section>

          <section className="settings-section">
            <h3>Rounding and tolerance</h3>
            <div className="fields">
              <div className="field">
                <label htmlFor="s-rounding">Percentage rounding method</label>
                <select id="s-rounding" className="plain" value={config.roundingMethod} onChange={(e) => patch({ roundingMethod: e.target.value as RoundingMethod })}>
                  <option value="round">Round half up (standard)</option>
                  <option value="floor">Truncate (round down)</option>
                  <option value="ceil">Round up</option>
                </select>
                <span className="hint">Affects displayed percentages and the target adjustment analysis. Accelerator brackets always use unrounded attainment.</span>
              </div>
              <NumInput id="s-tol" label="Calculation tolerance" value={config.tolerance} onChange={(v) => patch({ tolerance: v ?? Number.NaN })} prefix="$" step="0.01" hint="Reverse results within this amount of the reported payment are treated as reconciled." />
            </div>
          </section>
        </div>
        <div className="drawer-footer">
          <button type="button" className="btn" onClick={onReset} disabled={isDefault}>
            Reset to defaults
          </button>
          <button type="button" className="btn primary" onClick={onClose}>
            Done
          </button>
        </div>
      </aside>
    </>
  )
}

function BracketRow({ bracket, onChange, onRemove }: { bracket: AcceleratorBracket; onChange: (p: Partial<AcceleratorBracket>) => void; onRemove: () => void }) {
  return (
    <>
      <input className="plain" type="number" step="any" aria-label="Bracket lower bound" value={Number.isNaN(bracket.minPct) ? '' : bracket.minPct} onChange={(e) => onChange({ minPct: e.target.value === '' ? Number.NaN : Number(e.target.value) })} />
      <input className="plain" type="number" step="any" aria-label="Bracket upper bound" placeholder="and above" value={bracket.maxPct === null || Number.isNaN(bracket.maxPct) ? '' : bracket.maxPct} onChange={(e) => onChange({ maxPct: e.target.value === '' ? null : Number(e.target.value) })} />
      <input className="plain" type="number" step="any" aria-label="Bracket accelerator" value={Number.isNaN(bracket.multiplierPct) ? '' : bracket.multiplierPct} onChange={(e) => onChange({ multiplierPct: e.target.value === '' ? Number.NaN : Number(e.target.value) })} />
      <button type="button" className="btn small ghost danger" onClick={onRemove} aria-label="Remove bracket">
        ✕
      </button>
    </>
  )
}

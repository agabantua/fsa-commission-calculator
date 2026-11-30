import { useId } from 'react'
import { formatAUD, roundCents } from '../engine'
import { NumberField, parseNum } from './fields'

export interface PaymentItem {
  id: string
  description: string
  amount: string
}

export interface AdditionalPaymentsState {
  mode: 'single' | 'itemised'
  single: string
  items: PaymentItem[]
}

export const EMPTY_PAYMENTS: AdditionalPaymentsState = { mode: 'single', single: '', items: [] }

let counter = 0
function nextId(): string {
  counter += 1
  return `p${Date.now().toString(36)}${counter}`
}

/** Total of all additional payments; invalid entries count as zero. */
export function additionalTotal(state: AdditionalPaymentsState): number {
  if (state.mode === 'single') {
    const v = parseNum(state.single)
    return v === null || Number.isNaN(v) ? 0 : roundCents(v)
  }
  return roundCents(
    state.items.reduce((sum, item) => {
      const v = parseNum(item.amount)
      return sum + (v === null || Number.isNaN(v) ? 0 : v)
    }, 0),
  )
}

/** True when the user has entered at least one amount (so the total is "known"). */
export function additionalKnown(state: AdditionalPaymentsState): boolean {
  if (state.mode === 'single') return parseNum(state.single) !== null
  return state.items.some((item) => parseNum(item.amount) !== null)
}

export function additionalErrors(state: AdditionalPaymentsState): string[] {
  const errors: string[] = []
  if (state.mode === 'single') {
    const v = parseNum(state.single)
    if (v !== null && Number.isNaN(v)) errors.push('Bonus and discretionary payment amount must be a number.')
  } else {
    state.items.forEach((item, i) => {
      const v = parseNum(item.amount)
      if (v !== null && Number.isNaN(v)) errors.push(`Additional payment ${i + 1} must be a number.`)
    })
  }
  return errors
}

interface Props {
  state: AdditionalPaymentsState
  onChange: (next: AdditionalPaymentsState) => void
  title?: string
  description?: string
}

export function AdditionalPayments({ state, onChange, title = 'Bonus and discretionary payments', description }: Props) {
  const baseId = useId()
  const total = additionalTotal(state)

  const setMode = (mode: 'single' | 'itemised') => {
    if (mode === state.mode) return
    if (mode === 'itemised' && state.items.length === 0) {
      onChange({ ...state, mode, items: [{ id: nextId(), description: '', amount: state.single }] })
    } else {
      onChange({ ...state, mode })
    }
  }

  const updateItem = (id: string, patch: Partial<PaymentItem>) => {
    onChange({ ...state, items: state.items.map((item) => (item.id === id ? { ...item, ...patch } : item)) })
  }

  return (
    <fieldset className="fieldset">
      <legend>{title}</legend>
      <div className="stack" style={{ marginTop: 4 }}>
        <p className="hint" style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          {description ?? 'Gross payments not attributable to standard enrolment commission: weekly or monthly sales incentives, discretionary bonuses, campaign incentives, one-off payments or retrospective adjustments. These do not attract accelerators or affect attainment.'}
        </p>
        <div className="row between">
          <div className="segmented" role="group" aria-label="Payment entry mode">
            <button type="button" aria-pressed={state.mode === 'single'} onClick={() => setMode('single')}>
              Single total
            </button>
            <button type="button" aria-pressed={state.mode === 'itemised'} onClick={() => setMode('itemised')}>
              Itemised
            </button>
          </div>
          {state.mode === 'itemised' && (
            <button type="button" className="btn small" onClick={() => onChange({ ...state, items: [...state.items, { id: nextId(), description: '', amount: '' }] })}>
              + Add payment
            </button>
          )}
        </div>
        {state.mode === 'single' ? (
          <NumberField id={`${baseId}-single`} label="Total bonus and discretionary payments" value={state.single} onChange={(single) => onChange({ ...state, single })} prefix="$" placeholder="0.00" />
        ) : (
          <div className="payments-list">
            {state.items.length === 0 && <p className="muted small">No payments added.</p>}
            {state.items.map((item, i) => (
              <div className="payment-item" key={item.id}>
                <input
                  className="plain"
                  type="text"
                  aria-label={`Payment ${i + 1} description`}
                  placeholder="Description (optional)"
                  value={item.description}
                  onChange={(e) => updateItem(item.id, { description: e.target.value })}
                />
                <div className="input-group">
                  <span className="affix">$</span>
                  <input type="text" inputMode="decimal" aria-label={`Payment ${i + 1} amount`} placeholder="0.00" value={item.amount} onChange={(e) => updateItem(item.id, { amount: e.target.value })} />
                </div>
                <button type="button" className="btn small ghost danger" aria-label={`Remove payment ${i + 1}`} onClick={() => onChange({ ...state, items: state.items.filter((x) => x.id !== item.id) })}>
                  Remove
                </button>
              </div>
            ))}
            <div className="payments-total">
              <span>Total</span>
              <span>{formatAUD(total)}</span>
            </div>
          </div>
        )}
      </div>
    </fieldset>
  )
}

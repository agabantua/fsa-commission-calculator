import { useMemo, useState } from 'react'
import { STATUS_LABELS, analyseTargetAdjustments, decimalsIn, formatPct, type CommissionConfig, type MatchStatus } from '../engine'
import { NoticeList, NumberField, parseNum } from './fields'

interface Props {
  originalTarget: number
  config: CommissionConfig
}

const TONE: Record<MatchStatus, string> = { exact: 'ok', rounded: 'ok', truncated: 'warn', ceiling: 'warn', inconsistent: 'bad' }

export function AdjustmentAnalysis({ originalTarget, config }: Props) {
  const [reported, setReported] = useState('')
  const [knownNe, setKnownNe] = useState('')
  const [range, setRange] = useState('5')

  const { result, errors } = useMemo(() => {
    const errors: string[] = []
    const reportedPct = parseNum(reported)
    const ne = parseNum(knownNe)
    const r = parseNum(range)
    if (reportedPct !== null && Number.isNaN(reportedPct)) errors.push('Reported attainment must be a number.')
    if (ne !== null && (Number.isNaN(ne) || !Number.isInteger(ne))) errors.push('Actual NE must be a whole number.')
    if (r !== null && (Number.isNaN(r) || !Number.isInteger(r) || r < 0)) errors.push('Range must be a whole number of enrolments.')
    if (reportedPct === null || errors.length || originalTarget <= 0) return { result: null, errors }
    return {
      result: analyseTargetAdjustments(
        { originalTarget, reportedAttainmentPct: reportedPct, reportedDecimals: decimalsIn(reported), knownActualNe: ne, range: r ?? 5 },
        config,
      ),
      errors,
    }
  }, [reported, knownNe, range, originalTarget, config])

  return (
    <div className="card stack">
      <div className="card-header">
        <h2>Target adjustment analysis</h2>
        <p>Optional</p>
      </div>
      <p className="small muted">
        Tests whether a small change to the target (up to ±{range || 5} NE) would explain a reported attainment figure with a whole-number enrolment count. Uses the combined target entered above ({originalTarget > 0 ? `${originalTarget} NE` : 'enter a target first'}). Any adjustment found is an assumption, not a correction.
      </p>
      <div className="field-row">
        <NumberField id="adj-reported" label="Reported attainment" value={reported} onChange={setReported} suffix="%" placeholder="e.g. 149.10" hint="Enter it exactly as reported, including decimals." />
        <NumberField id="adj-ne" label="Known actual NE" value={knownNe} onChange={setKnownNe} optional suffix="NE" inputMode="numeric" hint="Leave blank to infer the most plausible count." />
      </div>
      <NumberField id="adj-range" label="Adjustment range" value={range} onChange={setRange} prefix="±" suffix="NE" inputMode="numeric" />
      <NoticeList kind="danger" items={errors} />
      {result && !result.ok && <NoticeList kind="danger" items={result.errors} />}
      {result && result.ok && (
        <>
          <NoticeList kind={result.matches.length ? 'info' : 'warn'} items={result.notes} />
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th className="num">Adjustment</th>
                  <th className="num">Adjusted target</th>
                  <th className="num">Actual NE</th>
                  <th className="num">Recalculated</th>
                  <th className="num">Difference</th>
                  <th>Outcome</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((row) => (
                  <tr key={row.adjustment} className={row.status === 'inconsistent' ? 'invalid' : row.adjustment === 0 ? 'best' : ''}>
                    <td className="num">{row.adjustment > 0 ? `+${row.adjustment}` : row.adjustment === 0 ? 'None' : row.adjustment}</td>
                    <td className="num">{row.adjustedTarget}</td>
                    <td className="num">{row.actualNe}</td>
                    <td className="num" title={`${row.recalculatedPct.toFixed(6)}%`}>
                      {row.recalculatedPct.toFixed(3)}%
                    </td>
                    <td className="num">{row.differencePct === 0 ? '—' : `${row.differencePct > 0 ? '+' : ''}${row.differencePct.toFixed(4)}`}</td>
                    <td>
                      <span className={`pill ${TONE[row.status]}`}>{STATUS_LABELS[row.status]}</span>
                      {row.status !== 'inconsistent' && row.status !== 'exact' && (
                        <span className="small muted"> {row.matchesConfiguredRounding ? '(configured method)' : `(not the configured ${config.roundingMethod === 'round' ? 'rounding' : config.roundingMethod === 'floor' ? 'truncation' : 'round-up'} method)`}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small muted">Displayed attainment uses the configured rounding method: {formatPct(result.rows[0]?.recalculatedPct ?? 0, config.roundingMethod)} style, two decimal places.</p>
        </>
      )}
    </div>
  )
}

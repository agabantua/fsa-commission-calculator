import { useMemo, useState } from 'react'
import { calculateReverse, formatAUD, formatPct, formatSigned, type CommissionConfig, type Cycle, type ReverseCandidate, type ReverseInput, type TeamStatus } from '../engine'
import { AdditionalPayments, EMPTY_PAYMENTS, additionalErrors, additionalKnown, additionalTotal, type AdditionalPaymentsState } from './AdditionalPayments'
import { AdjustmentAnalysis } from './AdjustmentAnalysis'
import { BracketTable, KpiCard, Methodology } from './display'
import { CycleSelect, Notice, NoticeList, NumberField, TextField, parseNum } from './fields'

interface Props {
  config: CommissionConfig
}

const TEAM_STATUS_LABEL: Record<TeamStatus, { text: string; tone: 'ok' | 'warn' | 'bad' | '' }> = {
  none: { text: 'No team commission', tone: '' },
  eligible: { text: 'Eligible', tone: 'ok' },
  known: { text: 'Known', tone: 'ok' },
  'below-threshold': { text: 'Below threshold', tone: 'bad' },
  'above-cap': { text: 'Above cap', tone: 'bad' },
  negative: { text: 'Exceeds payment', tone: 'bad' },
}

function neLabel(c: ReverseCandidate): string {
  return c.neMin === c.neMax ? String(c.neMin) : `${c.neMin} – ${c.neMax}`
}

function attainmentLabel(c: ReverseCandidate, config: CommissionConfig): string {
  if (c.neMin === c.neMax) return formatPct(c.attainmentMinPct, config.roundingMethod)
  return `${formatPct(c.attainmentMinPct, config.roundingMethod)} – ${formatPct(c.attainmentMaxPct, config.roundingMethod)}`
}

export function ReverseCalculator({ config }: Props) {
  const [name, setName] = useState('')
  const [cycle, setCycle] = useState<Cycle>(1)
  const [gross, setGross] = useState('')
  const [primaryTarget, setPrimaryTarget] = useState('')
  const [secondaryTarget, setSecondaryTarget] = useState('')
  const [targetAdjustment, setTargetAdjustment] = useState('')
  const [teamAttainment, setTeamAttainment] = useState('')
  const [individualAttainment, setIndividualAttainment] = useState('')
  const [payments, setPayments] = useState<AdditionalPaymentsState>(EMPTY_PAYMENTS)

  const { input, inputErrors, ready } = useMemo(() => {
    const errors: string[] = []
    const fields: Array<[string, string, boolean]> = [
      ['Commission payment amount', gross, false],
      ['Primary intake target', primaryTarget, true],
      ['Secondary intake target', secondaryTarget, true],
      ['Target adjustment', targetAdjustment, true],
      ['Team attainment', teamAttainment, false],
      ['Individual attainment', individualAttainment, false],
    ]
    const parsed = fields.map(([label, text, wholeNumber]) => {
      const v = parseNum(text)
      if (v !== null && Number.isNaN(v)) errors.push(`${label} must be a number.`)
      else if (v !== null && wholeNumber && !Number.isInteger(v)) errors.push(`${label} must be a whole number.`)
      return v !== null && Number.isNaN(v) ? null : v
    })
    errors.push(...additionalErrors(payments))
    const input: ReverseInput = {
      cycle,
      grossPayment: parsed[0] ?? 0,
      primaryTarget: parsed[1] ?? 0,
      secondaryTarget: parsed[2],
      targetAdjustment: parsed[3],
      teamAttainmentPct: parsed[4],
      individualAttainmentPct: parsed[5],
      additionalPayments: additionalTotal(payments),
      additionalPaymentsKnown: additionalKnown(payments),
    }
    const ready = parsed[0] !== null && (parsed[1] !== null || parsed[2] !== null)
    return { input, inputErrors: errors, ready }
  }, [cycle, gross, primaryTarget, secondaryTarget, targetAdjustment, teamAttainment, individualAttainment, payments])

  const result = useMemo(() => (ready && inputErrors.length === 0 ? calculateReverse(input, config) : null), [ready, inputErrors, input, config])
  const originalTarget = (parseNum(primaryTarget) ?? 0) + (parseNum(secondaryTarget) ?? 0)

  return (
    <div className="layout">
      <div className="card stack">
        <div className="card-header">
          <h2>Inputs</h2>
          <p>Results update automatically.</p>
        </div>
        <div className="fields">
          <TextField id="rev-name" label="FSA name" value={name} onChange={setName} optional placeholder="Not saved" hint="Used only for the on-screen label. Never stored." />
          <CycleSelect id="rev-cycle" value={cycle} onChange={setCycle} />
          <NumberField id="rev-gross" label="Commission payment amount (gross)" value={gross} onChange={setGross} prefix="$" placeholder="e.g. 25608.46" hint="Total gross payment as reported, including any bonuses." />
          <div className="field-row">
            <NumberField id="rev-pt" label="Primary intake target" value={primaryTarget} onChange={setPrimaryTarget} suffix="NE" inputMode="numeric" placeholder="e.g. 74" />
            <NumberField id="rev-st" label="Secondary intake target" value={secondaryTarget} onChange={setSecondaryTarget} optional suffix="NE" inputMode="numeric" />
          </div>
          <div className="field-row">
            <NumberField id="rev-team" label="Known team attainment" value={teamAttainment} onChange={setTeamAttainment} optional suffix="%" hint="Leave blank to solve for the implied team attainment." />
            <NumberField id="rev-ind" label="Known individual attainment" value={individualAttainment} onChange={setIndividualAttainment} optional suffix="%" hint="Narrows candidates to this attainment." />
          </div>
          <NumberField id="rev-adj" label="Target adjustment" value={targetAdjustment} onChange={setTargetAdjustment} optional suffix="NE" placeholder="e.g. -1" hint="Applied as an assumption. Use the analysis below to test adjustments first." />
          <AdditionalPayments state={payments} onChange={setPayments} description="Deducted from the reported gross payment before reverse-engineering enrolments. Leave blank if unknown ($0 is assumed)." />
        </div>
      </div>

      <div>
        <NoticeList kind="danger" items={inputErrors} />
        {!ready && inputErrors.length === 0 && (
          <div className="card">
            <p className="empty">Enter the commission payment amount and an enrolment target to reverse-engineer enrolments.</p>
          </div>
        )}
        {result && !result.ok && (
          <div className="card">
            <NoticeList kind="danger" items={result.errors} />
          </div>
        )}
        {result && result.ok && (
          <div className="stack">
            <div className="card stack">
              <div className="card-header">
                <h2>{name.trim() ? `${name.trim()} — ` : ''}Reverse-engineered enrolments</h2>
                <p>{result.mode === 'team-known' ? 'Team attainment supplied' : 'Solving for implied team attainment'}</p>
              </div>
              <NoticeList kind="warn" items={result.warnings} />
              <NoticeList kind="info" items={result.notes} />

              {result.best ? (
                <>
                  <Notice kind="success">
                    <strong>Best result</strong> under the selected calculation assumptions ({config.individualModel === 'multiplier' ? 'provisional multiplier model' : 'direct accelerator model'}
                    {config.individualCapPct !== null ? `, ${config.individualCapPct}% cap` : ''}). This is the only whole-number enrolment count that reconciles with the reported payment.
                  </Notice>
                  <BestResult c={result.best} config={config} />
                </>
              ) : result.candidates.length > 1 ? (
                <Notice kind="warn">
                  <strong>{result.candidates.length} outcomes reconcile</strong> with the reported payment. No single result can be highlighted without more information.
                </Notice>
              ) : (
                <Notice kind="danger">
                  <strong>No exact reconciliation.</strong> The reported payment of {formatAUD(result.grossPayment)} cannot be reproduced by any whole-number enrolment count under the current settings. The nearest valid scenarios are shown below; the difference column shows the unexplained amount.
                </Notice>
              )}

              <div className="table-wrap">
                <table className="data">
                  <caption className="sr-only">Candidate outcomes</caption>
                  <thead>
                    <tr>
                      <th className="num">Actual NE</th>
                      <th className="num">Attainment</th>
                      <th className="num">Accelerator</th>
                      <th className="num">Individual</th>
                      <th className="num">Implied team</th>
                      <th className="num">Team attainment</th>
                      <th>Team status</th>
                      <th className="num">Reconstructed</th>
                      <th className="num">Difference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(result.candidates.length ? result.candidates : result.nearest).map((c) => (
                      <tr key={`${c.neMin}-${c.neMax}-${c.teamStatus}`} className={c === result.best ? 'best' : c.exact ? '' : 'invalid'}>
                        <td className="num">{neLabel(c)}</td>
                        <td className="num">{attainmentLabel(c, config)}</td>
                        <td className="num">{c.acceleratorPct}%</td>
                        <td className="num">{formatAUD(c.individualCommission)}</td>
                        <td className="num">{formatAUD(c.impliedTeamCommission)}</td>
                        <td className="num">{c.impliedTeamAttainmentPct === null ? `≤ ${config.teamThresholdPct}%` : formatPct(c.impliedTeamAttainmentPct, config.roundingMethod)}</td>
                        <td>
                          <span className={`pill ${TEAM_STATUS_LABEL[c.teamStatus].tone}`}>{TEAM_STATUS_LABEL[c.teamStatus].text}</span>
                        </td>
                        <td className="num">{formatAUD(c.reconstructedTotal)}</td>
                        <td className="num">{c.difference === 0 ? '—' : formatSigned(c.difference, formatAUD)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="small muted">
                Adjusted commission used for the search: {formatAUD(result.grossPayment)} reported − {formatAUD(result.additionalPayments)} additional = <strong>{formatAUD(result.adjustedCommission)}</strong>. Adjusted target: {result.adjustedTarget} NE.
              </p>
            </div>

            {result.verification && (
              <div className="card">
                <div className="card-header">
                  <h2>Verification</h2>
                  <p>Forward recalculation of the best result</p>
                </div>
                <div className="table-wrap">
                  <table className="data">
                    <tbody>
                      <tr>
                        <td>Actual NE ÷ adjusted target</td>
                        <td className="num">
                          {result.verification.combinedActual} ÷ {result.verification.adjustedTarget} = {formatPct(result.verification.individual.attainmentPct, config.roundingMethod)}
                        </td>
                      </tr>
                      <tr>
                        <td>Individual NE commission</td>
                        <td className="num">{formatAUD(result.verification.individual.commission)}</td>
                      </tr>
                      <tr>
                        <td>Team NE commission</td>
                        <td className="num">{formatAUD(result.verification.team.commission)}</td>
                      </tr>
                      <tr>
                        <td>Total standard commission</td>
                        <td className="num">{formatAUD(result.verification.standardCommission)}</td>
                      </tr>
                      <tr>
                        <td>Bonus and discretionary payments</td>
                        <td className="num">{formatAUD(result.verification.additionalPayments)}</td>
                      </tr>
                      <tr className="total">
                        <td>Total gross payment</td>
                        <td className="num">{formatAUD(result.verification.totalGross)}</td>
                      </tr>
                      <tr>
                        <td>Difference from reported payment</td>
                        <td className="num">{formatSigned(result.verification.totalGross - result.grossPayment, formatAUD)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <AdjustmentAnalysis originalTarget={originalTarget} config={config} />

            <div className="card stack">
              <div className="card-header">
                <h2>Accelerator brackets</h2>
                <p>{result.best ? 'Best result highlighted' : 'Reference'}</p>
              </div>
              <BracketTable config={config} attainmentPct={result.best?.attainmentMinPct ?? null} />
              <Methodology title="Reverse calculation methodology">
                <ReverseMethodology config={config} />
              </Methodology>
            </div>
          </div>
        )}
        {!ready && <AdjustmentAnalysis originalTarget={originalTarget} config={config} />}
      </div>
    </div>
  )
}

function BestResult({ c, config }: { c: ReverseCandidate; config: CommissionConfig }) {
  const standard = c.individualCommission + c.impliedTeamCommission
  return (
    <div className="stack">
      <div className="kpis">
        <KpiCard label="Estimated actual NE" value={neLabel(c)} sub={`Attainment ${attainmentLabel(c, config)}`} tone="highlight" />
        <KpiCard label="Accelerator" value={`${c.acceleratorPct}%`} sub={`Unrounded ${c.attainmentMinPct.toFixed(4)}%`} />
        <KpiCard label="Implied team commission" value={formatAUD(c.impliedTeamCommission)} sub={c.impliedTeamAttainmentPct === null ? `Team attainment ≤ ${config.teamThresholdPct}%` : `Team attainment ${formatPct(c.impliedTeamAttainmentPct, config.roundingMethod)}`} />
        <KpiCard label="Reconstructed total" value={formatAUD(c.reconstructedTotal)} sub={c.difference === 0 ? 'Matches reported payment' : `Difference ${formatSigned(c.difference, formatAUD)}`} tone={c.difference === 0 ? 'positive' : 'negative'} />
      </div>
      <div className="table-wrap">
        <table className="data">
          <tbody>
            <tr>
              <td>Individual NE commission</td>
              <td className="num">{formatAUD(c.individualCommission)}</td>
            </tr>
            <tr>
              <td>Team NE commission (implied)</td>
              <td className="num">{formatAUD(c.impliedTeamCommission)}</td>
            </tr>
            <tr className="total">
              <td>Total standard commission</td>
              <td className="num">{formatAUD(standard)}</td>
            </tr>
            <tr>
              <td>Bonus and discretionary payments</td>
              <td className="num">{formatAUD(c.additionalPayments)}</td>
            </tr>
            <tr className="total">
              <td>Total gross payment (reconstructed)</td>
              <td className="num">{formatAUD(c.reconstructedTotal)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}

function ReverseMethodology({ config }: { config: CommissionConfig }) {
  return (
    <>
      <p>
        <strong>Adjusted commission.</strong> <code>Reported gross payment − bonus and discretionary payments</code>. Only the adjusted amount is attributed to standard enrolment commission. If no additional payments are entered, $0 is assumed and the enrolment estimate may be overstated.
      </p>
      <p>
        <strong>When team attainment is known:</strong>
      </p>
      <ol>
        <li>Calculate the team commission component from the known team attainment.</li>
        <li>Subtract it and any additional payments from the reported payment.</li>
        <li>Test every whole-number enrolment count, calculating the individual commission from its unrounded attainment and the bracket that actually applies to it.</li>
        <li>Keep the counts whose total reconciles within the ${config.tolerance.toFixed(2)} tolerance.</li>
        <li>Verify the result by recalculating it with the forward calculator.</li>
      </ol>
      <p>
        <strong>When team attainment is unknown:</strong>
      </p>
      <ol>
        <li>Test every whole-number enrolment count across all accelerator brackets.</li>
        <li>Calculate the individual commission for each count.</li>
        <li>Determine the implied team commission needed to reconcile the adjusted commission.</li>
        <li>Convert it to implied team attainment (<code>implied team commission ÷ team OTC</code>).</li>
        <li>
          Reject impossible scenarios: implied team commission above the {config.teamCapPct}% cap, a positive amount that would correspond to attainment at or below the {config.teamThresholdPct}% threshold (which pays nothing), or an individual commission that alone exceeds the payment.
        </li>
        <li>Present every mathematically valid outcome. A result is highlighted only when exactly one count reconciles.</li>
      </ol>
      <p>
        No accelerator is assumed in advance: each candidate's bracket is determined from its own attainment. Where nothing reconciles, the nearest valid scenarios are shown with the unexplained difference rather than an invented exact answer.
      </p>
    </>
  )
}

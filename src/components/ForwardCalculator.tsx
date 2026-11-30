import { useMemo, useState } from 'react'
import { calculateForward, formatAUD, formatPct, type CommissionConfig, type Cycle, type ForwardInput } from '../engine'
import { AdditionalPayments, EMPTY_PAYMENTS, additionalErrors, additionalKnown, additionalTotal, type AdditionalPaymentsState } from './AdditionalPayments'
import { AttainmentBar, BracketTable, KpiCard, Methodology } from './display'
import { CycleSelect, NoticeList, NumberField, TextField, parseNum } from './fields'

interface Props {
  config: CommissionConfig
}

export function ForwardCalculator({ config }: Props) {
  const [name, setName] = useState('')
  const [cycle, setCycle] = useState<Cycle>(1)
  const [primaryTarget, setPrimaryTarget] = useState('')
  const [secondaryTarget, setSecondaryTarget] = useState('')
  const [primaryActual, setPrimaryActual] = useState('')
  const [secondaryActual, setSecondaryActual] = useState('')
  const [targetAdjustment, setTargetAdjustment] = useState('')
  const [teamAttainment, setTeamAttainment] = useState('')
  const [payments, setPayments] = useState<AdditionalPaymentsState>(EMPTY_PAYMENTS)

  const { input, inputErrors, ready } = useMemo(() => {
    const errors: string[] = []
    const fields: Array<[string, string, boolean]> = [
      ['Primary intake target', primaryTarget, true],
      ['Secondary intake target', secondaryTarget, true],
      ['Primary intake actual NE', primaryActual, true],
      ['Secondary intake actual NE', secondaryActual, true],
      ['Target adjustment', targetAdjustment, false],
      ['Team attainment', teamAttainment, false],
    ]
    const parsed = fields.map(([label, text, wholeNumber]) => {
      const v = parseNum(text)
      if (v !== null && Number.isNaN(v)) errors.push(`${label} must be a number.`)
      else if (v !== null && wholeNumber && !Number.isInteger(v)) errors.push(`${label} must be a whole number.`)
      return v !== null && Number.isNaN(v) ? null : v
    })
    const adj = parsed[4]
    if (adj !== null && !Number.isInteger(adj)) errors.push('Target adjustment must be a whole number of enrolments.')
    errors.push(...additionalErrors(payments))
    const input: ForwardInput = {
      cycle,
      primaryTarget: parsed[0] ?? 0,
      secondaryTarget: parsed[1],
      primaryActual: parsed[2] ?? 0,
      secondaryActual: parsed[3],
      targetAdjustment: adj,
      teamAttainmentPct: parsed[5],
      additionalPayments: additionalTotal(payments),
    }
    const ready = parsed[0] !== null || parsed[1] !== null
    return { input, inputErrors: errors, ready }
  }, [cycle, primaryTarget, secondaryTarget, primaryActual, secondaryActual, targetAdjustment, teamAttainment, payments])

  const result = useMemo(() => (ready && inputErrors.length === 0 ? calculateForward(input, config) : null), [ready, inputErrors, input, config])
  const paymentsEntered = additionalKnown(payments)

  return (
    <div className="layout">
      <div className="card stack">
        <div className="card-header">
          <h2>Inputs</h2>
          <p>Results update automatically.</p>
        </div>
        <div className="fields">
          <TextField id="fwd-name" label="FSA name" value={name} onChange={setName} optional placeholder="Not saved" hint="Used only for the on-screen label. Never stored." />
          <CycleSelect id="fwd-cycle" value={cycle} onChange={setCycle} />
          <div className="field-row">
            <NumberField id="fwd-pt" label="Primary intake target" value={primaryTarget} onChange={setPrimaryTarget} suffix="NE" inputMode="numeric" placeholder="e.g. 74" />
            <NumberField id="fwd-st" label="Secondary intake target" value={secondaryTarget} onChange={setSecondaryTarget} optional suffix="NE" inputMode="numeric" />
          </div>
          <div className="field-row">
            <NumberField id="fwd-pa" label="Primary intake actual NE" value={primaryActual} onChange={setPrimaryActual} suffix="NE" inputMode="numeric" placeholder="e.g. 111" />
            <NumberField id="fwd-sa" label="Secondary intake actual NE" value={secondaryActual} onChange={setSecondaryActual} optional suffix="NE" inputMode="numeric" />
          </div>
          <div className="field-row">
            <NumberField id="fwd-adj" label="Target adjustment" value={targetAdjustment} onChange={setTargetAdjustment} optional suffix="NE" placeholder="e.g. -1" hint="Added to the combined target. Treated as an assumption." />
            <NumberField id="fwd-team" label="Team attainment" value={teamAttainment} onChange={setTeamAttainment} optional suffix="%" hint={`Leave blank to see a range and a ${config.defaultTeamAttainmentPct}% estimate.`} />
          </div>
          <AdditionalPayments state={payments} onChange={setPayments} />
        </div>
      </div>

      <div>
        <NoticeList kind="danger" items={inputErrors} />
        {!ready && inputErrors.length === 0 && (
          <div className="card">
            <p className="empty">Enter an enrolment target and actual NE to calculate commission.</p>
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
                <h2>{name.trim() ? `${name.trim()} — ` : ''}Estimated commission</h2>
                <p>{result.teamKnown ? 'Team attainment supplied' : `Team attainment unknown — ${config.defaultTeamAttainmentPct}% assumed`}</p>
              </div>
              <div className="kpis">
                <KpiCard
                  label="Attainment"
                  value={formatPct(result.individual.attainmentPct, config.roundingMethod)}
                  sub={`${result.varianceNe >= 0 ? '+' : ''}${result.varianceNe} NE vs adjusted target`}
                  tone={result.individual.attainmentPct >= 100 ? 'positive' : result.individual.acceleratorPct === 0 ? 'negative' : undefined}
                />
                <KpiCard label="Accelerator" value={`${result.individual.acceleratorPct}%`} sub={result.individual.capApplied ? 'Payout cap applied' : `${config.individualModel === 'multiplier' ? 'Multiplier' : 'Direct'} model`} />
                <KpiCard label="Individual commission" value={formatAUD(result.individual.commission)} sub={`Individual OTC ${formatAUD(result.individualOtc)}`} />
                <KpiCard
                  label="Team commission"
                  value={result.teamKnown ? formatAUD(result.team.commission) : `${formatAUD(result.teamRange!.min)} – ${formatAUD(result.teamRange!.max)}`}
                  sub={result.teamKnown ? `${formatPct(result.team.attainmentPct, config.roundingMethod)} team attainment${result.team.eligible ? '' : ' (not eligible)'}` : `${formatAUD(result.team.commission)} at ${config.defaultTeamAttainmentPct}%`}
                />
                <KpiCard
                  label="Total gross payment"
                  value={result.teamKnown ? formatAUD(result.totalGross) : formatAUD(result.totalGross)}
                  sub={result.teamKnown ? (result.additionalPayments ? `Includes ${formatAUD(result.additionalPayments)} additional` : 'Standard commission only') : `Range ${formatAUD(result.totalRange!.min)} – ${formatAUD(result.totalRange!.max)}`}
                  tone="highlight"
                />
              </div>
              <AttainmentBar attainmentPct={result.individual.attainmentPct} config={config} />
              <NoticeList kind="warn" items={result.warnings} />
              {!result.teamKnown && (
                <div className="notice">
                  Team attainment was not supplied. Team commission can range from <strong>{formatAUD(result.teamRange!.min)}</strong> (at or below the {config.teamThresholdPct}% threshold) to <strong>{formatAUD(result.teamRange!.max)}</strong> (at the {config.teamCapPct}% cap). The headline total assumes the default of {config.defaultTeamAttainmentPct}% team attainment, which can be changed in Settings.
                </div>
              )}
            </div>

            <div className="card">
              <div className="card-header">
                <h2>Commission breakdown</h2>
                <p>{result.cycle === 1 ? 'Cycle 1' : result.cycle === 2 ? 'Cycle 2' : 'Cycle 3'} · OTC {formatAUD(result.cycleOtc)}</p>
              </div>
              <div className="table-wrap">
                <table className="data">
                  <tbody>
                    <tr>
                      <td>Combined enrolment target</td>
                      <td className="num">{result.combinedTarget}</td>
                    </tr>
                    {result.targetAdjustment !== 0 && (
                      <>
                        <tr>
                          <td>Target adjustment (assumption)</td>
                          <td className="num">{result.targetAdjustment > 0 ? '+' : ''}{result.targetAdjustment}</td>
                        </tr>
                        <tr>
                          <td>Adjusted enrolment target</td>
                          <td className="num">{result.adjustedTarget}</td>
                        </tr>
                      </>
                    )}
                    <tr>
                      <td>Combined actual enrolments</td>
                      <td className="num">{result.combinedActual}</td>
                    </tr>
                    <tr>
                      <td>Enrolments {result.varianceNe >= 0 ? 'above' : 'below'} target</td>
                      <td className="num">{Math.abs(result.varianceNe)}</td>
                    </tr>
                    <tr>
                      <td>Individual attainment (unrounded {result.individual.attainmentPct.toFixed(4)}%)</td>
                      <td className="num">{formatPct(result.individual.attainmentPct, config.roundingMethod)}</td>
                    </tr>
                    <tr>
                      <td>Applicable accelerator</td>
                      <td className="num">{result.individual.acceleratorPct}%</td>
                    </tr>
                    <tr className="muted">
                      <td>Individual OTC ({config.individualWeightPct}% of {formatAUD(result.cycleOtc)})</td>
                      <td className="num">{formatAUD(result.individualOtc)}</td>
                    </tr>
                    {result.individual.capApplied && (
                      <tr className="muted">
                        <td>Individual commission before cap</td>
                        <td className="num">{formatAUD(result.individual.uncapped)}</td>
                      </tr>
                    )}
                    <tr>
                      <td>Individual NE commission</td>
                      <td className="num">{formatAUD(result.individual.commission)}</td>
                    </tr>
                    <tr className="muted">
                      <td>Team OTC ({config.teamWeightPct}% of {formatAUD(result.cycleOtc)})</td>
                      <td className="num">{formatAUD(result.teamOtc)}</td>
                    </tr>
                    <tr className="muted">
                      <td>
                        Team attainment {result.teamKnown ? '' : '(assumed)'}
                        {result.team.attainmentPct > config.teamCapPct ? ` — capped at ${config.teamCapPct}%` : ''}
                      </td>
                      <td className="num">{formatPct(result.team.attainmentPct, config.roundingMethod)}</td>
                    </tr>
                    <tr>
                      <td>Team NE commission {result.teamKnown ? '' : '(estimate)'}</td>
                      <td className="num">{formatAUD(result.team.commission)}</td>
                    </tr>
                    <tr className="total">
                      <td>Total standard commission</td>
                      <td className="num">{formatAUD(result.standardCommission)}</td>
                    </tr>
                    <tr>
                      <td>Bonus and discretionary payments{paymentsEntered ? '' : ' (none entered)'}</td>
                      <td className="num">{formatAUD(result.additionalPayments)}</td>
                    </tr>
                    <tr className="total">
                      <td>Total gross payment</td>
                      <td className="num">{formatAUD(result.totalGross)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card stack">
              <div className="card-header">
                <h2>Accelerator brackets</h2>
                <p>Active bracket highlighted</p>
              </div>
              <BracketTable config={config} attainmentPct={result.individual.attainmentPct} />
              <Methodology>
                <ForwardMethodology config={config} />
              </Methodology>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export function ForwardMethodology({ config }: { config: CommissionConfig }) {
  return (
    <>
      <p>
        <strong>Attainment.</strong> Individual attainment = combined actual NE ÷ adjusted combined target. The unrounded value determines the accelerator bracket; the displayed value is {config.roundingMethod === 'round' ? 'rounded' : config.roundingMethod === 'floor' ? 'truncated' : 'rounded up'} to two decimal places.
      </p>
      {config.individualModel === 'multiplier' ? (
        <p>
          <strong>Individual commission (provisional multiplier model).</strong> <code>Cycle OTC × {config.individualWeightPct}% × attainment × accelerator</code>. For example 150% attainment with the 200% accelerator pays <code>$10,000 × 80% × 150% × 200% = $24,000</code>. This formula is a working assumption that has not been confirmed by Finance; the official structure also refers to a 200% cap.
        </p>
      ) : (
        <p>
          <strong>Individual commission (direct model).</strong> <code>Cycle OTC × {config.individualWeightPct}% × accelerator</code>. The accelerator sets the payout percentage directly rather than multiplying attainment. For example 150% attainment pays <code>$10,000 × 80% × 200% = $16,000</code>.
        </p>
      )}
      {config.individualCapPct !== null && (
        <p>
          <strong>Payout cap.</strong> The individual commission is capped at {config.individualCapPct}% of the individual OTC component.
        </p>
      )}
      <p>
        <strong>Team commission.</strong> <code>Cycle OTC × {config.teamWeightPct}% × team attainment</code>, payable only when team attainment exceeds {config.teamThresholdPct}%, with attainment capped at {config.teamCapPct}%. Team commission is independent of individual attainment. When team attainment is unknown the default of {config.defaultTeamAttainmentPct}% is assumed and a range is shown.
      </p>
      <p>
        <strong>Bonus and discretionary payments</strong> are added to the standard commission without accelerators and do not affect attainment: <code>Total gross payment = Individual commission + Team commission + Additional payments</code>.
      </p>
      <p>
        <strong>Precision.</strong> Amounts are calculated in full precision and rounded to whole cents at each component boundary.
      </p>
    </>
  )
}

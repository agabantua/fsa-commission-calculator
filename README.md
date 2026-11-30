# FSA Commission Calculator

A static, browser-only commission calculator for Future Student Advisors (FSAs). It has two modes:

- **Commission Calculator** — estimates commission from actual enrolments, the enrolment target and (optionally) team attainment.
- **Reverse Commission Calculator** — reverse-engineers the likely number of enrolments and attainment from a commission payment and an enrolment target, presenting every mathematically valid outcome.

There is no backend, database, API or login. All calculations run in the browser and nothing is transmitted anywhere. Only configuration preferences are saved (in `localStorage`); employee names and commission amounts are never persisted.

> **Status of the formula.** The individual commission formula used by default (the "provisional multiplier model") is a working assumption that has not been confirmed by Finance. The official commission structure also refers to a 200% cap. The active model is always shown in the header badge, and an alternative model and a configurable cap are available in Settings.

## Commission structure (defaults)

| Item | Default |
|---|---|
| Annual On Target Commission (OTC) | $30,000 AUD |
| Cycles | Cycle 1 Jan–Apr, Cycle 2 May–Aug, Cycle 3 Sep–Dec |
| OTC per cycle | $10,000 each (editable per cycle) |
| Individual NE component | 80% of cycle OTC ($8,000) |
| Team NE component | 20% of cycle OTC ($2,000) |
| Team eligibility threshold | team attainment must **exceed** 80% |
| Team attainment cap | 120% (max team commission $2,400 on a $10,000 cycle) |
| Default team attainment (when unknown) | 100% |
| Individual payout cap | none (configurable) |
| Reconciliation tolerance | $0.01 |

### Accelerator brackets

Brackets are selected using **unrounded** individual attainment. Lower bounds are inclusive and upper bounds exclusive, so 149.99% earns 140% and 150.00% earns 200%.

| Individual attainment | Accelerator |
|---|---:|
| Below 80% | 0% |
| 80 – 89.99% | 50% |
| 90 – 99.99% | 75% |
| 100 – 104.99% | 100% |
| 105 – 114.99% | 110% |
| 115 – 124.99% | 120% |
| 125 – 134.99% | 130% |
| 135 – 149.99% | 140% |
| 150% and above | 200% |

## Calculation methodology

### Attainment

```
Combined target   = primary intake target + secondary intake target
Adjusted target   = combined target + target adjustment (optional, treated as an assumption)
Combined actual   = primary intake actual NE + secondary intake actual NE
Attainment        = combined actual ÷ adjusted target
```

### Individual commission

Two models are available in Settings.

**Provisional multiplier model (default, unconfirmed)**

```
Individual commission = Cycle OTC × 80% × attainment × accelerator
e.g. 150% attainment → $10,000 × 80% × 150% × 200% = $24,000
```

**Direct accelerator model**

```
Individual commission = Cycle OTC × 80% × accelerator
e.g. 150% attainment → $10,000 × 80% × 200% = $16,000
```

An optional **individual payout cap**, expressed as a percentage of the individual OTC component, can be applied to either model (200% caps a $10,000 cycle at $16,000).

### Team commission

Team commission is independent of individual attainment.

```
Team commission = Cycle OTC × 20% × min(team attainment, cap)     if team attainment > threshold
                = $0                                               otherwise
```

When team attainment is not supplied, the forward calculator shows a range ($0 up to the capped maximum) plus an estimate at the configurable default team attainment.

### Bonus and discretionary payments

Additional gross payments (sales incentives, discretionary bonuses, campaign incentives, one-off payments, retrospective adjustments) can be entered as a single total or itemised. They never attract accelerators and never affect attainment.

```
Total gross payment = Individual commission + Team commission + Additional payments
```

In reverse mode they are deducted first:

```
Adjusted commission = Reported gross payment − Additional payments
```

If no additional payments are entered, the reverse calculation assumes $0 and says so, since any unreported bonus would make the enrolment estimate overstated.

### Reverse calculation

The reverse calculator never assumes an accelerator in advance. It tests every whole-number enrolment count, derives each count's unrounded attainment and the bracket that actually applies, and calculates the individual commission from that.

**Team attainment known**

1. Calculate the team commission from the known team attainment.
2. Subtract it and any additional payments from the reported payment.
3. Keep the enrolment counts whose total reconciles within the tolerance.
4. Verify the result by recalculating it with the forward calculator (shown in the "Verification" card).

**Team attainment unknown**

1. For each enrolment count, calculate the individual commission.
2. Determine the implied team commission required to reconcile the adjusted commission.
3. Convert it to implied team attainment (`implied team commission ÷ team OTC`).
4. Reject impossible scenarios: implied team commission above the cap, a positive amount that corresponds to attainment at or below the eligibility threshold (which would pay nothing), or an individual commission that alone exceeds the payment.
5. Present every valid outcome. Consecutive counts with identical outcomes (for example every count at or above 150% under the direct model) are grouped into a single row.

A result is highlighted as the **best result under the selected calculation assumptions** only when exactly one enrolment count reconciles. If several reconcile, all are tabulated. If none reconciles, the nearest valid scenarios are shown with the unexplained difference; the app never fabricates an exact answer.

### Target adjustment analysis

An optional tool in the reverse tab tests whether a target adjustment of up to ±5 NE (configurable) explains a reported attainment percentage with a whole-number enrolment count. For each adjustment it reports whether the recalculated attainment matches the reported figure **exactly**, **when rounded**, **when truncated**, **when rounded up**, or is **inconsistent**, and whether the match uses the rounding method selected in Settings. For example, target 113 with reported 149.10% is explained by target 112 and 167 NE (149.107…%, truncated). Any adjustment is an assumption and is never applied automatically.

### Precision and rounding

Amounts are computed in full floating-point precision and rounded to whole cents at each component boundary using a drift-safe rounding helper. Percentages are displayed to two decimal places using the configured rounding method (round half up by default); bracket selection always uses the unrounded value.

## Validation scenarios

These are covered by the automated tests in `src/engine/*.test.ts`.

| Scenario | Inputs | Expected |
|---|---|---|
| 1 — Reverse | Target 74, payment $25,608.46, team unknown | 111 NE, 150%, 200%, individual $24,000, implied team $1,608.46 (80.423%), reconstructed $25,608.46 |
| 2 — Forward | Target 100, actual 150, team 100% | 150%, individual $24,000, team $2,000, total $26,000 |
| 3 — Boundaries | 79.99/80, 89.99/90 … 149.99/150; team 80/80.01/120/150 | Correct bracket on each side; team $0 at 80%, $2,400 cap at ≥120% |

Do not commit identifiable employee information or actual payroll statements to this repository.

## Settings

Open **Settings** in the header to change: annual OTC and per-cycle allocation, individual/team weightings, accelerator thresholds and multipliers, the individual commission model and payout cap, the team eligibility threshold, cap and default attainment, and the percentage rounding method and dollar tolerance. **Reset to defaults** restores the values above. Settings are stored in the browser's `localStorage` under `fsa-commission-calculator:config:v1`.

## Project structure

```
src/engine/        Pure calculation engine (no React): config, forward, reverse, adjustment, money
src/engine/*.test  Vitest unit tests
src/components/    UI components (calculators, settings drawer, shared display widgets)
src/hooks/         localStorage-backed settings hook
.github/workflows  GitHub Pages deployment (tests must pass before deploy)
```

## Development

```bash
npm install
npm run dev        # local dev server
npm test           # run unit tests
npm run lint       # oxlint
npm run build      # type-check and production build to dist/
npm run preview    # serve the production build
```

Built with React, TypeScript, Vite and Vitest. No other runtime dependencies.

## Deployment (GitHub Pages)

The workflow in `.github/workflows/deploy.yml` runs on every push to `main`:

1. **test** — type-check, lint and unit tests. Deployment does not proceed if any fail.
2. **build** — `vite build` with `VITE_BASE_PATH=/<repository-name>/` so assets resolve under the project-site path.
3. **deploy** — publishes `dist/` with `actions/deploy-pages`.

One-time setup in the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**. The site is then served at `https://<owner>.github.io/<repository-name>/`.

To host at a different path, set `VITE_BASE_PATH` at build time (for example `/` for a user site or custom domain).

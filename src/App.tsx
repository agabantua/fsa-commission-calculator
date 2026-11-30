import { useState } from 'react'
import { ForwardCalculator } from './components/ForwardCalculator'
import { ReverseCalculator } from './components/ReverseCalculator'
import { SettingsPanel } from './components/SettingsPanel'
import { ModelBadge } from './components/display'
import { NoticeList } from './components/fields'
import { useSettings } from './hooks/useSettings'

type Tab = 'forward' | 'reverse'

export default function App() {
  const [tab, setTab] = useState<Tab>('forward')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const { config, setConfig, reset, errors, isDefault } = useSettings()
  const configValid = errors.length === 0

  return (
    <div className="app">
      <header className="app-header">
        <div className="title">
          <h1>FSA Commission Calculator</h1>
          <p>Estimate Future Student Advisor commission, or reverse-engineer enrolments from a payment. All calculations run in your browser.</p>
        </div>
        <div className="header-actions">
          <ModelBadge config={config} />
          {!isDefault && <span className="badge">Custom settings</span>}
          <button type="button" className="btn" onClick={() => setSettingsOpen(true)}>
            Settings
          </button>
        </div>
      </header>

      <div className="tabs" role="tablist" aria-label="Calculator mode">
        <button type="button" role="tab" className="tab" aria-selected={tab === 'forward'} aria-controls="panel-forward" id="tab-forward" onClick={() => setTab('forward')}>
          Commission Calculator
          <small>Enrolments → commission</small>
        </button>
        <button type="button" role="tab" className="tab" aria-selected={tab === 'reverse'} aria-controls="panel-reverse" id="tab-reverse" onClick={() => setTab('reverse')}>
          Reverse Commission Calculator
          <small>Payment → enrolments</small>
        </button>
      </div>

      {!configValid && (
        <div style={{ marginBottom: 16 }}>
          <NoticeList kind="danger" items={['Settings contain errors; calculations are paused until they are fixed.', ...errors]} />
        </div>
      )}

      {configValid && (
        <>
          <section id="panel-forward" role="tabpanel" aria-labelledby="tab-forward" hidden={tab !== 'forward'}>
            <ForwardCalculator config={config} />
          </section>
          <section id="panel-reverse" role="tabpanel" aria-labelledby="tab-reverse" hidden={tab !== 'reverse'}>
            <ReverseCalculator config={config} />
          </section>
        </>
      )}

      <footer className="footer">
        Estimates only. The individual commission formula is a working assumption pending confirmation from Finance. No employee names or commission figures leave this browser; only configuration preferences are saved locally.
      </footer>

      {settingsOpen && <SettingsPanel config={config} errors={errors} isDefault={isDefault} onChange={setConfig} onReset={reset} onClose={() => setSettingsOpen(false)} />}
    </div>
  )
}

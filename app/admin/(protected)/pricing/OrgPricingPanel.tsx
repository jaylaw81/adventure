'use client'

import { useEffect, useState } from 'react'
import { Save, CheckCircle, AlertCircle, DollarSign, School } from 'lucide-react'
import {
  ORG_PLAN_IDS, orgYearCents, formatCents,
  type OrgPricingConfig, type OrgPlanConfig, type OrgPlanId, type OrgInterval,
} from '@/lib/orgPlans'

const INTERVAL_LABEL: Record<OrgInterval, string> = { year: 'Yearly', month: 'Monthly' }

function Toggle({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      className={`w-9 h-5 rounded-full relative transition-colors shrink-0 ${on ? 'bg-violet-500' : 'bg-gray-200'}`}
    >
      <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${on ? 'translate-x-4' : 'translate-x-0.5'}`} />
    </button>
  )
}

function NumberField({ value, onChange, min, max, suffix, label }: {
  value: number; onChange: (n: number) => void; min: number; max: number; suffix: string; label: string
}) {
  return (
    <div className="flex items-center gap-2 shrink-0">
      <input
        type="number"
        aria-label={label}
        min={min}
        max={max}
        step={1}
        value={value}
        onChange={e => onChange(Math.max(min, Math.min(max, Math.floor(Number(e.target.value) || 0))))}
        className="w-20 border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm text-center font-medium text-gray-900 bg-white focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400 [appearance:textfield]"
      />
      <span className="text-xs text-gray-400 w-14">{suffix}</span>
    </div>
  )
}

/** Admin editor for organization (school) plans, styled like the individual pricing controls above it. */
export default function OrgPricingPanel() {
  const [config, setConfig] = useState<OrgPricingConfig | null>(null)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  useEffect(() => {
    fetch('/api/admin/org-pricing').then(r => r.json()).then(d => setConfig(d.config ?? null)).catch(() => {})
  }, [])

  if (!config) return null

  function setPlan(id: OrgPlanId, patch: Partial<OrgPlanConfig>) {
    setConfig(c => c && { ...c, plans: { ...c.plans, [id]: { ...c.plans[id], ...patch } } })
  }
  function setInterval(id: OrgPlanId, interval: OrgInterval, patch: { enabled?: boolean; priceCents?: number }) {
    setConfig(c => c && {
      ...c,
      plans: {
        ...c.plans,
        [id]: { ...c.plans[id], intervals: c.plans[id].intervals.map(ic => ic.interval === interval ? { ...ic, ...patch } : ic) },
      },
    })
  }

  async function save() {
    if (!config) return
    setSaving(true)
    setMsg(null)
    try {
      const r = await fetch('/api/admin/org-pricing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      })
      const d = await r.json()
      if (!r.ok) { setMsg({ type: 'err', text: d.error ?? 'Save failed' }); return }
      setConfig(d.config)
      setMsg({ type: 'ok', text: 'Organization pricing saved.' })
      setTimeout(() => setMsg(null), 3000)
    } catch {
      setMsg({ type: 'err', text: 'Network error — try again.' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="pt-4">
        <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
          <School size={18} className="text-amber-500" />
          Organization plans
        </h2>
        <p className="text-sm text-gray-500 mt-1">
          Plans schools buy on the Organizations page. Changes apply to new purchases only; existing schools keep their price and seats.
        </p>
      </div>

      {ORG_PLAN_IDS.map(id => {
        const plan = config.plans[id]
        const year = orgYearCents(plan)
        return (
          <div key={id} className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-5 py-3 border-b border-gray-100 flex items-center gap-4">
              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-semibold text-gray-900">{plan.name}</h3>
                <p className="text-xs text-gray-400">
                  {plan.enabled && year
                    ? `About ${formatCents(Math.round(year / plan.studentLimit))} per student per year`
                    : 'Not offered on the Organizations page'}
                </p>
              </div>
              <span className="text-xs text-gray-400 w-14 text-right">{plan.enabled ? 'Offered' : 'Hidden'}</span>
              <Toggle on={plan.enabled} onClick={() => setPlan(id, { enabled: !plan.enabled })} label={`Offer the ${plan.name} plan`} />
            </div>

            <div className={plan.enabled ? '' : 'opacity-50'}>
              {plan.intervals.map(ic => (
                <div key={ic.interval} className={`flex items-center gap-4 px-5 py-3.5 border-b border-gray-100 ${!ic.enabled ? 'opacity-50' : ''}`}>
                  <div className="w-16 shrink-0">
                    <p className="text-sm font-medium text-gray-900">{INTERVAL_LABEL[ic.interval]}</p>
                    <p className="text-[11px] text-gray-400">per {ic.interval}</p>
                  </div>
                  <div className={`flex items-center gap-1.5 border rounded-lg px-3 py-2 w-36 transition-colors ${
                    ic.enabled ? 'border-gray-200 bg-white focus-within:border-amber-400 focus-within:ring-1 focus-within:ring-amber-400' : 'border-gray-100 bg-gray-50'
                  }`}>
                    <DollarSign size={12} className="text-gray-400 shrink-0" />
                    <input
                      type="number"
                      aria-label={`${plan.name} ${INTERVAL_LABEL[ic.interval].toLowerCase()} price`}
                      min={0.5}
                      step={0.01}
                      disabled={!ic.enabled}
                      value={ic.priceCents / 100}
                      onChange={e => setInterval(id, ic.interval, { priceCents: Math.round(parseFloat(e.target.value || '0') * 100) })}
                      className="flex-1 min-w-0 bg-transparent text-sm font-medium text-gray-900 outline-none [appearance:textfield] disabled:text-gray-400"
                    />
                    <span className="text-[11px] text-gray-400 shrink-0">/{ic.interval}</span>
                  </div>
                  <div className="flex-1" />
                  <span className="text-xs text-gray-400 w-14 text-right">{ic.enabled ? 'Enabled' : 'Disabled'}</span>
                  <Toggle
                    on={ic.enabled}
                    onClick={() => setInterval(id, ic.interval, { enabled: !ic.enabled })}
                    label={`${plan.name} ${INTERVAL_LABEL[ic.interval].toLowerCase()} billing`}
                  />
                </div>
              ))}

              <div className="flex items-center gap-4 px-5 py-3.5 border-b border-gray-100">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-800">Teachers</p>
                  <p className="text-xs text-gray-400">Admins, teachers and reviewers included</p>
                </div>
                <NumberField label={`${plan.name} teacher limit`} value={plan.teacherLimit} min={1} max={10000} suffix="teachers" onChange={n => setPlan(id, { teacherLimit: n })} />
              </div>
              <div className="flex items-center gap-4 px-5 py-3.5 border-b border-gray-100">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-800">Students</p>
                  <p className="text-xs text-gray-400">Student accounts included</p>
                </div>
                <NumberField label={`${plan.name} student limit`} value={plan.studentLimit} min={1} max={100000} suffix="students" onChange={n => setPlan(id, { studentLimit: n })} />
              </div>
              <div className="flex items-center gap-4 px-5 py-3.5">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-800">Trial period</p>
                  <p className="text-xs text-gray-400">Free trial days for new schools (0 = no trial)</p>
                </div>
                <NumberField label={`${plan.name} trial days`} value={plan.trialDays} min={0} max={90} suffix="days" onChange={n => setPlan(id, { trialDays: n })} />
              </div>
            </div>
          </div>
        )
      })}

      <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
        <div className="flex items-center gap-4 px-5 py-3.5">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-gray-800">Early-access discount</p>
            <p className="text-xs text-gray-400">Off the first year for anyone on the organization waitlist (0 = off)</p>
          </div>
          <NumberField label="Early-access discount percent" value={config.earlyAccessPercentOff} min={0} max={99} suffix="% off" onChange={n => setConfig({ ...config, earlyAccessPercentOff: n })} />
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="flex items-center gap-1.5 px-4 py-2 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-gray-900 text-sm font-semibold rounded-lg transition-colors"
        >
          <Save size={14} />
          {saving ? 'Saving…' : 'Save organization pricing'}
        </button>
        {msg && (
          <div role="status" className={`flex items-center gap-1.5 text-sm ${msg.type === 'ok' ? 'text-green-600' : 'text-red-500'}`}>
            {msg.type === 'ok' ? <CheckCircle size={14} /> : <AlertCircle size={14} />}
            {msg.text}
          </div>
        )}
      </div>
    </div>
  )
}

// 4-Step Skippable Setup Wizard shown once after first-launch LanguageOnboarding
// (or on demand from Home when no routine is configured yet).
// Sets goal, body metrics -> live TDEE/Macro preview, equipment + auto warm-up, and loads a starter plan.
import { useMemo, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { t, useLang } from '../lib/i18n.js'
import { todayISO, fmtNum } from '../lib/format.js'
import { mifflinStJeorBMR } from '../lib/adaptive-tdee.js'
import { buildStarterPlan } from '../lib/starter.js'
import BrandLogo from '../components/BrandLogo.jsx'
import Icon from '../components/Icon.jsx'
import { Button, Segmented } from '../components/ui.jsx'

export const ONBOARDING_DONE_KEY = 'progym_onboarding_done'

export function isOnboardingDone() {
  try { return localStorage.getItem(ONBOARDING_DONE_KEY) === '1' } catch { return false }
}

export function markOnboardingDone() {
  try { localStorage.setItem(ONBOARDING_DONE_KEY, '1') } catch { /* ignore */ }
}

const EQUIP_PRESETS = [
  { id: 'gym', label: () => t('Full gym'), plans: ['ppl', 'upper-lower', 'full-body', '5x5'] },
  { id: 'dumbbells', label: () => t('Home dumbbells'), plans: ['dumbbells', 'home-bw'] },
  { id: 'bodyweight', label: () => t('Bodyweight / bands'), plans: ['home-bw', 'bands'] },
]

const planMetaOf = id => {
  if (id === 'ppl') return { title: t('Push / Pull / Legs'), sub: t('3 days/wk · Classic hypertrophy & strength split') }
  if (id === 'upper-lower') return { title: t('Upper / Lower'), sub: t('4 days/wk · Balanced upper & lower volume') }
  if (id === 'full-body') return { title: t('Full Body'), sub: t('3 days/wk · Compound lifts every session') }
  if (id === '5x5') return { title: t('5×5 Strength'), sub: t('3 days/wk · Heavy barbell linear strength') }
  if (id === 'dumbbells') return { title: t('Dumbbells'), sub: t('3 days/wk · Minimal home dumbbell plan') }
  if (id === 'home-bw') return { title: t('Bodyweight'), sub: t('3 days/wk · Zero-equipment home routine') }
  if (id === 'bands') return { title: t('Resistance bands'), sub: t('3 days/wk · Joint-friendly band workouts') }
  return null
}

export default function OnboardingWizard({ onDone }) {
  useLang()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)

  const [step, setStep] = useState(0)
  const [goal, setGoal] = useState('cut')
  const [sex, setSex] = useState(S?.body === 'female' ? 'female' : 'male')
  const [age, setAge] = useState(25)
  const [heightCm, setHeightCm] = useState(sex === 'female' ? 165 : 178)
  const [weightKg, setWeightKg] = useState(sex === 'female' ? 62 : 78)
  const [activity, setActivity] = useState(1.55)
  const [equip, setEquip] = useState('gym')
  const [autoWarmup, setAutoWarmup] = useState(true)
  const [planId, setPlanId] = useState('ppl')

  const preview = useMemo(() => {
    const bmr = mifflinStJeorBMR({ weightKg, heightCm, age, sex })
    const tdee = Math.round(bmr * activity)
    const delta = goal === 'cut' ? -500 : goal === 'bulk' ? 300 : 0
    const floor = Math.max(sex === 'female' ? 1200 : 1500, Math.round(bmr * 0.8))
    const kcal = Math.max(floor, tdee + delta)
    const pPerKg = goal === 'cut' ? 2.1 : goal === 'bulk' ? 1.8 : 2.0
    const protein = Math.max(60, Math.round(weightKg * pPerKg))
    const fat = Math.max(35, Math.round(weightKg * 0.9))
    const carbs = Math.max(50, Math.round((kcal - protein * 4 - fat * 9) / 4))
    return { bmr, tdee, kcal, protein, carbs, fat }
  }, [weightKg, heightCm, age, sex, activity, goal])

  const availablePlans = useMemo(() => {
    const preset = EQUIP_PRESETS.find(p => p.id === equip) || EQUIP_PRESETS[0]
    return preset.plans
  }, [equip])

  const chooseEquip = id => {
    setEquip(id)
    const preset = EQUIP_PRESETS.find(p => p.id === id)
    if (preset && !preset.plans.includes(planId)) setPlanId(preset.plans[0])
  }

  const skip = () => {
    markOnboardingDone()
    onDone?.()
  }

  const finish = () => {
    const today = todayISO()
    const plan = buildStarterPlan(planId)
    const delta = goal === 'cut' ? -500 : goal === 'bulk' ? 300 : 0
    const pPerKg = goal === 'cut' ? 2.1 : goal === 'bulk' ? 1.8 : 2.0

    update(s => {
      s.body = sex
      s.birthYear = new Date().getFullYear() - Math.max(18, Math.min(90, Number(age) || 25))
      s.heightCm = Math.max(120, Math.min(230, Number(heightCm) || 178))
      s.warmupAuto = autoWarmup ? 'compounds' : 'off'
      s.nutritionProfile = {
        ...(s.nutritionProfile || {}),
        sex,
        age: Math.max(18, Math.min(90, Number(age) || 25)),
        heightCm: Math.max(120, Math.min(230, Number(heightCm) || 178)),
        weightKg: Math.max(35, Math.min(250, Number(weightKg) || 75)),
        activityMultiplier: Number(activity) || 1.55,
        goal,
        proteinPerKg: pPerKg,
        targetDeltaKcal: delta,
      }
      if (!Array.isArray(s.bodyweight) || !s.bodyweight.length) {
        s.bodyweight = [{ d: today, w: Math.max(35, Math.min(250, Number(weightKg) || 75)), t: Date.now() }]
      }
      if (plan && (!Array.isArray(s.routines) || !s.routines.length)) {
        s.routines = plan.routines
        const wk = { ...(s.week || {}) }
        for (const { day, routineId } of plan.schedule) wk[day] = routineId
        s.week = wk
      }
    })
    markOnboardingDone()
    onDone?.()
  }

  return (
    <div
      className="narrow"
      style={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: '86vh',
        paddingTop: 20,
        paddingBottom: 20,
      }}
    >
      <div className="row between" style={{ alignItems: 'center', marginBottom: 14 }}>
        <BrandLogo size={28} />
        <Button size="sm" variant="ghost" onClick={skip}>{t('Skip')}</Button>
      </div>

      {/* Step progress dots */}
      <div className="row" style={{ gap: 6, marginBottom: 16 }}>
        {[0, 1, 2, 3].map(i => (
          <div
            key={i}
            style={{
              flex: 1,
              height: 4,
              borderRadius: 2,
              background: i <= step ? 'var(--acc)' : 'var(--surface-3, rgba(128,128,128,0.25))',
            }}
          />
        ))}
      </div>

      <div className="card" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {step === 0 && (
          <>
            <h2 style={{ margin: 0 }}>{t('What is your primary goal?')}</h2>
            <p className="small muted" style={{ margin: 0 }}>{t('Sets your starting adaptive TDEE deficit or surplus and protein target.')}</p>
            {[
              { id: 'cut', title: t('Fat loss (Cut)'), sub: t('-500 kcal/day · High protein (2.1 g/kg) to preserve muscle') },
              { id: 'maintain', title: t('Maintain / Recomp'), sub: t('Balanced energy · Steady strength progression (2.0 g/kg)') },
              { id: 'bulk', title: t('Muscle gain (Bulk)'), sub: t('+300 kcal/day · Controlled lean surplus (1.8 g/kg)') },
            ].map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setGoal(opt.id)}
                className="card"
                style={{
                  textAlign: 'start',
                  margin: 0,
                  padding: '12px 14px',
                  cursor: 'pointer',
                  border: goal === opt.id ? '1.5px solid var(--acc)' : '1px solid transparent',
                  background: goal === opt.id ? 'color-mix(in srgb, var(--acc) 12%, transparent)' : undefined,
                }}
              >
                <div className="row between">
                  <b>{opt.title}</b>
                  {goal === opt.id && <Icon name="check" />}
                </div>
                <div className="small dim" style={{ marginTop: 4 }}>{opt.sub}</div>
              </button>
            ))}
          </>
        )}

        {step === 1 && (
          <>
            <h2 style={{ margin: 0 }}>{t('Body metrics & daily targets')}</h2>
            <p className="small muted" style={{ margin: 0 }}>{t('Used strictly on-device to estimate your starting TDEE and macros (18+ adult model).')}</p>
            <Segmented
              value={sex}
              onChange={setSex}
              options={[
                { value: 'male', label: t('Male') },
                { value: 'female', label: t('Female') },
              ]}
            />
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              <div>
                <div className="small dim">{t('Age')}</div>
                <input type="number" className="inp" min={18} max={90} value={age} onChange={e => setAge(Number(e.target.value))} />
              </div>
              <div>
                <div className="small dim">{t('Height ({0})', 'cm')}</div>
                <input type="number" className="inp" min={120} max={230} value={heightCm} onChange={e => setHeightCm(Number(e.target.value))} />
              </div>
              <div>
                <div className="small dim">{t('Weight')} (kg)</div>
                <input type="number" className="inp" min={35} max={250} value={weightKg} onChange={e => setWeightKg(Number(e.target.value))} />
              </div>
            </div>
            <div>
              <div className="small dim" style={{ marginBottom: 4 }}>{t('Activity level')}</div>
              <Segmented
                value={String(activity)}
                onChange={v => setActivity(Number(v))}
                options={[
                  { value: '1.375', label: t('Light') },
                  { value: '1.55', label: t('Moderate') },
                  { value: '1.725', label: t('Active') },
                ]}
              />
            </div>
            <div style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--bg-2, rgba(128,128,128,0.1))' }}>
              <div className="small dim">{t('Estimated starting targets')}</div>
              <div style={{ fontSize: 18, fontWeight: 700, marginTop: 2 }}>
                {fmtNum(preview.kcal)} kcal <span className="small dim">({t('TDEE')} {fmtNum(preview.tdee)})</span>
              </div>
              <div className="row between small" style={{ marginTop: 6 }}>
                <span>{t('Protein')}: <b>{preview.protein}g</b></span>
                <span>{t('Carbs')}: <b>{preview.carbs}g</b></span>
                <span>{t('Fat')}: <b>{preview.fat}g</b></span>
              </div>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h2 style={{ margin: 0 }}>{t('Where do you train?')}</h2>
            <p className="small muted" style={{ margin: 0 }}>{t('Filters starter plans to match your equipment.')}</p>
            {EQUIP_PRESETS.map(p => (
              <button
                key={p.id}
                type="button"
                onClick={() => chooseEquip(p.id)}
                className="card"
                style={{
                  textAlign: 'start',
                  margin: 0,
                  padding: '12px 14px',
                  cursor: 'pointer',
                  border: equip === p.id ? '1.5px solid var(--acc)' : '1px solid transparent',
                  background: equip === p.id ? 'color-mix(in srgb, var(--acc) 12%, transparent)' : undefined,
                }}
              >
                <div className="row between">
                  <b>{p.label()}</b>
                  {equip === p.id && <Icon name="check" />}
                </div>
              </button>
            ))}
            <label className="row between small" style={{ padding: '8px 4px', cursor: 'pointer' }}>
              <span>{t('Auto warm-up sets for compound lifts')}</span>
              <input type="checkbox" checked={autoWarmup} onChange={e => setAutoWarmup(e.target.checked)} />
            </label>
          </>
        )}

        {step === 3 && (
          <>
            <h2 style={{ margin: 0 }}>{t('Choose your starter plan')}</h2>
            <p className="small muted" style={{ margin: 0 }}>{t('Loads ready-to-train routines directly onto your weekly calendar.')}</p>
            {availablePlans.map(id => {
              const meta = planMetaOf(id)
              if (!meta) return null
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPlanId(id)}
                  className="card"
                  style={{
                    textAlign: 'start',
                    margin: 0,
                    padding: '12px 14px',
                    cursor: 'pointer',
                    border: planId === id ? '1.5px solid var(--acc)' : '1px solid transparent',
                    background: planId === id ? 'color-mix(in srgb, var(--acc) 12%, transparent)' : undefined,
                  }}
                >
                  <div className="row between">
                    <b>{meta.title}</b>
                    {planId === id && <Icon name="check" />}
                  </div>
                  <div className="small dim" style={{ marginTop: 4 }}>{meta.sub}</div>
                </button>
              )
            })}
          </>
        )}
      </div>

      <div className="row" style={{ gap: 8, marginTop: 14 }}>
        {step > 0 && (
          <Button variant="ghost" onClick={() => setStep(s => s - 1)} style={{ flex: 1 }}>
            {t('Back')}
          </Button>
        )}
        {step < 3 ? (
          <Button variant="primary" onClick={() => setStep(s => s + 1)} style={{ flex: 2 }}>
            {t('Continue')}
          </Button>
        ) : (
          <Button variant="primary" icon="check" onClick={finish} style={{ flex: 2 }}>
            {t('Finish setup')}
          </Button>
        )}
      </div>
    </div>
  )
}

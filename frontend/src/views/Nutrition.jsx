// Nutrition, Barcode Scanner, Offline Turkish Cuisine Catalog, Adaptive TDEE,
// Workout-Aware Macro Cycling, Hydration, Supplements & Intermittent Fasting View (Faz 1 & 2).
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t, getLang, baseLang, useLang } from '../lib/i18n.js'
import { todayISO, fmtDate, fmtNum } from '../lib/format.js'
import {
  FOOD_CATEGORIES,
  MEAL_KINDS,
  DEFAULT_SUPPLEMENTS,
  FASTING_PROTOCOLS,
  COOKING_CONVERSIONS,
  HOUSEHOLD_MEASURES,
  convertRawCookedGrams,
  searchFoods,
  lookupFoodByBarcode,
  scaleFoodMacros,
  logMealItem,
  removeMealItem,
  dayNutritionOf,
  saveCustomFood,
  logHydration,
  hydrationOf,
  toggleSupplement,
  supplementsOf,
  startFast,
  endFast,
  activeFastOf,
  copyMealFromDate,
  mealTemplatesOf,
  saveMealTemplate,
  applyMealTemplate,
  scheduleNutritionNotification,
  cancelNutritionNotification,
  exportNutritionCSV,
  logQuickMacros,
  recipesOf,
  saveRecipe,
  deleteRecipe,
  logRecipeServing,
  frequentFoodsOf,
} from '../lib/nutrition.js'
import {
  computeWeightEMA,
  estimateAdaptiveTDEE,
  computeDailyMacroTargets,
  resolveNutritionProfile,
} from '../lib/adaptive-tdee.js'
import { computeReadiness } from '../lib/readiness.js'
import { scanCode, importCodeFromImage, webScanner, MODULE_MISSING } from '../lib/scan.js'
import CameraScan from '../components/CameraScan.jsx'
import LineChart from '../components/LineChart.jsx'
import { Button, Segmented } from '../components/ui.jsx'
import CardHead from '../components/CardHead.jsx'
import Icon from '../components/Icon.jsx'

const shiftDate = (iso, delta) => {
  const [y, m, d] = String(iso).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10)
}

const pctOf = (val, target) => (!target || target <= 0 ? 0 : Math.min(100, Math.round(((Number(val) || 0) / target) * 100)))

const mealLabel = id => {
  if (id === 'breakfast') return t('Breakfast')
  if (id === 'lunch') return t('Lunch')
  if (id === 'dinner') return t('Dinner')
  return t('Snacks / Pre & Post Workout')
}

const categoryLabel = id => {
  if (id === 'all') return t('All')
  if (id === 'meat') return t('Meat, poultry & fish')
  if (id === 'dairy') return t('Eggs & dairy')
  if (id === 'grain') return t('Grains & carbs')
  if (id === 'dish') return t('Dishes & legumes')
  if (id === 'fat') return t('Nuts & healthy fats')
  if (id === 'fruit') return t('Fruits')
  return t('Sports supplements')
}

const supplementLabel = (id, fallback) => {
  if (id === 'creatine') return t('Creatine monohydrate')
  if (id === 'caffeine') return t('Pre-workout caffeine')
  if (id === 'omega3') return t('Omega-3 (EPA/DHA)')
  if (id === 'vitaminD') return t('Vitamin D3 + K2')
  if (id === 'magnesium') return t('Magnesium bisglycinate')
  if (id === 'whey') return t('Whey protein shake')
  return fallback
}

const tdeeSourceLabel = src => {
  if (src === 'adaptive') return t('Adaptive')
  if (src === 'blended') return t('Blended')
  return t('Static BMR')
}

const loadTierLabel = tier => {
  if (tier === 'high') return t('High load')
  if (tier === 'moderate') return t('Moderate load')
  if (tier === 'light') return t('Light load')
  return t('Rest day')
}

const readinessStatusLabel = status => {
  if (status === 'prime') return t('Prime')
  if (status === 'good') return t('Good')
  if (status === 'moderate') return t('Moderate')
  return t('Low')
}

const foodDisplayName = (f, isTr) => {
  if (!f) return ''
  if (isTr || f.src === 'custom' || f.src === 'off') return f.name
  return f.nameEn || f.name
}

const foodServingText = (f, isTr) => {
  if (!f) return '100 g'
  if (isTr || f.src === 'custom' || f.src === 'off') return f.servingLabel || `${f.servingG || 100} g`
  return `${f.servingG || 100} g`
}

function MacroBar({ label, val, target, unit = 'g', color = 'var(--green)' }) {
  const pct = pctOf(val, target)
  return (
    <div style={{ flex: '1 1 110px', minWidth: 105 }}>
      <div className="row between small" style={{ marginBottom: 4 }}>
        <span className="muted">{label}</span>
        <span><b>{fmtNum(Math.round(val || 0))}</b> / {fmtNum(Math.round(target || 0))}{unit}</span>
      </div>
      <div style={{ height: 7, borderRadius: 4, background: 'var(--bg-3, rgba(128,128,128,0.18))', overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 4, transition: 'width 0.2s ease' }} />
      </div>
    </div>
  )
}

const measureLabel = id => {
  if (id === 'tbsp') return t('1 tbsp')
  if (id === 'tea_glass') return t('1 tea glass')
  if (id === 'water_glass') return t('1 glass')
  if (id === 'bowl') return t('1 bowl')
  if (id === 'slice') return t('1 slice')
  return t('1 piece')
}

const cookingKindLabel = id => {
  if (id === 'rice') return t('Rice')
  if (id === 'bulgur') return t('Bulgur')
  if (id === 'pasta') return t('Pasta')
  if (id === 'oats') return t('Oats')
  if (id === 'legumes') return t('Legumes')
  if (id === 'chicken') return t('Chicken / Meat')
  return t('Fish')
}

function FoodAddSheet({ isoDate, initialMeal = 'breakfast', initialFood = null, close }) {
  useLang()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const toast = useUI(s => s.toast)
  const isTr = baseLang(getLang()) === 'tr'

  const [mealKind, setMealKind] = useState(initialMeal)
  const [sheetTab, setSheetTab] = useState('search') // 'search' | 'quick' | 'recipes' | 'custom'
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [selected, setSelected] = useState(initialFood)
  const [grams, setGrams] = useState(initialFood?.servingG || 100)
  const [cookConvKind, setCookConvKind] = useState('')
  const [barcodeInput, setBarcodeInput] = useState('')
  const [lookingUp, setLookingUp] = useState(false)
  const [scanningCam, setScanningCam] = useState(false)
  const [quickForm, setQuickForm] = useState({ name: '', kcal: 400, protein: 30, carbs: 40, fat: 12 })
  const [recipeName, setRecipeName] = useState('')
  const [recipeServings, setRecipeServings] = useState(4)
  const [recipeIngredients, setRecipeIngredients] = useState([])
  const [recipeSearch, setRecipeSearch] = useState('')
  const [customForm, setCustomForm] = useState({
    name: '',
    brand: '',
    barcode: '',
    kcal100: 150,
    protein100: 10,
    carbs100: 15,
    fat100: 5,
    servingG: 100,
  })

  const results = useMemo(() => searchFoods(query, S, { category, limit: 25 }), [query, S, category])
  const frequent = useMemo(() => frequentFoodsOf(S, 10), [S.nutritionDays, S.customFoods])
  const recipes = useMemo(() => recipesOf(S), [S.nutritionProfile])
  const recipeHits = useMemo(() => (recipeSearch.trim() ? searchFoods(recipeSearch, S, { limit: 8 }) : []), [recipeSearch, S])

  useEffect(() => {
    if (selected) {
      setGrams(selected.servingG || 100)
      setCookConvKind('')
    }
  }, [selected])

  const handleBarcodeCode = async codeStr => {
    const clean = String(codeStr || '').trim()
    if (!clean) return
    setScanningCam(false)
    setLookingUp(true)
    try {
      const found = await lookupFoodByBarcode(clean, useStore.getState().S)
      if (found) {
        if (found.src === 'off') {
          update(s => { saveCustomFood(s, found) })
        }
        setSelected(found)
        setSheetTab('search')
        setGrams(found.servingG || 100)
        toast(foodDisplayName(found, isTr))
      } else {
        setSheetTab('custom')
        setCustomForm(f => ({ ...f, barcode: clean, name: `${t('Food')} (${clean})` }))
      }
    } finally {
      setLookingUp(false)
    }
  }

  const startCameraScan = async () => {
    if (await webScanner()) {
      setScanningCam(true)
      return
    }
    try {
      const res = await scanCode()
      if (res?.value) await handleBarcodeCode(res.value)
    } catch (e) {
      if (e?.message === MODULE_MISSING) setScanningCam(true)
    }
  }

  const handlePhotoFile = async ev => {
    const file = ev.target.files?.[0]
    ev.target.value = ''
    if (!file) return
    try {
      const res = await importCodeFromImage(file)
      if (res?.value) await handleBarcodeCode(res.value)
    } catch {
      /* ignore */
    }
  }

  const addSelectedToMeal = () => {
    if (!selected) return
    const tdeeTargets = computeDailyMacroTargets(S, { date: isoDate })
    const displayName = foodDisplayName(selected, isTr)
    update(s => {
      logMealItem(s, isoDate, mealKind, {
        ...selected,
        name: displayName,
        grams: Number(grams) || selected.servingG || 100,
        target: {
          kcal: tdeeTargets.kcal,
          protein: tdeeTargets.protein,
          carbs: tdeeTargets.carbs,
          fat: tdeeTargets.fat,
        },
      })
    })
    close()
  }

  const saveAndLogCustom = () => {
    if (!customForm.name.trim()) return
    let saved = null
    const tdeeTargets = computeDailyMacroTargets(S, { date: isoDate })
    update(s => {
      saved = saveCustomFood(s, customForm)
      if (saved) {
        logMealItem(s, isoDate, mealKind, {
          ...saved,
          grams: Number(customForm.servingG) || 100,
          target: {
            kcal: tdeeTargets.kcal,
            protein: tdeeTargets.protein,
            carbs: tdeeTargets.carbs,
            fat: tdeeTargets.fat,
          },
        })
      }
    })
    close()
  }

  if (scanningCam) {
    return (
      <div>
        <h3 style={{ marginBottom: 8 }}>{t('Barcode scanner')}</h3>
        <CameraScan
          importPhoto={true}
          onFound={res => handleBarcodeCode(res?.value)}
          onCancel={() => setScanningCam(false)}
        />
      </div>
    )
  }

  const logQuickNow = () => {
    update(s => {
      logQuickMacros(s, isoDate, mealKind, {
        name: quickForm.name.trim() || t('Quick add'),
        kcal: Number(quickForm.kcal) || 0,
        protein: Number(quickForm.protein) || 0,
        carbs: Number(quickForm.carbs) || 0,
        fat: Number(quickForm.fat) || 0,
      })
    })
    close()
  }

  const saveNewRecipe = () => {
    if (!recipeName.trim() || !recipeIngredients.length) return
    update(s => {
      saveRecipe(s, {
        name: recipeName.trim(),
        servings: Math.max(1, Number(recipeServings) || 1),
        ingredients: recipeIngredients,
      })
    })
    setRecipeName('')
    setRecipeIngredients([])
    toast(t('Recipe saved'))
  }

  return (
    <div className="nutr-sheet">
      <div className="row between" style={{ marginBottom: 10, gap: 6, flexWrap: 'wrap' }}>
        <h3 style={{ margin: 0 }}>{t('Nutrition')}</h3>
        <div className="row" style={{ gap: 4 }}>
          {[
            { id: 'search', label: t('Search') },
            { id: 'quick', label: t('Quick add') },
            { id: 'recipes', label: t('Recipes') },
            { id: 'custom', label: t('+ Custom food') },
          ].map(tb => (
            <button
              key={tb.id}
              type="button"
              className={'chip' + (sheetTab === tb.id ? ' on' : '')}
              onClick={() => { setSheetTab(tb.id); if (tb.id !== 'search') setSelected(null) }}
            >
              {tb.label}
            </button>
          ))}
        </div>
      </div>

      {/* Meal Selector */}
      <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
        {MEAL_KINDS.map(m => (
          <button
            key={m.id}
            type="button"
            className={'chip' + (mealKind === m.id ? ' on' : '')}
            onClick={() => setMealKind(m.id)}
          >
            {mealLabel(m.id)}
          </button>
        ))}
      </div>

      {/* Barcode Scanner & Manual Input Bar */}
      {sheetTab === 'search' && (
        <div className="row" style={{ gap: 6, marginBottom: 12 }}>
          <Button size="sm" variant="tinted" icon="qr" onClick={startCameraScan} disabled={lookingUp}>
            {t('Scan barcode')}
          </Button>
          <label className="chip" style={{ cursor: 'pointer' }}>
            <Icon name="image" /> {t('Photo')}
            <input type="file" accept="image/*" hidden onChange={handlePhotoFile} />
          </label>
          <input
            type="text"
            className="inp"
            placeholder={t('EAN-13 (e.g. 8690526014211)')}
            value={barcodeInput}
            onChange={e => setBarcodeInput(e.target.value)}
            style={{ flex: 1, minWidth: 120 }}
          />
          <Button size="sm" onClick={() => handleBarcodeCode(barcodeInput)} disabled={!barcodeInput.trim() || lookingUp}>
            {lookingUp ? '…' : t('Lookup')}
          </Button>
        </div>
      )}

      {sheetTab === 'quick' ? (
        <div className="card" style={{ padding: 12, display: 'grid', gap: 8 }}>
          <div className="small muted">{t('Log calories & macros directly')}</div>
          <input
            type="text"
            className="inp"
            placeholder={t('Meal note (optional)')}
            value={quickForm.name}
            onChange={e => setQuickForm(f => ({ ...f, name: e.target.value }))}
          />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            <div>
              <div className="small dim">kcal</div>
              <input type="number" className="inp" value={quickForm.kcal}
                onChange={e => setQuickForm(f => ({ ...f, kcal: Number(e.target.value) }))} />
            </div>
            <div>
              <div className="small dim">{t('Protein')} (g)</div>
              <input type="number" className="inp" value={quickForm.protein}
                onChange={e => setQuickForm(f => ({ ...f, protein: Number(e.target.value) }))} />
            </div>
            <div>
              <div className="small dim">{t('Carbs')} (g)</div>
              <input type="number" className="inp" value={quickForm.carbs}
                onChange={e => setQuickForm(f => ({ ...f, carbs: Number(e.target.value) }))} />
            </div>
            <div>
              <div className="small dim">{t('Fat')} (g)</div>
              <input type="number" className="inp" value={quickForm.fat}
                onChange={e => setQuickForm(f => ({ ...f, fat: Number(e.target.value) }))} />
            </div>
          </div>
          <Button variant="primary" icon="plus" onClick={logQuickNow}>{t('Log')}</Button>
        </div>
      ) : sheetTab === 'recipes' ? (
        <div style={{ display: 'grid', gap: 10 }}>
          {recipes.length > 0 && (
            <div style={{ display: 'grid', gap: 6 }}>
              {recipes.map(rcp => (
                <div key={rcp.id} className="card" style={{ padding: '10px 12px', margin: 0 }}>
                  <div className="row between" style={{ gap: 6 }}>
                    <div>
                      <b>{rcp.name}</b>
                      <div className="small dim">
                        {rcp.perServing?.kcal} kcal · P {rcp.perServing?.protein}g · C {rcp.perServing?.carbs}g · F {rcp.perServing?.fat}g ({rcp.servings} {t('servings')})
                      </div>
                    </div>
                    <div className="row" style={{ gap: 4 }}>
                      <Button size="sm" variant="tinted" onClick={() => { update(s => { logRecipeServing(s, isoDate, mealKind, rcp.id, 1) }); close() }}>
                        +1
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => { update(s => { logRecipeServing(s, isoDate, mealKind, rcp.id, 0.5) }); close() }}>
                        +½
                      </Button>
                      <button type="button" className="iconbtn" aria-label={t('Remove')} onClick={() => update(s => { deleteRecipe(s, rcp.id) })}>
                        <Icon name="trash" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="card" style={{ padding: 12, margin: 0, display: 'grid', gap: 8 }}>
            <div className="small muted">{t('Create home recipe')}</div>
            <div className="row" style={{ gap: 6 }}>
              <input
                type="text"
                className="inp"
                placeholder={t('Recipe name')}
                value={recipeName}
                onChange={e => setRecipeName(e.target.value)}
                style={{ flex: 2 }}
              />
              <input
                type="number"
                className="inp"
                min={1}
                max={20}
                value={recipeServings}
                onChange={e => setRecipeServings(Number(e.target.value))}
                style={{ width: 72 }}
                title={t('Servings')}
              />
            </div>
            <input
              type="search"
              className="inp"
              placeholder={t('Add ingredient…')}
              value={recipeSearch}
              onChange={e => setRecipeSearch(e.target.value)}
            />
            {recipeHits.length > 0 && (
              <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                {recipeHits.map(f => (
                  <button
                    key={f.id}
                    type="button"
                    className="chip"
                    onClick={() => {
                      setRecipeIngredients(list => [...list, { food: f, name: foodDisplayName(f, isTr), grams: f.servingG || 100 }])
                      setRecipeSearch('')
                    }}
                  >
                    + {foodDisplayName(f, isTr)} ({f.servingG || 100}g)
                  </button>
                ))}
              </div>
            )}
            {recipeIngredients.length > 0 && (
              <div style={{ display: 'grid', gap: 4 }}>
                {recipeIngredients.map((ing, idx) => (
                  <div key={idx} className="row between small">
                    <span>{ing.name}</span>
                    <div className="row" style={{ gap: 4, alignItems: 'center' }}>
                      <input
                        type="number"
                        className="inp"
                        style={{ width: 70, padding: '2px 6px' }}
                        value={ing.grams}
                        onChange={e => setRecipeIngredients(list => list.map((x, j) => (j === idx ? { ...x, grams: Number(e.target.value) || 0 } : x)))}
                      />
                      <span className="dim">g</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
            <Button variant="primary" size="sm" disabled={!recipeName.trim() || !recipeIngredients.length} onClick={saveNewRecipe}>
              {t('Save recipe')}
            </Button>
          </div>
        </div>
      ) : sheetTab === 'custom' ? (
        <div className="card" style={{ padding: 12 }}>
          <div className="small muted" style={{ marginBottom: 8 }}>{t('Create custom food (per 100 g)')}</div>
          <div style={{ display: 'grid', gap: 8 }}>
            <input
              type="text"
              className="inp"
              placeholder={t('Food name')}
              value={customForm.name}
              onChange={e => setCustomForm(f => ({ ...f, name: e.target.value }))}
            />
            <div className="row" style={{ gap: 8 }}>
              <input
                type="text"
                className="inp"
                placeholder={t('Brand (optional)')}
                value={customForm.brand}
                onChange={e => setCustomForm(f => ({ ...f, brand: e.target.value }))}
                style={{ flex: 1 }}
              />
              <input
                type="text"
                className="inp"
                placeholder={t('Barcode (optional)')}
                value={customForm.barcode}
                onChange={e => setCustomForm(f => ({ ...f, barcode: e.target.value }))}
                style={{ flex: 1 }}
              />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
              <div>
                <div className="small dim">{t('kcal/100g')}</div>
                <input type="number" className="inp" value={customForm.kcal100}
                  onChange={e => setCustomForm(f => ({ ...f, kcal100: Number(e.target.value) }))} />
              </div>
              <div>
                <div className="small dim">{t('Protein')} (g)</div>
                <input type="number" className="inp" value={customForm.protein100}
                  onChange={e => setCustomForm(f => ({ ...f, protein100: Number(e.target.value) }))} />
              </div>
              <div>
                <div className="small dim">{t('Carbs')} (g)</div>
                <input type="number" className="inp" value={customForm.carbs100}
                  onChange={e => setCustomForm(f => ({ ...f, carbs100: Number(e.target.value) }))} />
              </div>
              <div>
                <div className="small dim">{t('Fat')} (g)</div>
                <input type="number" className="inp" value={customForm.fat100}
                  onChange={e => setCustomForm(f => ({ ...f, fat100: Number(e.target.value) }))} />
              </div>
            </div>
            <div className="row between" style={{ marginTop: 6 }}>
              <span>{t('Portion (g)')}:</span>
              <input type="number" className="inp" style={{ width: 90 }} value={customForm.servingG}
                onChange={e => setCustomForm(f => ({ ...f, servingG: Number(e.target.value) }))} />
            </div>
            <Button variant="primary" onClick={saveAndLogCustom}>{t('Save')}</Button>
          </div>
        </div>
      ) : selected ? (
        <div className="card" style={{ padding: 12 }}>
          <div className="row between" style={{ marginBottom: 8 }}>
            <div>
              <b>{foodDisplayName(selected, isTr)}</b>
              {selected.brand && <span className="small dim"> · {selected.brand}</span>}
              <div className="small dim">{foodServingText(selected, isTr)}</div>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setSelected(null)}>{t('Change')}</Button>
          </div>

          <div className="row" style={{ gap: 8, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
            <span>{t('Grams')}:</span>
            <input
              type="number"
              className="inp"
              value={grams}
              min={1}
              max={2000}
              onChange={e => setGrams(Number(e.target.value))}
              style={{ width: 95 }}
            />
            {[50, 100, selected.servingG || 150, 200].filter((v, i, a) => a.indexOf(v) === i).map(g => (
              <button key={g} type="button" className={'chip' + (Number(grams) === g ? ' on' : '')} onClick={() => setGrams(g)}>
                {g}g
              </button>
            ))}
          </div>

          {/* Turkish household measure shortcuts */}
          <div className="row" style={{ gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
            {HOUSEHOLD_MEASURES.map(hm => (
              <button key={hm.id} type="button" className="chip" style={{ fontSize: 11 }} onClick={() => setGrams(hm.grams)}>
                {measureLabel(hm.id)} ({hm.grams}g)
              </button>
            ))}
          </div>

          {/* Raw <-> Cooked converter */}
          <div className="row" style={{ gap: 4, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
            <span className="small dim">{t('Raw / cooked')}:</span>
            <select
              className="inp"
              value={cookConvKind}
              onChange={e => setCookConvKind(e.target.value)}
              style={{ width: 'auto', padding: '3px 6px', fontSize: 12 }}
            >
              <option value="">{t('None')}</option>
              {COOKING_CONVERSIONS.map(c => (
                <option key={c.id} value={c.id}>{cookingKindLabel(c.id)} (×{c.factor})</option>
              ))}
            </select>
            {cookConvKind && (
              <>
                <button type="button" className="chip" style={{ fontSize: 11 }}
                  onClick={() => setGrams(convertRawCookedGrams(grams, cookConvKind, 'cookedToRaw'))}>
                  {t('Cooked → Raw')}
                </button>
                <button type="button" className="chip" style={{ fontSize: 11 }}
                  onClick={() => setGrams(convertRawCookedGrams(grams, cookConvKind, 'rawToCooked'))}>
                  {t('Raw → Cooked')}
                </button>
              </>
            )}
          </div>

          {(() => {
            const sc = scaleFoodMacros(selected, grams)
            return (
              <div className="row between small" style={{ padding: '8px 10px', borderRadius: 8, background: 'var(--bg-2, rgba(128,128,128,0.1))', marginBottom: 12, flexWrap: 'wrap', gap: 6 }}>
                <span><b>{sc.kcal}</b> kcal</span>
                <span>{t('Protein')}: <b>{sc.protein}g</b></span>
                <span>{t('Carbs')}: <b>{sc.carbs}g</b></span>
                <span>{t('Fat')}: <b>{sc.fat}g</b></span>
                {sc.fiber > 0 && <span className="dim">{t('Fiber')}: {sc.fiber}g</span>}
                {sc.sodiumMg > 0 && <span className="dim">{t('Sodium')}: {sc.sodiumMg}mg</span>}
              </div>
            )
          })()}

          <Button variant="primary" icon="plus" onClick={addSelectedToMeal}>
            {t('Log')} ({grams} g)
          </Button>
        </div>
      ) : (
        <>
          <input
            type="search"
            className="inp"
            placeholder={t('Search foods, brands or barcodes…')}
            value={query}
            onChange={e => setQuery(e.target.value)}
            style={{ width: '100%', marginBottom: 8 }}
          />
          {!query.trim() && category === 'all' && frequent.length > 0 && (
            <div style={{ marginBottom: 8 }}>
              <div className="small dim" style={{ marginBottom: 4 }}>{t('Frequently logged')}</div>
              <div className="row" style={{ gap: 4, overflowX: 'auto', paddingBottom: 4 }}>
                {frequent.map(f => (
                  <button key={f.id} type="button" className="chip" onClick={() => setSelected(f)}>
                    {foodDisplayName(f, isTr)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="row" style={{ gap: 4, overflowX: 'auto', paddingBottom: 6, marginBottom: 8 }}>
            {FOOD_CATEGORIES.map(c => (
              <button
                key={c.id}
                type="button"
                className={'chip' + (category === c.id ? ' on' : '')}
                onClick={() => setCategory(c.id)}
              >
                {categoryLabel(c.id)}
              </button>
            ))}
          </div>
          <div style={{ maxHeight: 280, overflowY: 'auto', display: 'grid', gap: 6 }}>
            {results.map(f => (
              <button
                key={f.id}
                type="button"
                className="card"
                onClick={() => setSelected(f)}
                style={{ textAlign: 'left', padding: '10px 12px', margin: 0, cursor: 'pointer' }}
              >
                <div className="row between">
                  <b>{foodDisplayName(f, isTr)}</b>
                  <span className="small"><b>{f.kcal100}</b> {t('kcal/100g')}</span>
                </div>
                <div className="small dim" style={{ marginTop: 2 }}>
                  {t('Protein')} {f.protein100}g · {t('Carbs')} {f.carbs100}g · {t('Fat')} {f.fat100}g · {t('Default')}: {foodServingText(f, isTr)}
                </div>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

export default function Nutrition() {
  useLang()
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const openSheet = useUI(s => s.openSheet)

  const [date, setDate] = useState(() => todayISO())
  const [showProfileEdit, setShowProfileEdit] = useState(false)
  const [vitals, setVitals] = useState(null)
  const isTr = baseLang(getLang()) === 'tr'

  useEffect(() => {
    let alive = true
    import('../lib/health-sync.js')
      .then(m => m.loadHealth?.())
      .then(h => { if (alive && h?.readVitals && h.vitals) setVitals(h.vitals) })
      .catch(() => {})
    return () => { alive = false }
  }, [])

  const yesterdayIso = useMemo(() => shiftDate(date, -1), [date])
  const yesterdayDay = useMemo(() => dayNutritionOf(S, yesterdayIso), [S.nutritionDays, yesterdayIso])
  const day = useMemo(() => dayNutritionOf(S, date), [S.nutritionDays, date])
  const hyd = useMemo(() => hydrationOf(S, date), [S.hydration, S.nutritionProfile, date])
  const supps = useMemo(() => supplementsOf(S, date), [S.supplements, date])
  const fast = useMemo(() => activeFastOf(S), [S.nutritionDays])

  const ema = useMemo(() => computeWeightEMA(S.bodyweight, { unit: S.unit, to: date }), [S.bodyweight, S.unit, date])
  const tdee = useMemo(() => estimateAdaptiveTDEE(S, { today: date }), [S.bodyweight, S.nutritionDays, S.nutritionProfile, S.unit, date])
  const targets = useMemo(() => computeDailyMacroTargets(S, { date, tdeeResult: tdee }), [S, date, tdee])
  const readiness = useMemo(() => computeReadiness(S, { today: date, vitals }), [S.workouts, S.dayForm, S.nutritionDays, date, vitals])
  const profile = useMemo(() => resolveNutritionProfile(S, date), [S, date])

  const [profDraft, setProfDraft] = useState(() => ({
    heightCm: profile.heightCm,
    age: profile.age,
    sex: profile.sex,
    goal: profile.goal,
    activityMultiplier: profile.activityMultiplier,
    proteinPerKg: profile.proteinPerKg,
    hideNumbers: profile.hideNumbers,
  }))

  const openAddFood = (mealKind = 'breakfast') => {
    openSheet(close => <FoodAddSheet isoDate={date} initialMeal={mealKind} close={close} />)
  }

  const isDateExcluded = (profile.excludedDates || []).includes(date)
  const toggleExcludeToday = () => {
    update(s => {
      const prev = Array.isArray(s.nutritionProfile?.excludedDates) ? s.nutritionProfile.excludedDates : []
      const next = prev.includes(date) ? prev.filter(d => d !== date) : [...prev, date].slice(-60)
      s.nutritionProfile = { ...(s.nutritionProfile || {}), excludedDates: next }
    })
  }

  const saveProfileSettings = () => {
    update(s => {
      s.nutritionProfile = {
        ...(s.nutritionProfile || {}),
        heightCm: Number(profDraft.heightCm) || 178,
        age: Math.max(18, Number(profDraft.age) || 26),
        sex: profDraft.sex || 'male',
        goal: profDraft.goal || 'maintain',
        activityMultiplier: Number(profDraft.activityMultiplier) || 1.55,
        proteinPerKg: Number(profDraft.proteinPerKg) || 2.0,
        hideNumbers: !!profDraft.hideNumbers,
      }
    })
    setShowProfileEdit(false)
  }

  const cyclingSigned = targets.cyclingDeltaKcal > 0 ? `+${targets.cyclingDeltaKcal}` : String(targets.cyclingDeltaKcal)
  const weeklyRateSigned = ema.weeklyRateKg != null ? (ema.weeklyRateKg > 0 ? `+${ema.weeklyRateKg}` : String(ema.weeklyRateKg)) : null

  return (
    <div className="page">
      <div className="row between" style={{ marginBottom: 12, alignItems: 'center' }}>
        <div className="row" style={{ gap: 8, alignItems: 'center' }}>
          <button type="button" className="iconbtn" onClick={() => nav(-1)} aria-label={t('Back')}>
            <Icon name="chevronLeft" />
          </button>
          <h2 style={{ margin: 0 }}>{t('Nutrition')}</h2>
        </div>
        <div className="row" style={{ gap: 6, alignItems: 'center' }}>
          <button type="button" className="iconbtn" onClick={() => setDate(d => shiftDate(d, -1))} aria-label={t('Previous day')}>
            <Icon name="chevronLeft" />
          </button>
          <span className="small"><b>{date === todayISO() ? t('Today') : fmtDate(date)}</b></span>
          <button type="button" className="iconbtn" onClick={() => setDate(d => shiftDate(d, 1))} aria-label={t('Next day')}>
            <Icon name="chevronRight" />
          </button>
          <button type="button" className="iconbtn" onClick={() => setShowProfileEdit(v => !v)} title={t('Adaptive TDEE & macro settings')}>
            <Icon name="slider" />
          </button>
        </div>
      </div>

      {showProfileEdit && (
        <div className="card" style={{ marginBottom: 12 }}>
          <CardHead icon="slider" tint="var(--teal)" title={t('Adaptive TDEE & macro settings')} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 10 }}>
            <div>
              <div className="small dim">{t('Height ({0})', 'cm')}</div>
              <input type="number" className="inp" value={profDraft.heightCm}
                onChange={e => setProfDraft(p => ({ ...p, heightCm: Number(e.target.value) }))} />
            </div>
            <div>
              <div className="small dim">{t('Age')}</div>
              <input type="number" className="inp" value={profDraft.age}
                onChange={e => setProfDraft(p => ({ ...p, age: Number(e.target.value) }))} />
            </div>
            <div>
              <div className="small dim">{t('Protein (g/kg)')}</div>
              <input type="number" step="0.1" className="inp" value={profDraft.proteinPerKg}
                onChange={e => setProfDraft(p => ({ ...p, proteinPerKg: Number(e.target.value) }))} />
            </div>
          </div>
          <div style={{ marginBottom: 10 }}>
            <div className="small dim" style={{ marginBottom: 4 }}>{t('Goal')}</div>
            <Segmented
              value={profDraft.goal}
              onChange={v => setProfDraft(p => ({ ...p, goal: v }))}
              options={[
                { value: 'cut', label: t('Cut (-500)') },
                { value: 'maintain', label: t('Maintain') },
                { value: 'bulk', label: t('Bulk (+300)') },
              ]}
            />
          </div>
          <label className="row between small" style={{ marginBottom: 8, cursor: 'pointer' }}>
            <span>{t('Hide calorie numbers (Focus mode)')}</span>
            <input type="checkbox" checked={!!profDraft.hideNumbers}
              onChange={e => setProfDraft(p => ({ ...p, hideNumbers: e.target.checked }))} />
          </label>
          <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <Button variant="primary" size="sm" onClick={saveProfileSettings}>{t('Save')}</Button>
            <Button variant="ghost" size="sm" onClick={toggleExcludeToday}>
              {isDateExcluded ? t('Include day in TDEE') : t('Exclude day from TDEE')}
            </Button>
          </div>
        </div>
      )}

      {/* Adaptive TDEE, Macro Cycling & Readiness Banner */}
      <div className="card">
        <CardHead
          icon="flame"
          tint="var(--green)"
          eyebrow={targets.hideNumbers
            ? `${t('Load')}: ${loadTierLabel(targets.trainingLoad.tier)} · ${t('Focus mode')}`
            : t('TDEE: {0} kcal ({1}) · Load: {2}', fmtNum(tdee.tdee), tdeeSourceLabel(tdee.source), loadTierLabel(targets.trainingLoad.tier))}
          title={targets.hideNumbers
            ? t('{0}% of daily energy target', pctOf(day.kcal, targets.kcal))
            : `${fmtNum(day.kcal)} / ${fmtNum(targets.kcal)} kcal`}
          action={
            <Button size="sm" variant="primary" icon="plus" onClick={() => openAddFood('breakfast')}>
              {t('Log')}
            </Button>
          }
        />

        {targets.safetyWarning && (
          <div className="small" style={{ color: 'var(--orange)', marginTop: 6 }}>
            {t(...targets.safetyWarning)}
          </div>
        )}

        <div className="row" style={{ gap: 12, flexWrap: 'wrap', marginTop: 8 }}>
          <MacroBar label={t('Protein')} val={day.protein} target={targets.protein} color="var(--green)" />
          <MacroBar label={t('Carbs')} val={day.carbs} target={targets.carbs} color="var(--orange)" />
          <MacroBar label={t('Fat')} val={day.fat} target={targets.fat} color="var(--yellow)" />
        </div>

        <div className="row between small dim" style={{ marginTop: 8, flexWrap: 'wrap', gap: 8 }}>
          <span>{t('Fiber')}: <b>{day.fiber}g</b> / 30g</span>
          <span style={day.sodiumMg > 3000 ? { color: 'var(--orange)' } : undefined}>
            {t('Sodium')}: <b>{fmtNum(day.sodiumMg)} mg</b>{day.sodiumMg > 3000 ? ` · ${t('High sodium (water retention)')}` : ''}
          </span>
        </div>

        <div className="row between small dim" style={{ marginTop: 10, flexWrap: 'wrap', gap: 8 }}>
          <span>
            {t('EMA weight')}: <b>{ema.latestEmaKg ? `${ema.latestEmaKg} kg` : '–'}</b>
            {weeklyRateSigned != null ? ` (${t('{0} kg/wk', weeklyRateSigned)})` : ''}
          </span>
          <span>
            {t('Readiness')}: <b>{readiness.score}/100</b> ({readinessStatusLabel(readiness.status)})
          </span>
          {targets.cyclingDeltaKcal !== 0 && (
            <span style={{ color: 'var(--teal)' }}>
              {t('Macro cycling: {0} kcal ({1} sets)', cyclingSigned, targets.trainingLoad.sets)}
            </span>
          )}
        </div>
      </div>

      {/* Meals Section */}
      {MEAL_KINDS.map(m => {
        const mealEntry = day.meals.find(x => x.kind === m.id)
        const items = mealEntry?.items || []
        const yestEntry = yesterdayDay.meals.find(x => x.kind === m.id)
        const hasYesterday = (yestEntry?.items?.length || 0) > 0
        const templates = mealTemplatesOf(S, m.id)
        const mealKcal = items.reduce((s, it) => s + (Number(it.kcal) || 0), 0)
        const mealProt = items.reduce((s, it) => s + (Number(it.protein) || 0), 0)

        return (
          <div key={m.id} className="card">
            <CardHead
              icon={m.icon}
              tint="var(--orange)"
              title={mealLabel(m.id)}
              sub={items.length ? t('{0} kcal · {1}g protein', Math.round(mealKcal), Math.round(mealProt)) : t('No items logged')}
              action={
                <div className="row" style={{ gap: 6 }}>
                  {hasYesterday && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        update(s => { copyMealFromDate(s, yesterdayIso, date, m.id) })
                        useUI.getState().toast(t('Copied from yesterday'))
                      }}
                    >
                      {t('Yesterday')}
                    </Button>
                  )}
                  {items.length > 0 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        update(s => { saveMealTemplate(s, { name: `${mealLabel(m.id)} (${Math.round(mealKcal)} kcal)`, mealKind: m.id, items }) })
                        useUI.getState().toast(t('Meal template saved'))
                      }}
                    >
                      {t('Save')}
                    </Button>
                  )}
                  <Button size="sm" variant="tinted" icon="plus" onClick={() => openAddFood(m.id)}>
                    {t('Add')}
                  </Button>
                </div>
              }
            />
            {templates.length > 0 && (
              <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                {templates.map(tpl => (
                  <button
                    key={tpl.id}
                    type="button"
                    className="chip"
                    onClick={() => update(s => { applyMealTemplate(s, date, tpl.id, m.id) })}
                  >
                    + {tpl.name}
                  </button>
                ))}
              </div>
            )}
            {items.length > 0 && (
              <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
                {items.map(it => (
                  <div key={it.id} className="row between small" style={{ padding: '6px 8px', borderRadius: 8, background: 'var(--bg-2, rgba(128,128,128,0.08))' }}>
                    <div>
                      <b>{it.name}</b> <span className="dim">({it.grams}g)</span>
                      <div className="dim">{t('Protein')} {it.protein}g · {t('Carbs')} {it.carbs}g · {t('Fat')} {it.fat}g</div>
                    </div>
                    <div className="row" style={{ gap: 8, alignItems: 'center' }}>
                      <b>{it.kcal} kcal</b>
                      <button
                        type="button"
                        className="iconbtn"
                        aria-label={t('Remove')}
                        onClick={() => update(s => { removeMealItem(s, date, m.id, it.id) })}
                      >
                        <Icon name="trash" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      })}

      {/* Hydration Tracker Card */}
      <div className="card">
        <CardHead
          icon="heart"
          tint="var(--blue)"
          eyebrow={`${t('Goal')}: ${fmtNum(hyd.goalMl)} ml (${hyd.pct}%)`}
          title={`${t('Hydration')} · ${fmtNum(hyd.ml)} ml`}
        />
        <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          <Button size="sm" variant="tinted" icon="plus" onClick={() => update(s => { logHydration(s, date, 250) })}>
            +250 ml
          </Button>
          <Button size="sm" variant="tinted" icon="plus" onClick={() => update(s => { logHydration(s, date, 500) })}>
            +500 ml
          </Button>
          {hyd.ml > 0 && (
            <Button size="sm" variant="ghost" onClick={() => update(s => { logHydration(s, date, -250) })}>
              -250 ml
            </Button>
          )}
        </div>
      </div>

      {/* Supplements & Creatine Streak Card */}
      <div className="card">
        <CardHead
          icon="bolt"
          tint="var(--purple)"
          eyebrow={t('Creatine streak: {0} days', supps.streakDays)}
          title={t('Daily supplements')}
          action={
            <Button
              size="sm"
              variant="ghost"
              icon="bell"
              onClick={() => {
                scheduleNutritionNotification({
                  id: 9411,
                  title: 'ProGym',
                  body: `${t('Creatine monohydrate')} · ${t('Hydration')}`,
                  delaySec: 4 * 3600,
                })
                useUI.getState().toast(t('Supplement & water reminder scheduled (in 4h)'))
              }}
            >
              {t('Remind')}
            </Button>
          }
        />
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
          {DEFAULT_SUPPLEMENTS.map(sp => {
            const done = !!supps.items?.[sp.id]?.done
            return (
              <button
                key={sp.id}
                type="button"
                className={'chip' + (done ? ' on' : '')}
                onClick={() => update(s => { toggleSupplement(s, date, sp.id) })}
              >
                {done ? '✓ ' : ''}{supplementLabel(sp.id, sp.name)} ({sp.amount}{sp.unit})
              </button>
            )
          })}
        </div>
      </div>

      {/* Intermittent Fasting Timer Card */}
      <div className="card">
        <CardHead
          icon="clock"
          tint="var(--teal)"
          eyebrow={fast ? t('{0} active ({1}%)', fast.protocol, fast.pct) : t('Intermittent fasting')}
          title={fast ? t('{0}h elapsed · {1}h left', fast.elapsedHours, fast.remainingHours) : t('Start fasting window')}
        />
        <div className="row" style={{ gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
          {!fast ? (
            FASTING_PROTOCOLS.map(fp => (
              <Button
                key={fp.id}
                size="sm"
                variant="tinted"
                onClick={() => {
                  update(s => { startFast(s, { goalHours: fp.fastHours, protocol: fp.id }) })
                  scheduleNutritionNotification({
                    id: 9412,
                    title: 'ProGym',
                    body: `${t('Intermittent fasting')} (${fp.id})`,
                    delaySec: fp.fastHours * 3600,
                  })
                }}
              >
                {t('Start {0}', fp.id)}
              </Button>
            ))
          ) : (
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                update(s => { endFast(s) })
                cancelNutritionNotification(9412)
              }}
            >
              {t('End fast')}
            </Button>
          )}
        </div>
      </div>

      {/* 14-Day Calorie & EMA Weight Trend + CSV Export Card */}
      {(() => {
        const calPoints = []
        for (let i = 13; i >= 0; i--) {
          const dIso = shiftDate(date, -i)
          const dNut = dayNutritionOf(S, dIso)
          if (dNut.kcal > 0) {
            calPoints.push({ t: new Date(dIso + 'T12:00:00').getTime(), y: dNut.kcal, d: dIso })
          }
        }
        const emaPoints = (ema.series || []).slice(-14).map(p => ({
          t: new Date(p.d + 'T12:00:00').getTime(),
          y: p.emaKg,
          d: p.d,
        }))
        const downloadCsv = () => {
          const csv = exportNutritionCSV(S)
          const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
          const url = URL.createObjectURL(blob)
          const a = document.createElement('a')
          a.href = url
          a.download = `progym-nutrition-${date}.csv`
          a.click()
          setTimeout(() => URL.revokeObjectURL(url), 2000)
        }
        return (
          <div className="card">
            <CardHead
              icon="chart"
              tint="var(--green)"
              eyebrow={`TDEE: ${fmtNum(tdee.tdee)} kcal`}
              title={t('14-Day Calorie & EMA Weight Trend')}
              action={
                <Button size="sm" variant="tinted" icon="download" onClick={downloadCsv}>
                  CSV
                </Button>
              }
            />
            {calPoints.length >= 2 && (
              <div className="chart" style={{ marginTop: 8 }}>
                <LineChart points={calPoints} h={120} unit="kcal" goal={targets.kcal} />
              </div>
            )}
            {emaPoints.length >= 2 && (
              <div className="chart" style={{ marginTop: 10 }}>
                <div className="small dim" style={{ marginBottom: 4 }}>{t('EMA weight')} (kg)</div>
                <LineChart points={emaPoints} h={110} unit="kg" />
              </div>
            )}
          </div>
        )
      })()}
    </div>
  )
}

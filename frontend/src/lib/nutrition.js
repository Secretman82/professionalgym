// Built-in Nutrition, Barcode Lookup (Open Food Facts + Offline Turkish Cuisine Catalog),
// Hydration, Supplements & Intermittent Fasting Engine (Faz 1).
// Pure functions operating on state S (or draft s), compatible with sync-merge.js STAMPED_MAPS
// and opennutrition.summary.v1 (lib/sister-nutrition.js).

import TR_FOODS_DATA from '../data/foods-tr.json' with { type: 'json' }

export const TR_FOODS = Object.freeze(TR_FOODS_DATA)

export const FOOD_CATEGORIES = Object.freeze([
  { id: 'all', label: 'All' },
  { id: 'meat', label: 'Meat, Poultry & Fish' },
  { id: 'dairy', label: 'Eggs & Dairy' },
  { id: 'grain', label: 'Grains & Carbs' },
  { id: 'dish', label: 'Turkish Dishes & Legumes' },
  { id: 'fat', label: 'Nuts & Healthy Fats' },
  { id: 'fruit', label: 'Fruits' },
  { id: 'supplement', label: 'Sports Supplements' },
])

export const MEAL_KINDS = Object.freeze([
  { id: 'breakfast', label: 'Breakfast', icon: 'sunrise' },
  { id: 'lunch', label: 'Lunch', icon: 'sun' },
  { id: 'dinner', label: 'Dinner', icon: 'moon' },
  { id: 'snack', label: 'Snacks / Pre & Post Workout', icon: 'bolt' },
])

export const DEFAULT_SUPPLEMENTS = Object.freeze([
  { id: 'creatine', name: 'Creatine Monohydrate', amount: 5, unit: 'g', goalNote: 'Daily saturation dose' },
  { id: 'caffeine', name: 'Pre-Workout Caffeine', amount: 200, unit: 'mg', goalNote: '30-45 min pre-workout' },
  { id: 'omega3', name: 'Omega-3 (EPA/DHA)', amount: 2000, unit: 'mg', goalNote: 'With meal' },
  { id: 'vitaminD', name: 'Vitamin D3 + K2', amount: 2000, unit: 'IU', goalNote: 'Morning with fat' },
  { id: 'magnesium', name: 'Magnesium Bisglycinate', amount: 300, unit: 'mg', goalNote: 'Evening recovery' },
  { id: 'whey', name: 'Whey Protein Shake', amount: 30, unit: 'g', goalNote: 'Post-workout / protein top-up' },
])

export const FASTING_PROTOCOLS = Object.freeze([
  { id: '16:8', label: '16:8 Leangains', fastHours: 16, feedHours: 8 },
  { id: '18:6', label: '18:6 Standard', fastHours: 18, feedHours: 6 },
  { id: '20:4', label: '20:4 Warrior', fastHours: 20, feedHours: 4 },
  { id: '14:10', label: '14:10 Circadian', fastHours: 14, feedHours: 10 },
])

// Raw <-> Cooked weight conversion factors (cookedGrams = rawGrams * factor)
export const COOKING_CONVERSIONS = Object.freeze([
  { id: 'rice', label: 'Rice', factor: 2.8 },
  { id: 'bulgur', label: 'Bulgur', factor: 2.5 },
  { id: 'pasta', label: 'Pasta', factor: 2.3 },
  { id: 'oats', label: 'Oats', factor: 2.6 },
  { id: 'legumes', label: 'Lentils / Beans', factor: 2.4 },
  { id: 'chicken', label: 'Chicken / Meat', factor: 0.72 },
  { id: 'fish', label: 'Fish', factor: 0.78 },
])

// Turkish household measurement shortcuts (grams/ml equivalent)
export const HOUSEHOLD_MEASURES = Object.freeze([
  { id: 'tbsp', label: '1 tbsp', grams: 15 },
  { id: 'tea_glass', label: '1 tea glass', grams: 100 },
  { id: 'water_glass', label: '1 glass', grams: 200 },
  { id: 'bowl', label: '1 bowl', grams: 250 },
  { id: 'slice', label: '1 slice', grams: 25 },
  { id: 'piece', label: '1 piece', grams: 55 },
])

const OFF_CACHE_KEY = 'progym_off_cache_v1'
const OFF_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000
const OFF_MIN_INTERVAL_MS = 1000
let lastOffFetchAt = 0

/** Converts grams between raw and cooked states using standard culinary hydration/shrinkage factors. */
export function convertRawCookedGrams(grams, kind = 'rice', direction = 'cookedToRaw') {
  const g = Math.max(0, Number(grams) || 0)
  const conv = COOKING_CONVERSIONS.find(c => c.id === kind)
  if (!conv || !conv.factor) return round1(g)
  return direction === 'rawToCooked' ? round1(g * conv.factor) : round1(g / conv.factor)
}

/** Validates GS1 EAN-8, UPC-A (12), or EAN-13 barcode check digit using modulo-10 weighting. */
export function isValidEanBarcode(code) {
  const s = String(code || '').replace(/\s+/g, '').trim()
  if (!/^\d{8}$|^\d{12,13}$/.test(s)) return false
  const digits = s.split('').map(Number)
  const check = digits.pop()
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    const w = (digits.length - 1 - i) % 2 === 0 ? 3 : 1
    sum += digits[i] * w
  }
  return ((10 - (sum % 10)) % 10) === check
}

function readOffCache(code, now = Date.now()) {
  try {
    if (typeof localStorage === 'undefined') return null
    const raw = JSON.parse(localStorage.getItem(OFF_CACHE_KEY) || '{}')
    const hit = raw?.[code]
    if (!hit || !hit.food || (now - Number(hit.at || 0)) > OFF_CACHE_TTL_MS) return null
    return hit.food
  } catch {
    return null
  }
}

function writeOffCache(code, food, now = Date.now()) {
  try {
    if (typeof localStorage === 'undefined' || !code || !food) return
    const raw = JSON.parse(localStorage.getItem(OFF_CACHE_KEY) || '{}')
    raw[code] = { food, at: now }
    const entries = Object.entries(raw)
      .filter(([, v]) => v && (now - Number(v.at || 0)) <= OFF_CACHE_TTL_MS)
      .sort((a, b) => (b[1].at || 0) - (a[1].at || 0))
      .slice(0, 100)
    localStorage.setItem(OFF_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)))
  } catch { /* ignore private-mode quota */ }
}

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const round1 = n => Math.round((Number(n) || 0) * 10) / 10
const round0 = n => Math.round(Number(n) || 0)
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/

/** Normalizes Turkish and Latin diacritics for fast, forgiving search ('suzme' matches 'Süzme'). */
export function normalizeTr(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/i̇/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/û/g, 'u')
    .trim()
}

/** Extracts user custom foods from S.customFoods (supports both stamped map and legacy array). */
export function customFoodsList(S) {
  const raw = S?.customFoods
  if (!raw) return []
  const list = Array.isArray(raw) ? raw : isMap(raw) ? Object.values(raw) : []
  return list.filter(f => isMap(f) && f.id && f.name && typeof f.kcal100 === 'number')
}

/** Scales a food item's per-100g macros to a specific gram portion. */
export function scaleFoodMacros(food, grams) {
  const g = Math.max(0, Number(grams) || 0)
  const ratio = g / 100
  return {
    grams: round1(g),
    kcal: round0((Number(food?.kcal100) || 0) * ratio),
    protein: round1((Number(food?.protein100) || 0) * ratio),
    carbs: round1((Number(food?.carbs100) || 0) * ratio),
    fat: round1((Number(food?.fat100) || 0) * ratio),
    fiber: round1((Number(food?.fiber100) || 0) * ratio),
    sodiumMg: round0((Number(food?.sodium100) || 0) * ratio),
  }
}

/**
 * Searches offline Turkish food catalog + user's custom foods.
 * Supports multi-token diacritic-insensitive matching across name, English name, brand, barcode, and keywords.
 */
export function searchFoods(query = '', S = null, { category = 'all', limit = 30 } = {}) {
  const custom = customFoodsList(S)
  const all = [...custom, ...TR_FOODS]
  const cat = category && category !== 'all' ? category : null
  const qNorm = normalizeTr(query)
  const tokens = qNorm ? qNorm.split(/\s+/).filter(Boolean) : []

  const scored = []
  for (let i = 0; i < all.length; i++) {
    const f = all[i]
    if (cat && f.category !== cat) continue
    if (!tokens.length) {
      scored.push({ food: f, score: f.src === 'custom' ? 20 : 10, idx: i })
      continue
    }
    const nameN = normalizeTr(f.name)
    const nameEnN = normalizeTr(f.nameEn)
    const brandN = normalizeTr(f.brand)
    const code = String(f.barcode || '')
    const kwN = Array.isArray(f.keywords) ? f.keywords.map(normalizeTr).join(' ') : ''
    const haystack = `${nameN} ${nameEnN} ${brandN} ${code} ${kwN}`

    let matchedAll = true
    let score = 0
    for (let t = 0; t < tokens.length; t++) {
      const tok = tokens[t]
      if (!haystack.includes(tok)) {
        matchedAll = false
        break
      }
      if (code && code === tok) score += 100
      else if (nameN.startsWith(tok)) score += 40
      else if (nameN.includes(tok)) score += 25
      else if (nameEnN.includes(tok)) score += 18
      else score += 10
    }
    if (matchedAll) scored.push({ food: f, score, idx: i })
  }

  scored.sort((a, b) => (b.score - a.score) || (a.idx - b.idx))
  return scored.slice(0, Math.max(1, limit)).map(x => x.food)
}

/**
 * Normalizes an Open Food Facts v2 API product payload into our canonical FoodItem schema.
 */
export function parseOpenFoodFactsProduct(barcode, product) {
  if (!product || typeof product !== 'object') return null
  const n = product.nutriments || {}
  const name = String(product.product_name_tr || product.product_name || product.generic_name || '').trim()
  const kcalRaw = n['energy-kcal_100g'] ?? n['energy-kcal'] ?? (n.energy_100g ? Number(n.energy_100g) / 4.184 : null)
  if (!name && kcalRaw == null) return null

  const kcal100 = round0(clamp(Number(kcalRaw) || 0, 0, 1000))
  const protein100 = round1(clamp(Number(n.proteins_100g ?? n.proteins) || 0, 0, 100))
  const carbs100 = round1(clamp(Number(n.carbohydrates_100g ?? n.carbohydrates) || 0, 0, 100))
  const fat100 = round1(clamp(Number(n.fat_100g ?? n.fat) || 0, 0, 100))
  const fiber100 = round1(clamp(Number(n.fiber_100g ?? n.fiber) || 0, 0, 100))
  const sodiumRawG = n.sodium_100g ?? (n.salt_100g != null ? Number(n.salt_100g) * 0.4 : null)
  const sodium100 = round0(clamp((Number(sodiumRawG) || 0) * 1000, 0, 15000))
  const servingQ = Number(product.serving_quantity)
  const servingG = Number.isFinite(servingQ) && servingQ >= 5 && servingQ <= 1000 ? round0(servingQ) : 100
  const code = String(barcode || product.code || '').trim()

  return {
    id: `off_${code || Date.now()}`,
    name: name || `Product ${code}`,
    nameEn: String(product.product_name || name || '').trim(),
    brand: String(product.brands || '').split(',')[0].trim(),
    barcode: code,
    category: 'dish',
    kcal100,
    protein100,
    carbs100,
    fat100,
    fiber100,
    sodium100,
    servingG,
    servingLabel: product.serving_size ? String(product.serving_size).trim() : `${servingG} g`,
    src: 'off',
  }
}

/**
 * Looks up a food item by EAN/UPC barcode:
 * 1. User's customFoods (S.customFoods)
 * 2. Embedded offline Turkish & Sports Nutrition catalog (TR_FOODS)
 * 3. Local 30-day TTL Open Food Facts cache
 * 4. Open Food Facts v2 API (free, zero-key, ODbL compliant with User-Agent & rate limit)
 */
export async function lookupFoodByBarcode(barcode, S = null, { fetchFn = null, now = Date.now() } = {}) {
  const code = String(barcode || '').replace(/\s+/g, '').trim()
  if (!code) return null

  // 1. Check custom foods
  const custom = customFoodsList(S)
  const hitCustom = custom.find(f => String(f.barcode || '').trim() === code)
  if (hitCustom) return hitCustom

  // 2. Check embedded Turkish food catalog
  const hitTr = TR_FOODS.find(f => String(f.barcode || '').trim() === code)
  if (hitTr) return hitTr

  // 3. Check 30-day local Open Food Facts cache (when not using injected test fetch)
  if (!fetchFn) {
    const cached = readOffCache(code, now)
    if (cached) return cached
  }

  // 4. Query Open Food Facts API v2 with respectful rate limiting & User-Agent
  let fetcher = fetchFn
  if (!fetcher) {
    if (now - lastOffFetchAt < OFF_MIN_INTERVAL_MS) return null
    lastOffFetchAt = now
    try {
      const mod = await import('./capacitor-fetch.js')
      fetcher = mod.nativeFetch
    } catch {
      fetcher = typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null
    }
  }
  if (!fetcher) return null

  const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=code,product_name,product_name_tr,generic_name,brands,serving_size,serving_quantity,nutriments&app_name=ProGym&app_version=1.5.0`
  try {
    const res = await fetcher(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'ProGym/1.5.0 (https://github.com/Secretman82/professionalgym)',
      },
    })
    if (!res || !res.ok) return null
    const data = await res.json()
    if (!data || (data.status !== 1 && data.status !== '1') || !data.product) return null
    const parsed = parseOpenFoodFactsProduct(code, data.product)
    if (parsed && !fetchFn) writeOffCache(code, parsed, now)
    return parsed
  } catch {
    return null
  }
}

/** Saves or updates a custom food item in state S.customFoods (stamped with _ts). */
export function saveCustomFood(S, food, now = Date.now()) {
  if (!S || !isMap(food)) return null
  const id = String(food.id || `cf_${now.toString(36)}`).trim()
  const entry = {
    id,
    name: String(food.name || 'Custom Food').trim().slice(0, 120),
    nameEn: String(food.nameEn || food.name || '').trim().slice(0, 120),
    brand: String(food.brand || '').trim().slice(0, 80),
    barcode: food.barcode ? String(food.barcode).trim().slice(0, 32) : '',
    category: String(food.category || 'dish'),
    kcal100: round0(clamp(Number(food.kcal100) || 0, 0, 1000)),
    protein100: round1(clamp(Number(food.protein100) || 0, 0, 100)),
    carbs100: round1(clamp(Number(food.carbs100) || 0, 0, 100)),
    fat100: round1(clamp(Number(food.fat100) || 0, 0, 100)),
    fiber100: round1(clamp(Number(food.fiber100) || 0, 0, 100)),
    servingG: round0(clamp(Number(food.servingG) || 100, 1, 2000)),
    servingLabel: String(food.servingLabel || `${round0(Number(food.servingG) || 100)} g`).slice(0, 40),
    src: food.src || 'custom',
    _ts: now,
  }
  const map = isMap(S.customFoods) ? { ...S.customFoods } : {}
  map[id] = entry
  S.customFoods = map
  return entry
}

/** Recomputes aggregated daily macros and protein-meal count (>=20g protein) for a day entry. */
export function recalculateDayTotals(dayEntry) {
  const meals = Array.isArray(dayEntry?.meals) ? dayEntry.meals : []
  let kcal = 0
  let protein = 0
  let carbs = 0
  let fat = 0
  let fiber = 0
  let sodiumMg = 0
  let proteinMeals = 0

  for (let i = 0; i < meals.length; i++) {
    const m = meals[i]
    const items = Array.isArray(m?.items) ? m.items : []
    let mealProt = 0
    for (let j = 0; j < items.length; j++) {
      const it = items[j]
      kcal += Number(it?.kcal) || 0
      protein += Number(it?.protein) || 0
      carbs += Number(it?.carbs) || 0
      fat += Number(it?.fat) || 0
      fiber += Number(it?.fiber) || 0
      sodiumMg += Number(it?.sodiumMg) || 0
      mealProt += Number(it?.protein) || 0
    }
    if (mealProt >= 20) proteinMeals++
  }

  return {
    ...dayEntry,
    meals,
    kcal: round0(kcal),
    protein: round1(protein),
    carbs: round1(carbs),
    fat: round1(fat),
    fiber: round1(fiber),
    sodiumMg: round0(sodiumMg),
    proteinMeals,
  }
}

/** Reads a day's normalized nutrition summary from S.nutritionDays[isoDate]. */
export function dayNutritionOf(S, isoDate) {
  const raw = isMap(S?.nutritionDays) ? S.nutritionDays[isoDate] : null
  if (!isMap(raw) || (!Array.isArray(raw.meals) && typeof raw.kcal !== 'number')) {
    return {
      d: isoDate,
      meals: [],
      kcal: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      fiber: 0,
      sodiumMg: 0,
      proteinMeals: 0,
      target: null,
      fasting: null,
    }
  }
  const calc = Array.isArray(raw.meals) && raw.meals.length
    ? recalculateDayTotals(raw)
    : {
        d: isoDate,
        meals: [],
        kcal: round0(raw.kcal),
        protein: round1(raw.protein),
        carbs: round1(raw.carbs),
        fat: round1(raw.fat),
        fiber: round1(raw.fiber),
        sodiumMg: round0(raw.sodiumMg),
        proteinMeals: round0(raw.proteinMeals),
      }
  return {
    d: isoDate,
    meals: calc.meals,
    kcal: calc.kcal,
    protein: calc.protein,
    carbs: calc.carbs,
    fat: calc.fat,
    fiber: calc.fiber,
    sodiumMg: calc.sodiumMg || 0,
    proteinMeals: calc.proteinMeals,
    target: isMap(raw.target) ? raw.target : null,
    fasting: isMap(raw.fasting) ? raw.fasting : null,
    ...(isMap(raw.deletedItemIds) ? { deletedItemIds: raw.deletedItemIds } : {}),
    _ts: raw._ts || 0,
  }
}

/** Logs a food item (either a FoodItem + grams or pre-scaled macro item) into a meal on isoDate. */
export function logMealItem(S, isoDate, mealKind = 'breakfast', item = {}, now = Date.now()) {
  if (!S || !ISO_RE.test(String(isoDate || ''))) return null
  const cur = dayNutritionOf(S, isoDate)
  const meals = cur.meals.map(m => ({ ...m, items: Array.isArray(m.items) ? [...m.items] : [] }))
  let meal = meals.find(m => m.kind === mealKind)
  if (!meal) {
    meal = { id: `m_${mealKind}`, kind: mealKind, at: now, items: [] }
    meals.push(meal)
  }

  const srcFood = isMap(item.food) ? item.food : item
  const grams = Math.max(1, Number(item.grams ?? srcFood.grams ?? srcFood.servingG ?? 100) || 100)
  const scaled = srcFood.kcal100 != null
    ? scaleFoodMacros(srcFood, grams)
    : {
        grams: round1(grams),
        kcal: round0(item.kcal ?? srcFood.kcal),
        protein: round1(item.protein ?? srcFood.protein),
        carbs: round1(item.carbs ?? srcFood.carbs),
        fat: round1(item.fat ?? srcFood.fat),
        fiber: round1(item.fiber ?? srcFood.fiber),
        sodiumMg: round0(item.sodiumMg ?? srcFood.sodiumMg),
      }

  const entryItem = {
    id: String(item.itemId || `it_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`),
    foodId: String(item.foodId || srcFood.id || 'custom'),
    name: String(item.name || srcFood.name || 'Food').trim().slice(0, 120),
    ...scaled,
  }
  meal.items.push(entryItem)

  const updated = recalculateDayTotals({
    ...cur,
    d: isoDate,
    meals,
    target: item.target || cur.target || null,
    _ts: now,
  })
  const map = isMap(S.nutritionDays) ? { ...S.nutritionDays } : {}
  map[isoDate] = updated
  S.nutritionDays = map
  return updated
}

/** Removes a logged food item from a meal on isoDate and records a sync tombstone for itemId. */
export function removeMealItem(S, isoDate, mealKind, itemId, now = Date.now()) {
  if (!S || !ISO_RE.test(String(isoDate || ''))) return null
  const cur = dayNutritionOf(S, isoDate)
  const meals = cur.meals
    .map(m => {
      if (mealKind && m.kind !== mealKind) return m
      return {
        ...m,
        items: (Array.isArray(m.items) ? m.items : []).filter(it => it.id !== itemId),
      }
    })
    .filter(m => m.items.length > 0)

  const deletedItemIds = { ...(isMap(cur.deletedItemIds) ? cur.deletedItemIds : {}) }
  if (itemId) deletedItemIds[String(itemId)] = now

  const updated = recalculateDayTotals({
    ...cur,
    d: isoDate,
    meals,
    deletedItemIds,
    _ts: now,
  })
  const map = isMap(S.nutritionDays) ? { ...S.nutritionDays } : {}
  map[isoDate] = updated
  S.nutritionDays = map
  return updated
}

/** Reads hydration summary for isoDate. Default daily water goal is 3000 ml (or 35 ml/kg). */
export function hydrationOf(S, isoDate) {
  const raw = isMap(S?.hydration) ? S.hydration[isoDate] : null
  const defaultGoal = Number(S?.nutritionProfile?.waterGoalMl) || 3000
  if (!isMap(raw) || typeof raw.ml !== 'number') {
    return { d: isoDate, ml: 0, goalMl: defaultGoal, pct: 0, logs: [] }
  }
  const ml = Math.max(0, round0(raw.ml))
  const goalMl = Math.max(500, round0(raw.goalMl || defaultGoal))
  return {
    d: isoDate,
    ml,
    goalMl,
    pct: clamp(round0((ml / goalMl) * 100), 0, 200),
    logs: Array.isArray(raw.logs) ? raw.logs : [],
    _ts: raw._ts || 0,
  }
}

/** Adds (or subtracts) water intake in milliliters for isoDate. */
export function logHydration(S, isoDate, mlDelta, { goalMl = null, now = Date.now() } = {}) {
  if (!S || !ISO_RE.test(String(isoDate || ''))) return null
  const cur = hydrationOf(S, isoDate)
  const delta = round0(mlDelta)
  const nextMl = Math.max(0, cur.ml + delta)
  const nextGoal = goalMl ? Math.max(500, round0(goalMl)) : cur.goalMl
  const logs = [...cur.logs]
  if (delta > 0) {
    logs.push({ id: `h_${now.toString(36)}`, ml: delta, at: now })
  }
  const entry = {
    d: isoDate,
    ml: nextMl,
    goalMl: nextGoal,
    logs: logs.slice(-30),
    _ts: now,
  }
  const map = isMap(S.hydration) ? { ...S.hydration } : {}
  map[isoDate] = entry
  S.hydration = map
  return {
    ...entry,
    pct: clamp(round0((nextMl / nextGoal) * 100), 0, 200),
  }
}

const shiftDateISO = (iso, deltaDays) => {
  const [y, m, d] = String(iso).split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays))
  return dt.toISOString().slice(0, 10)
}

/** Reads supplement status for isoDate and computes consecutive creatine streak days ending on isoDate. */
export function supplementsOf(S, isoDate) {
  const map = isMap(S?.supplements) ? S.supplements : {}
  const raw = isMap(map[isoDate]) ? map[isoDate] : null
  const items = isMap(raw?.items) ? { ...raw.items } : {}

  // Calculate creatine streak ending on isoDate (or yesterday if today not ticked yet)
  let streakDays = 0
  let cursor = isoDate
  if (ISO_RE.test(String(isoDate || ''))) {
    const todayTaken = !!map[cursor]?.items?.creatine?.done
    if (!todayTaken) cursor = shiftDateISO(isoDate, -1)
    for (let i = 0; i < 365; i++) {
      const dayEntry = map[cursor]
      if (dayEntry?.items?.creatine?.done) {
        streakDays++
        cursor = shiftDateISO(cursor, -1)
      } else {
        break
      }
    }
  }

  return {
    d: isoDate,
    items,
    streakDays,
    _ts: raw?._ts || 0,
  }
}

/** Toggles a daily supplement (e.g., 'creatine', 'caffeine', 'omega3', 'vitaminD') on isoDate. */
export function toggleSupplement(S, isoDate, suppId, { amount = null, unit = null, now = Date.now() } = {}) {
  if (!S || !ISO_RE.test(String(isoDate || '')) || !suppId) return null
  const def = DEFAULT_SUPPLEMENTS.find(s => s.id === suppId)
  const cur = supplementsOf(S, isoDate)
  const items = { ...cur.items }
  const prev = items[suppId]

  if (prev?.done) {
    delete items[suppId]
  } else {
    items[suppId] = {
      done: true,
      amount: amount ?? def?.amount ?? 1,
      unit: unit ?? def?.unit ?? 'dose',
      at: now,
    }
  }

  const entry = {
    d: isoDate,
    items,
    _ts: now,
  }
  const map = isMap(S.supplements) ? { ...S.supplements } : {}
  map[isoDate] = entry
  S.supplements = map
  return supplementsOf(S, isoDate)
}

/** Starts an intermittent fast stored in S.nutritionDays[isoDate].fasting (and S.nutritionProfile). */
export function startFast(S, { startedAt = Date.now(), goalHours = 16, protocol = '16:8', now = Date.now() } = {}) {
  if (!S) return null
  const iso = new Date(startedAt).toISOString().slice(0, 10)
  const cur = dayNutritionOf(S, iso)
  const fastObj = {
    protocol: String(protocol || `${goalHours}:${24 - goalHours}`),
    goalHours: clamp(Number(goalHours) || 16, 8, 72),
    startedAt: Number(startedAt) || now,
    endedAt: null,
  }
  const map = isMap(S.nutritionDays) ? { ...S.nutritionDays } : {}
  map[iso] = {
    ...cur,
    d: iso,
    fasting: fastObj,
    _ts: now,
  }
  S.nutritionDays = map
  return activeFastOf(S, now)
}

/** Ends the currently active intermittent fast. */
export function endFast(S, { endedAt = Date.now(), now = Date.now() } = {}) {
  if (!S || !isMap(S.nutritionDays)) return null
  const keys = Object.keys(S.nutritionDays).sort().reverse()
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i]
    const day = S.nutritionDays[k]
    if (isMap(day?.fasting) && day.fasting.startedAt && !day.fasting.endedAt) {
      const map = { ...S.nutritionDays }
      map[k] = {
        ...day,
        fasting: {
          ...day.fasting,
          endedAt: Number(endedAt) || now,
        },
        _ts: now,
      }
      S.nutritionDays = map
      return map[k].fasting
    }
  }
  return null
}

/** Returns the active intermittent fast state, if one is currently running. */
export function activeFastOf(S, now = Date.now()) {
  if (!isMap(S?.nutritionDays)) return null
  const keys = Object.keys(S.nutritionDays).sort().reverse()
  for (let i = 0; i < keys.length; i++) {
    const day = S.nutritionDays[keys[i]]
    const f = day?.fasting
    if (isMap(f) && f.startedAt && !f.endedAt) {
      const goalHours = clamp(Number(f.goalHours) || 16, 8, 72)
      const elapsedMs = Math.max(0, now - Number(f.startedAt))
      const elapsedHours = round1(elapsedMs / 3600000)
      const remainingHours = round1(Math.max(0, goalHours - elapsedMs / 3600000))
      const pct = clamp(round0((elapsedMs / (goalHours * 3600000)) * 100), 0, 100)
      return {
        active: true,
        protocol: f.protocol || `${goalHours}:${24 - goalHours}`,
        goalHours,
        startedAt: Number(f.startedAt),
        elapsedHours,
        remainingHours,
        pct,
      }
    }
  }
  return null
}

/**
 * Produces opennutrition.summary.v1 compatible daily array for ReportSheet, Wrapped, Readiness, and Coach.
 */
export function localNutritionSummary(S, { from = '0000-01-01', to = '9999-12-31' } = {}) {
  if (!isMap(S?.nutritionDays)) return []
  const dates = Object.keys(S.nutritionDays)
    .filter(d => ISO_RE.test(d) && d >= from && d <= to)
    .sort()
  const out = []
  for (let i = 0; i < dates.length; i++) {
    const day = dayNutritionOf(S, dates[i])
    if (day.kcal <= 0 && day.protein <= 0 && !day.meals.length) continue
    out.push({
      date: day.d,
      kcal: day.kcal,
      protein: day.protein,
      carbs: day.carbs,
      fat: day.fat,
      ...(day.target ? { target: day.target } : {}),
      ...(day.proteinMeals > 0 ? { proteinMeals: day.proteinMeals } : {}),
    })
  }
  return out
}

/**
 * Copies logged meal items from `fromIso` (e.g. yesterday) to `toIso` for a specific `mealKind` (or 'all').
 */
export function copyMealFromDate(S, fromIso, toIso, mealKind = 'all', now = Date.now()) {
  if (!S || !ISO_RE.test(String(fromIso || '')) || !ISO_RE.test(String(toIso || ''))) return null
  const srcDay = dayNutritionOf(S, fromIso)
  const srcMeals = mealKind === 'all'
    ? srcDay.meals
    : srcDay.meals.filter(m => m.kind === mealKind)
  if (!srcMeals.length) return dayNutritionOf(S, toIso)

  let updated = dayNutritionOf(S, toIso)
  for (let i = 0; i < srcMeals.length; i++) {
    const m = srcMeals[i]
    for (let j = 0; j < (m.items || []).length; j++) {
      const it = m.items[j]
      updated = logMealItem(S, toIso, m.kind, {
        foodId: it.foodId,
        name: it.name,
        grams: it.grams,
        kcal: it.kcal,
        protein: it.protein,
        carbs: it.carbs,
        fat: it.fat,
        fiber: it.fiber,
      }, now + i * 10 + j)
    }
  }
  return updated
}

/** Returns saved meal templates (optionally filtered by mealKind). */
export function mealTemplatesOf(S, mealKind = null) {
  const list = Array.isArray(S?.nutritionProfile?.templates) ? S.nutritionProfile.templates : []
  return mealKind ? list.filter(t => !t.mealKind || t.mealKind === mealKind) : list
}

/** Saves a list of meal items as a reusable favorite meal template on S.nutritionProfile.templates. */
export function saveMealTemplate(S, { name, mealKind = 'breakfast', items = [], now = Date.now() } = {}) {
  if (!S || !Array.isArray(items) || !items.length) return []
  const cleanItems = items.map(it => ({
    foodId: String(it.foodId || 'custom'),
    name: String(it.name || 'Food').slice(0, 120),
    grams: round1(Math.max(1, Number(it.grams) || 100)),
    kcal: round0(Math.max(0, Number(it.kcal) || 0)),
    protein: round1(Math.max(0, Number(it.protein) || 0)),
    carbs: round1(Math.max(0, Number(it.carbs) || 0)),
    fat: round1(Math.max(0, Number(it.fat) || 0)),
    fiber: round1(Math.max(0, Number(it.fiber) || 0)),
  }))
  const totalKcal = cleanItems.reduce((s, x) => s + x.kcal, 0)
  const totalProt = round1(cleanItems.reduce((s, x) => s + x.protein, 0))
  const tpl = {
    id: `tpl_${now.toString(36)}`,
    name: String(name || `${mealKind} (${totalKcal} kcal)`).trim().slice(0, 80),
    mealKind,
    kcal: totalKcal,
    protein: totalProt,
    items: cleanItems,
    createdAt: now,
  }
  const prev = Array.isArray(S.nutritionProfile?.templates) ? S.nutritionProfile.templates : []
  S.nutritionProfile = {
    ...(S.nutritionProfile || {}),
    templates: [tpl, ...prev.filter(x => x.name !== tpl.name)].slice(0, 20),
  }
  return S.nutritionProfile.templates
}

/** Applies a saved meal template by ID into `isoDate` (and optional override `mealKind`). */
export function applyMealTemplate(S, isoDate, templateId, mealKind = null, now = Date.now()) {
  if (!S || !ISO_RE.test(String(isoDate || ''))) return null
  const list = mealTemplatesOf(S)
  const tpl = list.find(x => x.id === templateId)
  if (!tpl) return null
  const targetKind = mealKind || tpl.mealKind || 'breakfast'
  let updated = dayNutritionOf(S, isoDate)
  for (let i = 0; i < (tpl.items || []).length; i++) {
    const it = tpl.items[i]
    updated = logMealItem(S, isoDate, targetKind, it, now + i)
  }
  return updated
}

/**
 * Schedules a local notification via @capacitor/local-notifications (or browser Notification fallback).
 * Safe no-op in headless tests or when permission is not granted.
 */
export async function scheduleNutritionNotification({ id = 9410, title = 'ProGym', body = '', delaySec = 5 } = {}) {
  try {
    const mod = await import('@capacitor/local-notifications')
    const LN = mod?.LocalNotifications
    if (!LN) return false
    let perm = await LN.checkPermissions()
    if (perm?.display !== 'granted' && typeof LN.requestPermissions === 'function') {
      perm = await LN.requestPermissions()
    }
    if (perm?.display !== 'granted') return false
    const at = new Date(Date.now() + Math.max(1, Number(delaySec) || 5) * 1000)
    await LN.schedule({
      notifications: [{ id: Number(id) || 9410, title: String(title), body: String(body), schedule: { at } }],
    })
    return true
  } catch {
    return false
  }
}

export async function cancelNutritionNotification(id = 9410) {
  try {
    const mod = await import('@capacitor/local-notifications')
    const LN = mod?.LocalNotifications
    if (LN && typeof LN.cancel === 'function') {
      await LN.cancel({ notifications: [{ id: Number(id) || 9410 }] })
      return true
    }
  } catch { /* ignore */ }
  return false
}

/** Exports logged nutrition, hydration, and supplement history as a CSV string. */
export function exportNutritionCSV(S) {
  const nMap = isMap(S?.nutritionDays) ? S.nutritionDays : {}
  const hMap = isMap(S?.hydration) ? S.hydration : {}
  const sMap = isMap(S?.supplements) ? S.supplements : {}
  const allDates = [...new Set([...Object.keys(nMap), ...Object.keys(hMap), ...Object.keys(sMap)])]
    .filter(d => ISO_RE.test(d))
    .sort()
  const rows = ['Date,Calories,TargetKcal,ProteinG,CarbsG,FatG,ProteinMeals,WaterMl,CreatineDone']
  for (let i = 0; i < allDates.length; i++) {
    const d = allDates[i]
    const day = dayNutritionOf(S, d)
    const hyd = hydrationOf(S, d)
    const sup = supplementsOf(S, d)
    const tKcal = day.target?.kcal || ''
    const creat = sup.items?.creatine?.done ? 1 : 0
    rows.push(`${d},${day.kcal},${tKcal},${day.protein},${day.carbs},${day.fat},${day.proteinMeals},${hyd.ml},${creat}`)
  }
  return rows.join('\n')
}

/** Logs direct quick-add calories & macros (eating out / unlabeled meal). */
export function logQuickMacros(S, isoDate, mealKind = 'snack', {
  name = 'Quick Add',
  kcal = 0,
  protein = 0,
  carbs = 0,
  fat = 0,
  fiber = 0,
  sodiumMg = 0,
} = {}, now = Date.now()) {
  const k = round0(clamp(Number(kcal) || 0, 0, 5000))
  const p = round1(clamp(Number(protein) || 0, 0, 400))
  const c = round1(clamp(Number(carbs) || 0, 0, 800))
  const f = round1(clamp(Number(fat) || 0, 0, 400))
  const computedKcal = k > 0 ? k : round0(p * 4 + c * 4 + f * 9)
  return logMealItem(S, isoDate, mealKind, {
    foodId: 'quick_add',
    name: String(name || 'Quick Add').trim().slice(0, 80),
    grams: 100,
    kcal: computedKcal,
    protein: p,
    carbs: c,
    fat: f,
    fiber: round1(clamp(Number(fiber) || 0, 0, 100)),
    sodiumMg: round0(clamp(Number(sodiumMg) || 0, 0, 10000)),
  }, now)
}

/** Returns user's saved multi-ingredient recipes from S.nutritionProfile.recipes. */
export function recipesOf(S) {
  return Array.isArray(S?.nutritionProfile?.recipes) ? S.nutritionProfile.recipes : []
}

/** Saves a multi-ingredient home recipe divided into `servings` portions. */
export function saveRecipe(S, { name, servings = 4, ingredients = [], now = Date.now() } = {}) {
  if (!S || !Array.isArray(ingredients) || !ingredients.length) return []
  const serv = Math.max(1, round1(Number(servings) || 1))
  const cleanIng = ingredients.map(it => {
    const src = isMap(it.food) ? it.food : it
    const g = Math.max(1, Number(it.grams ?? src.grams ?? src.servingG ?? 100) || 100)
    const sc = src.kcal100 != null ? scaleFoodMacros(src, g) : {
      grams: round1(g),
      kcal: round0(Number(it.kcal ?? src.kcal) || 0),
      protein: round1(Number(it.protein ?? src.protein) || 0),
      carbs: round1(Number(it.carbs ?? src.carbs) || 0),
      fat: round1(Number(it.fat ?? src.fat) || 0),
      fiber: round1(Number(it.fiber ?? src.fiber) || 0),
      sodiumMg: round0(Number(it.sodiumMg ?? src.sodiumMg) || 0),
    }
    return {
      foodId: String(it.foodId || src.id || 'custom'),
      name: String(it.name || src.name || 'Ingredient').slice(0, 100),
      ...sc,
    }
  })
  const tot = cleanIng.reduce((a, x) => ({
    grams: a.grams + x.grams,
    kcal: a.kcal + x.kcal,
    protein: a.protein + x.protein,
    carbs: a.carbs + x.carbs,
    fat: a.fat + x.fat,
    fiber: a.fiber + x.fiber,
    sodiumMg: a.sodiumMg + (x.sodiumMg || 0),
  }), { grams: 0, kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sodiumMg: 0 })

  const perServing = {
    grams: round1(tot.grams / serv),
    kcal: round0(tot.kcal / serv),
    protein: round1(tot.protein / serv),
    carbs: round1(tot.carbs / serv),
    fat: round1(tot.fat / serv),
    fiber: round1(tot.fiber / serv),
    sodiumMg: round0(tot.sodiumMg / serv),
  }
  const recipe = {
    id: `rcp_${now.toString(36)}`,
    name: String(name || 'Home Recipe').trim().slice(0, 80),
    servings: serv,
    ingredients: cleanIng,
    perServing,
    createdAt: now,
  }
  const prev = recipesOf(S)
  S.nutritionProfile = {
    ...(S.nutritionProfile || {}),
    recipes: [recipe, ...prev.filter(r => r.name !== recipe.name)].slice(0, 30),
  }
  return S.nutritionProfile.recipes
}

/** Deletes a saved recipe by ID. */
export function deleteRecipe(S, recipeId) {
  if (!S || !recipeId) return recipesOf(S)
  const next = recipesOf(S).filter(r => r.id !== recipeId)
  S.nutritionProfile = { ...(S.nutritionProfile || {}), recipes: next }
  return next
}

/** Logs `portionCount` (e.g. 1 or 0.5) servings of a saved recipe into a meal. */
export function logRecipeServing(S, isoDate, mealKind, recipeId, portionCount = 1, now = Date.now()) {
  const recipe = recipesOf(S).find(r => r.id === recipeId)
  if (!recipe || !recipe.perServing) return null
  const mult = clamp(Number(portionCount) || 1, 0.25, 10)
  const ps = recipe.perServing
  return logMealItem(S, isoDate, mealKind, {
    foodId: recipe.id,
    name: `${recipe.name} (${mult}×)`,
    grams: round1((ps.grams || 100) * mult),
    kcal: round0((ps.kcal || 0) * mult),
    protein: round1((ps.protein || 0) * mult),
    carbs: round1((ps.carbs || 0) * mult),
    fat: round1((ps.fat || 0) * mult),
    fiber: round1((ps.fiber || 0) * mult),
    sodiumMg: round0((ps.sodiumMg || 0) * mult),
  }, now)
}

/** Returns up to `limit` most frequently logged foods from the user's nutrition history. */
export function frequentFoodsOf(S, limit = 10) {
  const nMap = isMap(S?.nutritionDays) ? S.nutritionDays : {}
  const counts = new Map()
  const catalogById = new Map([...customFoodsList(S), ...TR_FOODS].map(f => [f.id, f]))
  for (const day of Object.values(nMap)) {
    if (!isMap(day) || !Array.isArray(day.meals)) continue
    for (const m of day.meals) {
      for (const it of (Array.isArray(m?.items) ? m.items : [])) {
        const fid = it?.foodId
        if (!fid || fid === 'quick_add' || !catalogById.has(fid)) continue
        counts.set(fid, (counts.get(fid) || 0) + 1)
      }
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, Math.max(1, limit))
    .map(([fid]) => catalogById.get(fid))
}

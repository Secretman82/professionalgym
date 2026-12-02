import { describe, it, expect, vi } from 'vitest'
import fc from 'fast-check'
import {
  TR_FOODS,
  normalizeTr,
  searchFoods,
  scaleFoodMacros,
  lookupFoodByBarcode,
  logMealItem,
  removeMealItem,
  dayNutritionOf,
  logHydration,
  hydrationOf,
  toggleSupplement,
  supplementsOf,
  startFast,
  endFast,
  activeFastOf,
  localNutritionSummary,
  copyMealFromDate,
  saveMealTemplate,
  mealTemplatesOf,
  applyMealTemplate,
  exportNutritionCSV,
  isValidEanBarcode,
  convertRawCookedGrams,
  logQuickMacros,
  saveRecipe,
  recipesOf,
  logRecipeServing,
  frequentFoodsOf,
} from './nutrition.js'

describe('Faz 1: Built-in Nutrition, Barcode Lookup, Turkish Catalog, Hydration, Supplements & Fasting', () => {
  it('ships 140+ Turkish & sports nutrition staple foods with macros and portions', () => {
    expect(Array.isArray(TR_FOODS)).toBe(true)
    expect(TR_FOODS.length).toBeGreaterThanOrEqual(140)
    for (const f of TR_FOODS) {
      expect(typeof f.id).toBe('string')
      expect(typeof f.name).toBe('string')
      expect(f.kcal100).toBeGreaterThanOrEqual(0)
      expect(f.protein100).toBeGreaterThanOrEqual(0)
      expect(f.carbs100).toBeGreaterThanOrEqual(0)
      expect(f.fat100).toBeGreaterThanOrEqual(0)
      expect(f.servingG).toBeGreaterThan(0)
    }
  })

  it('performs Turkish diacritic-insensitive search across foods-tr.json and customFoods', () => {
    expect(normalizeTr('Süzme Yoğurt & Çökelek')).toBe('suzme yogurt & cokelek')
    const hits = searchFoods('suzme peynir')
    expect(hits.length).toBeGreaterThan(0)
    expect(hits[0].name.toLowerCase()).toContain('süzme')

    const S = {
      customFoods: {
        cf_1: { id: 'cf_1', name: 'Ev Yapımı Fıstıklı Bar', category: 'snack', kcal100: 420, protein100: 25, carbs100: 35, fat100: 18, servingG: 60 }
      }
    }
    const customHits = searchFoods('fistikli bar', S)
    expect(customHits[0].id).toBe('cf_1')
  })

  it('scales per-100g macros accurately to arbitrary gram portions', () => {
    const chicken = TR_FOODS.find(f => f.id === 'tr_tavuk_gogus') || { kcal100: 165, protein100: 31, carbs100: 0, fat100: 3.6, fiber100: 0 }
    const scaled = scaleFoodMacros(chicken, 200)
    expect(scaled.grams).toBe(200)
    expect(scaled.kcal).toBe(Math.round(chicken.kcal100 * 2))
    expect(scaled.protein).toBeCloseTo(chicken.protein100 * 2, 1)
  })

  it('resolves barcodes from offline catalog first, then Open Food Facts API v2 fallback', async () => {
    const sampleWithCode = TR_FOODS.find(f => f.barcode)
    expect(sampleWithCode).toBeTruthy()
    const localHit = await lookupFoodByBarcode(sampleWithCode.barcode, {})
    expect(localHit?.id).toBe(sampleWithCode.id)

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 1,
        product: {
          product_name_tr: 'Sütaş Ayran',
          brands: 'Sütaş',
          serving_quantity: 250,
          nutriments: {
            'energy-kcal_100g': 37,
            proteins_100g: 2.0,
            carbohydrates_100g: 2.7,
            fat_100g: 1.8,
            fiber_100g: 0,
          },
        },
      }),
    })
    const offHit = await lookupFoodByBarcode('8690526012345', {}, { fetchFn: mockFetch })
    expect(offHit).toBeTruthy()
    expect(offHit.name).toContain('Sütaş Ayran')
    expect(offHit.kcal100).toBe(37)
    expect(offHit.protein100).toBe(2)
  })

  it('logs and removes meal items, recomputing daily macros and protein-meal thresholds', () => {
    const S = { nutritionDays: {} }
    const food = { id: 'tr_tavuk_gogus', name: 'Tavuk Göğsü', kcal100: 165, protein100: 31, carbs100: 0, fat100: 3.6 }
    logMealItem(S, '2026-11-20', 'lunch', { food, grams: 200 }, 1700000000000)
    const day1 = dayNutritionOf(S, '2026-11-20')
    expect(day1.kcal).toBe(330)
    expect(day1.protein).toBe(62)
    expect(day1.proteinMeals).toBe(1)
    const lunchMeal = day1.meals.find(m => m.kind === 'lunch')
    expect(lunchMeal?.items.length).toBe(1)

    const itemId = lunchMeal.items[0].id
    removeMealItem(S, '2026-11-20', 'lunch', itemId, 1700000001000)
    const day2 = dayNutritionOf(S, '2026-11-20')
    expect(day2.kcal).toBe(0)
    expect(day2.meals.length).toBe(0)
  })

  it('tracks daily hydration, supplements, intermittent fasting, and opennutrition.summary.v1 export', () => {
    const S = { hydration: {}, supplements: {}, nutritionDays: {} }
    logHydration(S, '2026-11-20', 500, { goalMl: 3000 })
    logHydration(S, '2026-11-20', 750, { goalMl: 3000 })
    const h = hydrationOf(S, '2026-11-20')
    expect(h.ml).toBe(1250)
    expect(h.pct).toBe(42)

    toggleSupplement(S, '2026-11-20', 'creatine')
    const sup1 = supplementsOf(S, '2026-11-20')
    expect(sup1.items.creatine?.done).toBe(true)
    toggleSupplement(S, '2026-11-20', 'creatine')
    expect(supplementsOf(S, '2026-11-20').items.creatine?.done).toBeFalsy()

    const t0 = Date.parse('2026-11-20T20:00:00Z')
    startFast(S, { startedAt: t0, goalHours: 16, protocol: '16:8', now: t0 })
    const fastMid = activeFastOf(S, t0 + 8 * 3600000)
    expect(fastMid?.active).toBe(true)
    expect(fastMid?.elapsedHours).toBe(8)
    expect(fastMid?.pct).toBe(50)
    endFast(S, { endedAt: t0 + 16 * 3600000, now: t0 + 16 * 3600000 })
    expect(activeFastOf(S, t0 + 16 * 3600000 + 1000)).toBeNull()

    logMealItem(S, '2026-11-20', 'dinner', { name: 'Somon & Pilav', grams: 350, kcal: 680, protein: 45, carbs: 60, fat: 22 })
    const summary = localNutritionSummary(S, { from: '2026-11-19', to: '2026-11-20' })
    expect(summary.length).toBe(1)
    expect(summary[0].date).toBe('2026-11-20')
    expect(summary[0].kcal).toBe(680)
    expect(summary[0].protein).toBe(45)

    // Copy meal from yesterday to today
    copyMealFromDate(S, '2026-11-20', '2026-11-21', 'dinner')
    expect(dayNutritionOf(S, '2026-11-21').kcal).toBe(680)

    // Save & apply meal template
    saveMealTemplate(S, { name: 'Favori Akşam', mealKind: 'dinner', items: dayNutritionOf(S, '2026-11-20').meals[0].items })
    const tpls = mealTemplatesOf(S, 'dinner')
    expect(tpls.length).toBe(1)
    applyMealTemplate(S, '2026-11-22', tpls[0].id, 'dinner')
    expect(dayNutritionOf(S, '2026-11-22').kcal).toBe(680)

    // Export CSV
    const csv = exportNutritionCSV(S)
    expect(csv).toContain('Date,Calories,TargetKcal,ProteinG')
    expect(csv).toContain('2026-11-20,680')
  })

  it('has unique IDs, non-colliding barcodes, and GS1 valid EAN-13 check digits across foods-tr.json', async () => {
    const { default: foodsTr } = await import('../data/foods-tr.json')
    expect(foodsTr.length).toBeGreaterThanOrEqual(160)
    const ids = foodsTr.map(f => f.id)
    expect(new Set(ids).size).toBe(ids.length)
    const barcodes = foodsTr.map(f => f.barcode).filter(Boolean)
    expect(barcodes.length).toBeGreaterThanOrEqual(25)
    expect(new Set(barcodes).size).toBe(barcodes.length)
    for (const code of barcodes) {
      expect(isValidEanBarcode(code), `invalid EAN check digit: ${code}`).toBe(true)
    }
  })

  it('supports raw/cooked conversion, recipes, quick add, frequent foods, and stays well under storage quota for 1 year of logs', () => {
    // Raw <-> Cooked
    expect(convertRawCookedGrams(100, 'rice', 'rawToCooked')).toBe(280)
    expect(convertRawCookedGrams(280, 'rice', 'cookedToRaw')).toBe(100)
    expect(convertRawCookedGrams(100, 'chicken', 'rawToCooked')).toBe(72)

    // Recipe Builder + Quick Add + Frequent Foods
    const S = { nutritionDays: {}, nutritionProfile: {} }
    const sampleFood = TR_FOODS[0]
    saveRecipe(S, {
      name: 'Tavuklu Pilav',
      servings: 4,
      ingredients: [
        { food: sampleFood, grams: 400 },
        { name: 'Basmati', grams: 200, kcal: 700, protein: 14, carbs: 156, fat: 1 },
      ],
    })
    const rList = recipesOf(S)
    expect(rList.length).toBe(1)
    logRecipeServing(S, '2026-11-25', 'lunch', rList[0].id, 1)
    logQuickMacros(S, '2026-11-25', 'dinner', { name: 'Restaurant Meal', kcal: 650, protein: 40, carbs: 55, fat: 28 })
    const day = dayNutritionOf(S, '2026-11-25')
    expect(day.kcal).toBeGreaterThan(700)

    for (let i = 0; i < 3; i++) {
      logMealItem(S, '2026-11-25', 'breakfast', { food: sampleFood, grams: 150 }, 1700000000000 + i)
    }
    expect(frequentFoodsOf(S, 5)[0]?.id).toBe(sampleFood.id)

    // 1-year simulated nutrition state stays far below 5 MB browser localStorage quota
    const sim = { nutritionDays: {} }
    for (let d = 0; d < 365; d++) {
      const iso = new Date(Date.UTC(2026, 0, 1 + d)).toISOString().slice(0, 10)
      logMealItem(sim, iso, 'lunch', { food: sampleFood, grams: 200 }, 1700000000000 + d)
    }
    const bytes = JSON.stringify(sim).length
    expect(bytes).toBeLessThan(1024 * 1024) // < 1 MB
  })

  it('satisfies property invariants: scaleFoodMacros monotonicity and normalizeTr idempotence', () => {
    fc.assert(
      fc.property(
        fc.record({
          kcal100: fc.integer({ min: 0, max: 900 }),
          protein100: fc.integer({ min: 0, max: 100 }),
          carbs100: fc.integer({ min: 0, max: 100 }),
          fat100: fc.integer({ min: 0, max: 100 }),
        }),
        fc.integer({ min: 0, max: 500 }),
        fc.integer({ min: 0, max: 500 }),
        (food, gA, deltaG) => {
          const gB = gA + deltaG
          const a = scaleFoodMacros(food, gA)
          const b = scaleFoodMacros(food, gB)
          expect(a.kcal).toBeGreaterThanOrEqual(0)
          expect(a.protein).toBeGreaterThanOrEqual(0)
          expect(b.kcal).toBeGreaterThanOrEqual(a.kcal)
          expect(b.protein).toBeGreaterThanOrEqual(a.protein)
          expect(b.carbs).toBeGreaterThanOrEqual(a.carbs)
          expect(b.fat).toBeGreaterThanOrEqual(a.fat)
        }
      ),
      { numRuns: 100 }
    )

    fc.assert(
      fc.property(fc.string(), text => {
        const once = normalizeTr(text)
        expect(normalizeTr(once)).toBe(once)
        expect(/[çğıöşüÇĞİÖŞÜ]/.test(once)).toBe(false)
      }),
      { numRuns: 100 }
    )
  })
})

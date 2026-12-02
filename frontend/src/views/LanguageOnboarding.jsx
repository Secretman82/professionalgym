// First-launch language picker shown once before initial onboarding/login.
// Leaves Settings -> Units & language untouched; users can still switch languages there anytime.
import { useMemo, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { LANGS, t, setLang, useLang } from '../lib/i18n.js'
import { effectiveLang } from '../lib/default-lang.js'
import BrandLogo from '../components/BrandLogo.jsx'
import Icon from '../components/Icon.jsx'
import { Button } from '../components/ui.jsx'

export const LANG_PICKED_KEY = 'gym_lang_picked'

export function isLangPicked() {
  try { return localStorage.getItem(LANG_PICKED_KEY) === '1' } catch { return false }
}

export function markLangPicked() {
  try { localStorage.setItem(LANG_PICKED_KEY, '1') } catch { /* ignore */ }
}

export default function LanguageOnboarding({ onDone }) {
  useLang()
  const S = useStore(s => s.S)
  const config = useStore(s => s.config)
  const update = useStore(s => s.update)

  const [selected, setSelected] = useState(() => effectiveLang(S, config))
  const [query, setQuery] = useState('')

  const items = useMemo(() => {
    const q = query.trim().toLowerCase()
    const entries = Object.entries(LANGS)
    if (!q) return entries
    return entries.filter(([code, label]) =>
      label.toLowerCase().includes(q) || code.toLowerCase().includes(q)
    )
  }, [query])

  const previewLang = code => {
    setSelected(code)
    setLang(code)
  }

  const confirm = () => {
    update(s => {
      s.lang = selected
      s.langAuto = false
    })
    markLangPicked()
    setLang(selected)
    onDone?.(selected)
  }

  return (
    <div
      className="narrow"
      style={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: '86vh',
        paddingTop: 24,
        paddingBottom: 20,
      }}
    >
      <div style={{ textAlign: 'center', marginBottom: 16 }}>
        <h1 style={{ margin: '0 0 12px', display: 'flex', justifyContent: 'center' }}>
          <BrandLogo size={36} />
        </h1>
        <div className="row" style={{ justifyContent: 'center', gap: 8, alignItems: 'center' }}>
          <Icon name="globe" />
          <h2 style={{ margin: 0, fontSize: 'var(--fs-title3, 20px)' }}>{t('Language')}</h2>
        </div>
      </div>

      <input
        type="search"
        className="input"
        placeholder={t('Search')}
        aria-label={t('Search')}
        value={query}
        onChange={e => setQuery(e.target.value)}
        style={{ marginBottom: 12 }}
      />

      <div
        className="card"
        role="radiogroup"
        aria-label={t('Language')}
        style={{
          padding: 6,
          flex: 1,
          overflowY: 'auto',
          maxHeight: '52vh',
          display: 'grid',
          gap: 4,
          marginBottom: 14,
        }}
      >
        {items.map(([code, label]) => {
          const on = selected === code
          return (
            <button
              key={code}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => previewLang(code)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
                padding: '12px 14px',
                borderRadius: 10,
                border: on ? '1.5px solid var(--acc)' : '1px solid transparent',
                background: on ? 'color-mix(in srgb, var(--acc) 14%, transparent)' : 'transparent',
                color: 'var(--fg)',
                fontWeight: on ? 600 : 400,
                fontSize: 'var(--fs-body, 16px)',
                cursor: 'pointer',
                textAlign: 'start',
              }}
            >
              <span>{label}</span>
              {on && <Icon name="check" />}
            </button>
          )
        })}
      </div>

      <Button variant="primary" onClick={confirm}>
        {t('Continue')}
      </Button>
    </div>
  )
}

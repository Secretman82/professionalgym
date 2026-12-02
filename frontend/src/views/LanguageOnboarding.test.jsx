// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore, freshState } from '../store/useStore.js'
import { LANGS, _setLangState } from '../lib/i18n-core.js'
import LanguageOnboarding, { LANG_PICKED_KEY } from './LanguageOnboarding.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

describe('First-launch LanguageOnboarding', () => {
  let host, root

  beforeEach(() => {
    localStorage.clear()
    _setLangState('en', {}, null, null)
    useStore.setState({ S: freshState(), config: null })
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })

  afterEach(() => {
    act(() => root.unmount())
    host.remove()
  })

  it('lists all supported languages and persists the chosen language on Continue', async () => {
    const onDone = vi.fn()
    await act(async () => {
      root.render(React.createElement(LanguageOnboarding, { onDone }))
    })

    const radios = host.querySelectorAll('[role="radio"]')
    expect(radios.length).toBe(Object.keys(LANGS).length)

    // Pick Turkish
    const trBtn = [...radios].find(b => b.textContent.includes('Türkçe'))
    expect(trBtn).toBeTruthy()
    await act(async () => { trBtn.click() })
    expect(trBtn.getAttribute('aria-checked')).toBe('true')

    // Click Continue / Devam
    const primaryBtn = [...host.querySelectorAll('button')].find(b => b.getAttribute('role') !== 'radio')
    expect(primaryBtn).toBeTruthy()
    await act(async () => { primaryBtn.click() })

    expect(useStore.getState().S.lang).toBe('tr')
    expect(useStore.getState().S.langAuto).toBe(false)
    expect(localStorage.getItem(LANG_PICKED_KEY)).toBe('1')
    expect(onDone).toHaveBeenCalledWith('tr')
  })
})

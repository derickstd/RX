import { useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { toast } from 'sonner'

export default function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')

  const toggle = () => {
    const next = dark ? 'light' : 'dark'
    document.documentElement.dataset.theme = next
    document.documentElement.style.colorScheme = next
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', next === 'dark' ? '#10191a' : '#0e3b43')
    setDark(next === 'dark')
    try {
      localStorage.setItem('rx-theme', next)
    } catch {
      toast.error('Could not save your theme preference. It will reset after this visit.')
    }
  }

  const Icon = dark ? Sun : Moon
  const label = dark ? 'Switch to light theme' : 'Switch to dark theme'
  return <button type="button" onClick={toggle} aria-label={label} aria-pressed={dark} title={label}
    className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-mist bg-white px-3 py-2.5 text-xs font-semibold text-ink transition-colors hover:bg-paper">
    <Icon size={16} className="text-lake" />
    <span>{dark ? 'On' : 'Off'}</span>
  </button>
}

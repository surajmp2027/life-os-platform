import { useEffect, useState } from 'react'

export type AppLang = 'en' | 'hi' | 'kn'

const KEY = 'lifeos_lang'
const listeners = new Set<() => void>()

export function getLang(): AppLang {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'hi' || v === 'kn') return v
  } catch { /* ignore */ }
  return 'en'
}

export function setLang(l: AppLang) {
  try { localStorage.setItem(KEY, l) } catch { /* ignore */ }
  listeners.forEach((fn) => fn())
}

export function useLang(): [AppLang, (l: AppLang) => void] {
  const [lang, setState] = useState<AppLang>(getLang)
  useEffect(() => {
    const onChange = () => setState(getLang())
    listeners.add(onChange)
    return () => { listeners.delete(onChange) }
  }, [])
  return [lang, setLang]
}

const DICT: Record<AppLang, Record<string, string>> = {
  en: {
    'nav.home': 'Home',
    'nav.today': 'Today',
    'nav.roadmap': 'Roadmap',
    'nav.resume': 'Resume',
    'nav.code': 'Code',
    'nav.plans': 'Gym & Diet',
    'nav.me': 'Settings',
    'offline': "You're offline. Saved data is readable; AI generation is paused.",
    'settings.title': 'Settings',
    'settings.language': 'Language',
    'settings.appearance': 'Appearance',
    'settings.reminders': 'Reminders',
    'settings.plan': 'Plan & AI quota',
    'settings.data': 'Your data',
    'settings.logout': 'Log out',
  },
  hi: {
    'nav.home': 'होम',
    'nav.today': 'आज',
    'nav.roadmap': 'रोडमैप',
    'nav.resume': 'रिज़्यूमे',
    'nav.code': 'कोड',
    'nav.plans': 'जिम और डाइट',
    'nav.me': 'सेटिंग्स',
    'offline': 'आप ऑफ़लाइन हैं। सहेजा गया डेटा उपलब्ध है; AI जनरेशन रुका है।',
    'settings.title': 'सेटिंग्स',
    'settings.language': 'भाषा',
    'settings.appearance': 'दिखावट',
    'settings.reminders': 'रिमाइंडर',
    'settings.plan': 'प्लान और AI सीमा',
    'settings.data': 'आपका डेटा',
    'settings.logout': 'लॉग आउट',
  },
  kn: {
    'nav.home': 'ಮುಖಪುಟ',
    'nav.today': 'ಇಂದು',
    'nav.roadmap': 'ರೋಡ್‌ಮ್ಯಾಪ್',
    'nav.resume': 'ರೆಸ್ಯೂಮೆ',
    'nav.code': 'ಕೋಡ್',
    'nav.plans': 'ಜಿಮ್ ಮತ್ತು ಆಹಾರ',
    'nav.me': 'ಸೆಟ್ಟಿಂಗ್ಸ್',
    'offline': 'ನೀವು ಆಫ್‌ಲೈನ್‌ನಲ್ಲಿದ್ದೀರಿ. ಉಳಿಸಿದ ಡೇಟಾ ಲಭ್ಯವಿದೆ; AI ರಚನೆ ವಿರಾಮದಲ್ಲಿದೆ.',
    'settings.title': 'ಸೆಟ್ಟಿಂಗ್ಸ್',
    'settings.language': 'ಭಾಷೆ',
    'settings.appearance': 'ವಿನ್ಯಾಸ',
    'settings.reminders': 'ಜ್ಞಾಪನೆಗಳು',
    'settings.plan': 'ಪ್ಲಾನ್ ಮತ್ತು AI ಮಿತಿ',
    'settings.data': 'ನಿಮ್ಮ ಡೇಟಾ',
    'settings.logout': 'ಲಾಗ್ ಔಟ್',
  },
}

export function t(key: string, lang: AppLang = getLang()): string {
  return DICT[lang]?.[key] ?? DICT.en[key] ?? key
}

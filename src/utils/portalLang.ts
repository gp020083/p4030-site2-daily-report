export type PortalLang = 'zh' | 'en';

const LANG_KEY = 'p4030_portal_lang';

export function savePortalLang(lang: PortalLang): void {
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // ignore storage quota or privacy mode errors
  }
}

export function loadInitialPortalLang(): PortalLang {
  if (typeof window === 'undefined') return 'zh';
  try {
    const param = new URLSearchParams(window.location.search).get('lang')?.trim().toLowerCase();
    if (param === 'en' || param === 'zh') {
      savePortalLang(param);
      return param;
    }
    const stored = localStorage.getItem(LANG_KEY);
    if (stored === 'en') return 'en';
  } catch {
    // ignore restricted URL/storage access
  }
  return 'zh';
}

export function hasCjk(text: string | undefined | null): boolean {
  return Boolean(text && /[\u4e00-\u9fff]/.test(text));
}

import { DEFAULT_LOCALE, isLocale, type Locale } from "./index";

export const LOCALE_COOKIE = "cw_locale";

export function parseLocaleCookie(value: string | undefined): Locale {
  if (value && isLocale(value)) return value;
  return DEFAULT_LOCALE;
}

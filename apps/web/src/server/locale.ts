import "server-only";

import { cookies } from "next/headers";
import { createTranslator, type Locale, type Translator } from "@/shared/i18n";
import { LOCALE_COOKIE, parseLocaleCookie } from "@/shared/i18n/locale-cookie";

export async function getLocale(): Promise<Locale> {
  const jar = await cookies();
  return parseLocaleCookie(jar.get(LOCALE_COOKIE)?.value);
}

export async function getTranslator(): Promise<Translator> {
  return createTranslator(await getLocale());
}

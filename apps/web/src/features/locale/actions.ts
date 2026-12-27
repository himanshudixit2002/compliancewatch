"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { isLocale } from "@/shared/i18n";
import { LOCALE_COOKIE } from "@/shared/i18n/locale-cookie";

export async function setLocaleAction(formData: FormData): Promise<void> {
  const raw = String(formData.get("locale") ?? "").trim();
  if (!isLocale(raw)) return;
  const jar = await cookies();
  jar.set(LOCALE_COOKIE, raw, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
}

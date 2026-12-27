"use client";

import type { Locale } from "@/shared/i18n";

export function LocaleSwitcher({
  locale,
  action,
}: {
  locale: Locale;
  action: (formData: FormData) => Promise<void>;
}) {
  const next: Locale = locale === "en" ? "hi" : "en";
  return (
    <form action={action} className="inline-flex items-center">
      <input type="hidden" name="locale" value={next} />
      <button
        type="submit"
        aria-label={
          locale === "en"
            ? "Switch language to Hindi (draft, partial)"
            : "Switch language to English"
        }
        title={
          locale === "en"
            ? "Hindi UI is a partial draft with English fallback"
            : "Switch back to English"
        }
        className="shrink-0 whitespace-nowrap rounded border border-line px-2 py-1 text-xs font-medium text-fg-muted hover:bg-fg/5 hover:text-fg"
      >
        {locale === "en" ? "EN · HI (draft)" : "HI (draft) · EN"}
      </button>
    </form>
  );
}

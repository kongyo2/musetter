import { Check, Globe } from "lucide-react";
import { useState } from "react";

import { useI18n } from "@/lib/context/I18nContext";
import { LOCALES } from "@/lib/i18n";

export function LanguageSelector() {
  const { locale, setLocale, t } = useI18n(),
    [saved, setSaved] = useState<boolean | null>(null);
  return (
    <section className="border-b border-border px-4 py-4" aria-label={t("settings.language")}>
      <div className="flex items-center gap-4">
        <Globe className="h-5 w-5 flex-shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">{t("settings.language")}</p>
          <p className="text-sm text-muted-foreground">{t("settings.languageDesc")}</p>
        </div>
      </div>
      <div
        className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4"
        role="listbox"
        aria-label={t("settings.language")}
      >
        {LOCALES.map((l) => (
          <button
            key={l}
            type="button"
            role="option"
            aria-selected={l === locale}
            onClick={async () => {
              if (l !== locale) setSaved(await setLocale(l));
            }}
            className={
              "flex items-center justify-between rounded-full border px-4 py-2 text-sm font-bold transition-colors " +
              (l === locale
                ? "border-primary bg-primary/10 text-primary"
                : "border-border hover:bg-secondary/50")
            }
          >
            <span>{t(`language.${l}`)}</span>
            {l === locale && <Check className="h-4 w-4" aria-hidden="true" />}
          </button>
        ))}
      </div>
      {saved !== null && (
        <p
          className={"mt-2 text-sm " + (saved ? "text-muted-foreground" : "text-destructive")}
          role="status"
        >
          {t(saved ? "settings.languageSaved" : "settings.languageSaveFailed")}
        </p>
      )}
    </section>
  );
}

import { messages } from "./messages";

export type MessageKey = keyof typeof messages;
export const LOCALES = ["ja", "en", "zh", "ko", "es", "fr", "de", "pt"] as const;
export type Locale = (typeof LOCALES)[number];
export type TranslateParams = Record<string, string | number>;

export const isLocale = (x: unknown): x is Locale => LOCALES.some((l) => l === x);
export const detectLocale = (language?: string | null) =>
  LOCALES.find((l) => l === language?.toLowerCase().split("-")[0]) ?? "ja";
export const intlLocale = (l: Locale) => (l === "zh" ? "zh-CN" : l === "pt" ? "pt-BR" : l);
export const translate = (locale: Locale, key: MessageKey, params: TranslateParams = {}): string =>
  Object.entries(params).reduce(
    (text, [k, v]) => text.split(`{${k}}`).join(String(v)),
    messages[key]?.[LOCALES.indexOf(locale)] ?? key,
  );

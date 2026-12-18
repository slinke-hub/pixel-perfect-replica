import type { Language } from "./preferences-context";

export type TranslationDictionary = Record<string, string>;

export function translationFor(
  language: Language,
  dictionaries: Record<Language, TranslationDictionary>,
  key: string,
): string {
  const value = dictionaries[language][key];
  if (!value || value.includes("�") || /^\?{3,}$/.test(value)) {
    throw new Error(`Missing or corrupted ${language} translation: ${key}`);
  }
  return value;
}

export function directionFor(language: Language): "rtl" | "ltr" {
  return language === "ar" ? "rtl" : "ltr";
}

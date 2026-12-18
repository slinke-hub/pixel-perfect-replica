import { createContext, useContext } from "react";

export type Language = "en" | "ar";
export type Appearance = "light" | "dark" | "system";

type Preferences = {
  language: Language;
  appearance: Appearance;
  setLanguage: (language: Language) => Promise<void>;
  setAppearance: (appearance: Appearance) => Promise<void>;
};

export const PreferencesContext = createContext<Preferences | null>(null);

export function usePreferences() {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error("usePreferences must be used inside PreferencesProvider");
  return value;
}

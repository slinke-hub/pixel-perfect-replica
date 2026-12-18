import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "./auth-context";
import { directionFor } from "./localization";
import { PreferencesContext, type Appearance, type Language } from "./preferences-context";

function readLanguage(value: unknown): Language | null {
  return value === "en" || value === "ar" ? value : null;
}

function readAppearance(value: unknown): Appearance | null {
  return value === "light" || value === "dark" || value === "system" ? value : null;
}

function applyAppearance(appearance: Appearance) {
  const root = document.documentElement;
  root.dataset["theme"] = appearance;
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  root.classList.toggle("dark", appearance === "dark" || (appearance === "system" && prefersDark));
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const { user } = useAccount();
  const savedLanguage = user?.user_metadata?.["preferred_language"];
  const savedAppearance = user?.user_metadata?.["appearance"];
  const [language, setLanguageState] = useState<Language>("en");
  const [appearance, setAppearanceState] = useState<Appearance>("system");

  useEffect(() => {
    const localLanguage = readLanguage(localStorage.getItem("wahaj-language"));
    const localAppearance = readAppearance(localStorage.getItem("wahaj-appearance"));
    const accountLanguage = readLanguage(savedLanguage);
    const accountAppearance = readAppearance(savedAppearance);
    setLanguageState(accountLanguage ?? localLanguage ?? "en");
    setAppearanceState(accountAppearance ?? localAppearance ?? "system");
  }, [user?.id, savedLanguage, savedAppearance]);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = language;
    root.dir = directionFor(language);
    localStorage.setItem("wahaj-language", language);
  }, [language]);

  useEffect(() => {
    applyAppearance(appearance);
    localStorage.setItem("wahaj-appearance", appearance);
    if (appearance !== "system") return;

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const updateSystemAppearance = () => applyAppearance("system");
    media.addEventListener("change", updateSystemAppearance);
    return () => media.removeEventListener("change", updateSystemAppearance);
  }, [appearance]);

  const setLanguage = useCallback(
    async (next: Language) => {
      setLanguageState(next);
      localStorage.setItem("wahaj-language", next);
      if (!user) return;
      const { error } = await supabase.auth.updateUser({ data: { preferred_language: next } });
      if (error) throw error;
    },
    [user],
  );

  const setAppearance = useCallback(
    async (next: Appearance) => {
      setAppearanceState(next);
      localStorage.setItem("wahaj-appearance", next);
      if (!user) return;
      const { error } = await supabase.auth.updateUser({ data: { appearance: next } });
      if (error) throw error;
    },
    [user],
  );

  const value = useMemo(
    () => ({ language, appearance, setLanguage, setAppearance }),
    [language, appearance, setLanguage, setAppearance],
  );
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

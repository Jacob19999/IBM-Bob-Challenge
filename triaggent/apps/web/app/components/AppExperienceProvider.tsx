"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { ArchitectureModal, type ArchTab } from "./ArchitectureModal";
import { GuidedTour, isTourCompleted } from "./GuidedTour";
import { MobileBottomNav } from "./MobileBottomNav";

export type AppTheme = "light" | "dark";

const THEME_STORAGE_KEY = "burnroute_theme";

interface AppExperienceContextValue {
  openArchitecture: (tab?: ArchTab) => void;
  openTour: () => void;
  theme: AppTheme;
  toggleTheme: () => void;
}

const AppExperienceContext = createContext<AppExperienceContextValue>({
  openArchitecture: () => { },
  openTour: () => { },
  theme: "light",
  toggleTheme: () => { },
});

export function useAppExperience(): AppExperienceContextValue {
  return useContext(AppExperienceContext);
}

function applyThemeToDocument(theme: AppTheme) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.documentElement.dataset.theme = theme;
}

export function AppExperienceProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [archOpen, setArchOpen] = useState(false);
  const [archTab, setArchTab] = useState<ArchTab>("system");
  const [tourOpen, setTourOpen] = useState(false);
  const [theme, setTheme] = useState<AppTheme>("light");

  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    } catch {
      stored = null;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const initial: AppTheme = stored === "dark" || stored === "light" ? stored : mq.matches ? "dark" : "light";
    setTheme(initial);
    applyThemeToDocument(initial);

    const onSystemChange = (e: MediaQueryListEvent) => {
      let currentStored: string | null = null;
      try {
        currentStored = window.localStorage.getItem(THEME_STORAGE_KEY);
      } catch {
        currentStored = null;
      }
      if (currentStored === "dark" || currentStored === "light") return;
      const next: AppTheme = e.matches ? "dark" : "light";
      setTheme(next);
      applyThemeToDocument(next);
    };
    mq.addEventListener("change", onSystemChange);
    return () => mq.removeEventListener("change", onSystemChange);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: AppTheme = prev === "dark" ? "light" : "dark";
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        /* ignore storage errors */
      }
      applyThemeToDocument(next);
      return next;
    });
  }, []);

  const openArchitecture = useCallback((tab: ArchTab = "system") => {
    setArchTab(tab);
    setArchOpen(true);
  }, []);

  const openTour = useCallback(() => {
    setTourOpen(true);
  }, []);

  // Auto-launch the guided tour on first visit (except auth routes)
  useEffect(() => {
    if (pathname.startsWith("/sign-in") || pathname.startsWith("/sign-up")) {
      return;
    }
    if (isTourCompleted()) return;
    const timer = window.setTimeout(() => {
      setTourOpen(true);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  return (
    <AppExperienceContext.Provider value={{ openArchitecture, openTour, theme, toggleTheme }}>
      <GuidedTour
        open={tourOpen}
        onClose={() => setTourOpen(false)}
        onOpenArchitecture={() => openArchitecture("system")}
      >
        {children}
        <MobileBottomNav />
        <ArchitectureModal
          open={archOpen}
          initialTab={archTab}
          onClose={() => setArchOpen(false)}
        />
      </GuidedTour>
    </AppExperienceContext.Provider>
  );
}

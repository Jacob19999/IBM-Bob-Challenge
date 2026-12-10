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

interface AppExperienceContextValue {
  openArchitecture: (tab?: ArchTab) => void;
  openTour: () => void;
}

const AppExperienceContext = createContext<AppExperienceContextValue>({
  openArchitecture: () => {},
  openTour: () => {},
});

export function useAppExperience(): AppExperienceContextValue {
  return useContext(AppExperienceContext);
}

export function AppExperienceProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [archOpen, setArchOpen] = useState(false);
  const [archTab, setArchTab] = useState<ArchTab>("system");
  const [tourOpen, setTourOpen] = useState(false);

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
    <AppExperienceContext.Provider value={{ openArchitecture, openTour }}>
      {children}
      <MobileBottomNav />
      <ArchitectureModal
        open={archOpen}
        initialTab={archTab}
        onClose={() => setArchOpen(false)}
      />
      <GuidedTour
        open={tourOpen}
        onClose={() => setTourOpen(false)}
        onOpenArchitecture={() => openArchitecture("system")}
      />
    </AppExperienceContext.Provider>
  );
}

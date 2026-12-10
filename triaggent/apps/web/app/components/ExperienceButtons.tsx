"use client";

import { useAppExperience } from "./AppExperienceProvider";
import type { ArchTab } from "./ArchitectureModal";
import { Button, CompassIcon, LayersIcon } from "./ui";

export function ArchTriggerButton({
  label = "Technical Architecture",
  tab = "system",
  variant = "secondary",
  size = "lg",
  className = "",
}: {
  label?: string;
  tab?: ArchTab;
  variant?: "emergency" | "primary" | "secondary" | "ghost" | "go";
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const { openArchitecture } = useAppExperience();
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      onClick={() => openArchitecture(tab)}
      leadingIcon={<LayersIcon className="h-4 w-4 text-emergency-600" />}
      className={className}
    >
      {label}
    </Button>
  );
}

export function TourTriggerButton({
  label = "Guided Tour",
  variant = "ghost",
  size = "md",
  className = "",
}: {
  label?: string;
  variant?: "emergency" | "primary" | "secondary" | "ghost" | "go";
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const { openTour } = useAppExperience();
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      onClick={openTour}
      leadingIcon={<CompassIcon className="h-4 w-4 text-nav-700" />}
      className={className}
    >
      {label}
    </Button>
  );
}

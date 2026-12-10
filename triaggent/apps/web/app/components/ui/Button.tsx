import type { ButtonHTMLAttributes, AnchorHTMLAttributes, ReactNode } from "react";

// Large clinical buttons — minimum 44px touch target, clear pressed state,
// no hover-only behavior, obvious hierarchy. "emergency" is reserved for
// the single most critical CTA on a screen (per design spec).
//
// Variants:
//   emergency — orange, the "Start Triage" / "Call Transfer Center" button.
//   primary   — dark ink, the default confirm action (less urgent).
//   secondary — white card-style button with an ink border.
//   ghost     — bare, used for tertiary nav ("view demo case", "dismiss").
//   go        — green, for "accepting" / positive affirmations.
//
// Sizes:
//   md (default) — 44px min height, 14px text
//   lg           — 56px min height, 16px text (hero + sticky mobile CTAs)
//   sm           — 36px, used inside cards for secondary actions

type Variant = "emergency" | "primary" | "secondary" | "ghost" | "go";
type Size = "sm" | "md" | "lg";

const variantClass: Record<Variant, string> = {
  emergency:
    "bg-emergency-600 text-white shadow-emergency hover:bg-emergency-700 active:bg-emergency-800 disabled:bg-emergency-200",
  primary:
    "bg-ink-900 text-white shadow-sm hover:bg-ink-700 active:bg-ink-800 disabled:bg-ink-300 dark:bg-[#eef2f6] dark:text-[#0b0f14] dark:hover:bg-white dark:active:bg-[#cbd5e1] dark:disabled:bg-[#334155] dark:disabled:text-[#94a3b8]",
  secondary:
    "bg-white text-ink-900 border border-ink-200 hover:border-ink-300 hover:bg-ink-50 active:bg-ink-100 dark:bg-[#18202c] dark:text-[#e9ecf0] dark:border-[#2a3444] dark:hover:border-[#3b4758] dark:hover:bg-[#222c3a]",
  ghost:
    "bg-transparent text-ink-600 hover:bg-ink-50 hover:text-ink-900 dark:text-[#94a3b8] dark:hover:bg-[#1a2230] dark:hover:text-[#eef2f6]",
  go: "bg-go-600 text-white shadow-sm hover:bg-go-700 active:bg-go-800 disabled:bg-go-100",
};

const sizeClass: Record<Size, string> = {
  sm: "min-h-[36px] px-3 text-[13px] rounded-lg",
  md: "min-h-[44px] px-4 text-[14px] rounded-xl",
  lg: "min-h-[56px] px-6 text-[16px] rounded-2xl",
};

type CommonProps = {
  variant?: Variant;
  size?: Size;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
  fullWidth?: boolean;
  children: ReactNode;
  className?: string;
};

export function Button({
  variant = "primary",
  size = "md",
  leadingIcon,
  trailingIcon,
  fullWidth,
  className = "",
  children,
  ...rest
}: CommonProps & Omit<ButtonHTMLAttributes<HTMLButtonElement>, keyof CommonProps>) {
  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center gap-2 font-semibold tracking-tight transition disabled:cursor-not-allowed disabled:opacity-60 ${variantClass[variant]} ${sizeClass[size]} ${fullWidth ? "w-full" : ""} ${className}`}
    >
      {leadingIcon ? <span aria-hidden className="flex shrink-0">{leadingIcon}</span> : null}
      <span>{children}</span>
      {trailingIcon ? <span aria-hidden className="flex shrink-0">{trailingIcon}</span> : null}
    </button>
  );
}

// Link that looks like a button. Needed for Next's <Link> targets and
// for presigned-URL downloads (S3 audio / PDF) that must be anchors.
export function ButtonLink({
  variant = "primary",
  size = "md",
  leadingIcon,
  trailingIcon,
  fullWidth,
  className = "",
  children,
  ...rest
}: CommonProps & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof CommonProps>) {
  return (
    <a
      {...rest}
      className={`inline-flex items-center justify-center gap-2 font-semibold tracking-tight transition ${variantClass[variant]} ${sizeClass[size]} ${fullWidth ? "w-full" : ""} ${className}`}
    >
      {leadingIcon ? <span aria-hidden className="flex shrink-0">{leadingIcon}</span> : null}
      <span>{children}</span>
      {trailingIcon ? <span aria-hidden className="flex shrink-0">{trailingIcon}</span> : null}
    </a>
  );
}

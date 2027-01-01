import { cn } from "@/lib/utils";

export function PinMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-8", className)} aria-hidden="true">
      <path
        d="M32 6C21 6 12 14.6 12 25.4 12 39.8 32 58 32 58s20-18.2 20-32.6C52 14.6 43 6 32 6z"
        className="fill-primary stroke-foreground"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="25" r="7" className="fill-card stroke-foreground" strokeWidth="3.5" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)}>
      <PinMark />
      <span className="font-display text-2xl font-extrabold tracking-tight">Snap The Globe</span>
    </span>
  );
}

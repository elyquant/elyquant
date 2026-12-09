/* Line icons drawn for Elyquant (24 grid, 1.6 stroke, currentColor). */
type P = { size?: number; className?: string };
const S = ({ size = 16, className, children }: P & { children: React.ReactNode }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
    {children}
  </svg>
);
export const ArrowUpRight = (p: P) => (
  <S {...p}>
    <path d="M7 17 17 7M9 7h8v8" />
  </S>
);
export const ArrowDown = (p: P) => (
  <S {...p}>
    <path d="M12 5v14M6 13l6 6 6-6" />
  </S>
);
export const ArrowRight = (p: P) => (
  <S {...p}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </S>
);
export const CheckIcon = (p: P) => (
  <S {...p}>
    <path d="m5 12.5 4.5 4.5L19 7" />
  </S>
);
export const CloseIcon = (p: P) => (
  <S {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </S>
);
export const CopyIcon = (p: P) => (
  <S {...p}>
    <rect x="8" y="8" width="12" height="12" rx="3" />
    <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
  </S>
);
export const ExternalIcon = (p: P) => (
  <S {...p}>
    <path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
  </S>
);
export const LogOutIcon = (p: P) => (
  <S {...p}>
    <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10" />
  </S>
);
export const PlayIcon = (p: P) => (
  <S {...p}>
    <path d="M8 5.5v13l10.5-6.5z" />
  </S>
);
export const RefreshIcon = (p: P) => (
  <S {...p}>
    <path d="M20 11a8 8 0 0 0-14.5-4.5L4 8M4 4v4h4M4 13a8 8 0 0 0 14.5 4.5L20 16M20 20v-4h-4" />
  </S>
);
export const WalletIcon = (p: P) => (
  <S {...p}>
    <path d="M4 7a2 2 0 0 1 2-2h11v4" />
    <rect x="4" y="7" width="16" height="12" rx="2.5" />
    <circle cx="16" cy="13" r="1.2" />
  </S>
);
export const MenuIcon = (p: P) => (
  <S {...p}>
    <path d="M4 8h16M4 16h16" />
  </S>
);
export const ReceiptIcon = (p: P) => (
  <S {...p}>
    <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
    <path d="M9 8h6M9 12h6M9 16h3" />
  </S>
);
export const ShieldIcon = (p: P) => (
  <S {...p}>
    <path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z" />
    <path d="m9 12 2 2 4-4" />
  </S>
);
export const CodeIcon = (p: P) => (
  <S {...p}>
    <path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14" />
  </S>
);
export const BookIcon = (p: P) => (
  <S {...p}>
    <path d="M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4z" />
    <path d="M5 16a4 4 0 0 1 4-4h10" />
  </S>
);
export const PulseIcon = (p: P) => (
  <S {...p}>
    <path d="M3 12h4l2-5 4 10 2-5h6" />
  </S>
);

export function LogoMark({ size }: { size: number }) {
  return (
    <svg className="logo-mark" viewBox="0 0 32 32" width={size} height={size} aria-hidden="true">
      <path d="M8 2h11l8 8v17a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a3 3 0 0 1 3-3Z" fill="#2f6fe4" />
      <path d="M19 2l8 8h-6a2 2 0 0 1-2-2V2Z" fill="#a9c7fa" />
      <path
        d="M10 15h12M10 19.5h12M10 24h7.5"
        stroke="#fff"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="logo">
      <LogoMark size={36} />
      Ajaia Docs
    </span>
  );
}

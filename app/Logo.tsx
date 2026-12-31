/** The Casebook Media mark, drawn as Casebook's is: ink for the picture, the accent for what's marked on it. */
export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg class="logo" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect class="logo__frame" x="3" y="5" width="26" height="22" rx="3" />
      <path class="logo__mark" d="M12.5 11.2C16 9.2 22 10.4 22.8 14.6C23.6 19 19.6 22 15.4 21.4C10.4 20.7 8.4 13.6 12.5 11.2Z" />
      <circle class="logo__grip" cx="22.4" cy="13" r="2.4" />
    </svg>
  );
}

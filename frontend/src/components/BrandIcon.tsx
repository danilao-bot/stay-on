export function BrandIcon({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M16 3L5 7.8v8.4c0 7 4.7 13.4 11 15 6.3-1.6 11-8 11-15V7.8L16 3z"
        stroke="#1C1917"
        strokeWidth="2.4"
        strokeLinejoin="miter"
      />
      <path
        d="M11 17v-3m5 5v-7m5 5v-3"
        stroke="#3F6254"
        strokeWidth="2.4"
        strokeLinecap="square"
      />
    </svg>
  );
}

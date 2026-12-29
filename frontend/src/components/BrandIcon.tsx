export function BrandIcon({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <rect width="32" height="32" fill="#1C1917" />
      <path
        d="M16 5L7 8.8v6.7c0 5.6 3.84 10.74 9 12 5.16-1.26 9-6.4 9-12V8.8L16 5z"
        stroke="#F3EFE8"
        strokeWidth="2"
      />
      <path
        d="M12 16v-2m4 4v-6m4 4v-2"
        stroke="#6EE7B7"
        strokeWidth="2.2"
        strokeLinecap="square"
      />
    </svg>
  );
}

import type { CSSProperties } from 'react'

type Props = { className?: string; style?: CSSProperties }

export function Logo({ className, style }: Props) {
  return (
    <svg
      viewBox="0 0 100 100"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={style}
      aria-hidden="true"
    >
      <defs>
        <mask id="machine-logo-weave">
          <rect width="100" height="100" fill="white" />
          <rect x="34" y="44" width="32" height="12" fill="black" transform="rotate(-45 50 50)" />
        </mask>
      </defs>
      <g fill="none" stroke="currentColor" strokeWidth={9} strokeLinejoin="round" strokeLinecap="round">
        <rect x="8" y="36" width="84" height="28" rx="14" transform="rotate(45 50 50)" />
        <rect x="8" y="36" width="84" height="28" rx="14" transform="rotate(-45 50 50)" mask="url(#machine-logo-weave)" />
      </g>
    </svg>
  )
}

import type { Hero } from '../core/model'
import { stars } from '../core/model'
const paths: Record<string, string> = {
  map: 'M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15m6-12v15',
  scroll:
    'M6 3h13a2 2 0 0 1 2 2v3h-4V5a2 2 0 0 0-4 0v13a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3v-2h8v2a3 3 0 0 0 3 0M6 3a3 3 0 0 0-3 3v6',
  army: 'M12 3l5 2v5c0 3-5 6-5 6s-5-3-5-6V5z M5 21v-3l4-3m10 6v-3l-4-3M8 21h8',
  flag: 'M5 21V3m1 1c4-3 8 3 14 0l-3 5 3 4c-6 3-10-3-14 0',
  sword:
    'M4 3l4 2 12 14-2 2L5 7z M3 19l11-12m2-3 5-2-2 5-3 1 M2 16l6 6m8-6 6-5',
  coin: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M9 9h6v6H9z',
  grain: 'M8 3h8l-2 4 4 4 2 7-3 3H7l-3-3 2-7 4-4z M9 7h6m-4 5v5m2-5v5',
  city: 'M2 20h20M4 19V9l4 2 4-2 4 2 4-2v10M7 8l5-5 5 5zm3 12v-5h4v5',
  sound: 'M3 9h4l5-4v14l-5-4H3z M15 8q4 4 0 8m3-11q7 7 0 14',
  mute: 'M3 9h4l5-4v14l-5-4H3z M16 9l6 6m0-6-6 6',
  arrow: 'M3 12h17m-6-6 6 6-6 6',
  next: 'M8 5l7 7-7 7',
  time: 'M12 2a10 10 0 1 0 .01 0 M12 5v7l5 3',
  alert: 'M12 3L2 20h20z M12 8v5m0 3v1',
  book: 'M3 5c4-2 6-1 9 1 3-2 5-3 9-1v14c-4-2-6-1-9 1-3-2-5-3-9-1z M12 6v14',
  sun: 'M12 7a5 5 0 1 0 .01 0 M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
  target: 'M12 4a8 8 0 1 0 .01 0M12 1v6m0 10v6M1 12h6m10 0h6',
  bars: 'M4 19v-6h3v6zm6 0V8h3v11zm6 0V3h3v16z',
  crown: 'M2 6l5 4 5-7 5 7 5-4-3 12H5z M5 21h14',
  bolt: 'M14 2L4 14h7l-1 8 10-14h-7z',
  plus: 'M12 4v16M4 12h16',
  minus: 'M4 12h16',
  repeat: 'M3 10a9 9 0 1 1 2 9M2 3v7h7',
}
export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  )
}
export function Emblem({ h }: { h: Hero }) {
  if (h.portraitUrl)
    return <img className="emblem" src={h.portraitUrl} alt="" />
  const type = h.skill ?? 'blade'
  return (
    <svg className={'emblem ' + type} viewBox="0 0 88 88" aria-hidden="true">
      <circle
        cx="44"
        cy="44"
        r="40"
        fill="var(--medal)"
        stroke="var(--rim)"
        strokeWidth="1.4"
      />
      <circle
        cx="44"
        cy="44"
        r="36.6"
        fill="none"
        stroke="var(--rim)"
        strokeWidth=".65"
      />
      <circle
        cx="44"
        cy="44"
        r="32"
        fill="none"
        stroke="var(--rim)"
        strokeWidth=".5"
        strokeDasharray="1 3"
      />
      <g stroke="var(--rim)" fill="none" opacity=".48" strokeWidth="1">
        {[0, 90, 180, 270].map((a) => (
          <path
            key={a}
            transform={'rotate(' + a + ' 44 44)'}
            d="M14 36q4-11 15-16l-4 6 5-2M11 43l3-5 2 4"
          />
        ))}
      </g>
      {type === 'fire' ? (
        <g stroke="#dcc49b" strokeLinejoin="round">
          <path d="M30 70l17-32 3 2-16 32z" fill="#a28151" />
          {Array.from({ length: 7 }, (_, i) => (
            <g key={i} transform={'rotate(' + (-52 + i * 16) + ' 44 52)'}>
              <path
                d="M44 55Q32 39 44 15q9 17 0 40"
                fill={i % 2 ? '#c2c8ae' : '#a3b4a4'}
              />
              <path d="M44 51V22" fill="none" stroke="#586b60" />
            </g>
          ))}
        </g>
      ) : type === 'roar' ? (
        <g transform="rotate(34 44 44)">
          <path d="M42 76V35h4v41" fill="#bc925d" />
          <path
            d="M43 44q-10-10 0-18t2-18q13 10 4 22t-6 14"
            fill="#d9bf94"
            stroke="#f0d3a3"
          />
          <path
            d="M41 40q-8 4-10 16 8-4 12-13m4-1q8 8 7 18 5-12-5-19"
            fill="#b24f35"
          />
        </g>
      ) : (
        <g transform="rotate(37 44 44)">
          <path d="M42.5 78V30H46v48" fill="#bc975e" />
          <path d="M44 7l7 17-7 13-6-12z" fill="#d7dfce" stroke="#e8d8ad" />
          <path d="M44 10v22l5-8z" fill="#79928b" />
          <path d="M39 33q-9 7-6 19l5-6q-1 7 1 10 1-10 6-20" fill="#c15d42" />
          <path d="M38 33h12m-11 3h10" stroke="#eac38a" strokeWidth="2" />
        </g>
      )}
      <path d="M40 5l4-3 4 3-4 3zM40 83l4-3 4 3-4 3z" fill="var(--rim)" />
    </svg>
  )
}
export function Stars({ h }: { h: Hero }) {
  return (
    <span className="stars" aria-label={stars(h.rating) + '星'}>
      {'★'.repeat(stars(h.rating))}
    </span>
  )
}

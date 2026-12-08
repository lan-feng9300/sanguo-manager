const portraits: Record<string, string> = {
  赵云: '/art/zhao-yun.jpg',
  张飞: '/art/zhang-fei.jpg',
  诸葛亮: '/art/zhuge-liang.jpg',
  曹操: '/art/cao-cao.jpg',
}

export function Portrait({ name, url }: { name: string; url?: string }) {
  const src = url ?? portraits[name]
  if (src)
    return (
      <img
        className="officer-art"
        src={src}
        alt={name + '立绘'}
        draggable={false}
      />
    )
  return (
    <svg
      className="officer-art iron-officer"
      viewBox="0 0 280 340"
      role="img"
      aria-label={name + '将领剪影'}
      preserveAspectRatio="xMidYMid slice"
    >
      <circle
        cx="140"
        cy="135"
        r="94"
        fill="none"
        stroke="#967c4c"
        opacity=".32"
      />
      <circle
        cx="140"
        cy="135"
        r="87"
        fill="none"
        stroke="#967c4c"
        opacity=".18"
      />
      <g
        fill="#20201d"
        stroke="#ac9162"
        strokeLinejoin="round"
        strokeWidth="1.7"
      >
        <path d="M108 91q0-31 28-36-8-21 9-36 0 21 14 29l-3 10q26 9 26 35l10 22-23-5-6 37-16 22-24-9-13-42-19 1z" />
        <path d="M100 101q34-14 74-7l-5 10-60 10zM130 151l20 17 19-21 16 20 29 10 24 39 38 111H10l20-86 27-52 39-19 16-20z" />
        <path d="M52 191l40-22 20 13-9 30-53 16-19-10zm125-24 35 10 28 30-5 18-48-14-22-27zM110 183l31 14 27-13-21 46z" />
      </g>
      <g stroke="#786643" fill="none">
        {[0, 1, 2, 3, 4].map((i) => (
          <path key={i} d={'M66 ' + (228 + i * 14) + 'l73 24 70-26'} />
        ))}
      </g>
    </svg>
  )
}

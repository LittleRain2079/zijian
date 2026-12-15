import type { ReactNode, SVGProps } from 'react'

// 一组手绘的线性图标，统一 24×24、圆角线帽，不依赖图标库。

export type IconName =
  | 'play'
  | 'pause'
  | 'stop'
  | 'volume'
  | 'plus'
  | 'minus'
  | 'print'
  | 'book'
  | 'help'
  | 'close'
  | 'check'
  | 'chevron'
  | 'star'
  | 'starFill'
  | 'arrowLeft'
  | 'arrowRight'
  | 'refresh'
  | 'upload'
  | 'focus'
  | 'trash'
  | 'timer'
  | 'backspace'
  | 'list'
  | 'copy'
  | 'download'
  | 'user'
  | 'group'

const solid = { fill: 'currentColor', stroke: 'none' }

const PATHS: Record<IconName, ReactNode> = {
  play: <path d="M8 4.8v14.4a.6.6 0 0 0 .92.5l11.2-7.2a.6.6 0 0 0 0-1L8.92 4.3a.6.6 0 0 0-.92.5z" {...solid} />,
  pause: (
    <>
      <rect x="6" y="4.5" width="4.2" height="15" rx="1.2" {...solid} />
      <rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2" {...solid} />
    </>
  ),
  stop: <rect x="5.5" y="5.5" width="13" height="13" rx="2.2" {...solid} />,
  volume: (
    <>
      <path d="M4 9.5v5a1 1 0 0 0 1 1h2.6l4.2 3.3a.6.6 0 0 0 1-.5V5.7a.6.6 0 0 0-1-.5L7.6 8.5H5a1 1 0 0 0-1 1z" />
      <path d="M16 9a4.2 4.2 0 0 1 0 6" />
      <path d="M18.6 6.6a7.6 7.6 0 0 1 0 10.8" />
    </>
  ),
  plus: (
    <>
      <path d="M12 5.5v13" />
      <path d="M5.5 12h13" />
    </>
  ),
  minus: <path d="M5.5 12h13" />,
  print: (
    <>
      <path d="M7 8.5V4.5h10v4" />
      <rect x="4" y="8.5" width="16" height="8" rx="2" />
      <rect x="7.5" y="13.5" width="9" height="6" rx="1" />
    </>
  ),
  book: (
    <>
      <path d="M4.5 5.5A1.5 1.5 0 0 1 6 4h4a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H6a1.5 1.5 0 0 1-1.5-1.5z" />
      <path d="M19.5 5.5A1.5 1.5 0 0 0 18 4h-4a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h4a1.5 1.5 0 0 0 1.5-1.5z" />
    </>
  ),
  help: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2.9-1.2 1.8" />
      <path d="M12 16.8v.2" />
    </>
  ),
  close: (
    <>
      <path d="M6 6l12 12" />
      <path d="M18 6L6 18" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  chevron: <path d="M7 9.5l5 5 5-5" />,
  star: <path d="M12 4l2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z" />,
  starFill: <path d="M12 4l2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z" {...solid} />,
  arrowLeft: (
    <>
      <path d="M19 12H5.5" />
      <path d="M11 6l-6 6 6 6" />
    </>
  ),
  arrowRight: (
    <>
      <path d="M5 12h13.5" />
      <path d="M13 6l6 6-6 6" />
    </>
  ),
  refresh: (
    <>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M19.5 4.5v3.6h-3.6" />
    </>
  ),
  upload: (
    <>
      <path d="M12 15.5V4.5" />
      <path d="M7.5 9L12 4.5 16.5 9" />
      <path d="M5 15v3.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V15" />
    </>
  ),
  focus: (
    <>
      <rect x="4.5" y="9.5" width="15" height="5" rx="1.5" {...solid} />
      <path d="M4.5 5.5h15M4.5 18.5h15" strokeDasharray="2.5 2.5" />
    </>
  ),
  trash: (
    <>
      <path d="M5 7h14" />
      <path d="M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2" />
      <path d="M6.5 7l.8 11.3a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4L17.5 7" />
      <path d="M10.3 10.5v5.5M13.7 10.5v5.5" />
    </>
  ),
  timer: (
    <>
      <circle cx="12" cy="13" r="7.5" />
      <path d="M12 9.5V13l2.5 1.8" />
      <path d="M9.5 3.5h5" />
    </>
  ),
  backspace: (
    <>
      <path d="M9 5.5h9.5A1.5 1.5 0 0 1 20 7v10a1.5 1.5 0 0 1-1.5 1.5H9L3.2 12z" />
      <path d="M11.5 9.5l5 5M16.5 9.5l-5 5" />
    </>
  ),
  list: (
    <>
      <path d="M8.5 6.5h11M8.5 12h11M8.5 17.5h11" />
      <path d="M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" />
    </>
  ),
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="1.8" />
      <path d="M15.5 8.5V6.3a1.8 1.8 0 0 0-1.8-1.8H6.3a1.8 1.8 0 0 0-1.8 1.8v7.4a1.8 1.8 0 0 0 1.8 1.8h2.2" />
    </>
  ),
  download: (
    <>
      <path d="M12 4.5v11" />
      <path d="M7.5 11l4.5 4.5 4.5-4.5" />
      <path d="M5 15v3.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V15" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="7.8" r="3.4" />
      <path d="M5.5 19.6a6.5 6.5 0 0 1 13 0" />
    </>
  ),
  group: (
    <>
      <circle cx="8.6" cy="8" r="3" />
      <path d="M3.4 19.2a5.2 5.2 0 0 1 10.4 0" />
      <circle cx="16.4" cy="9" r="2.4" />
      <path d="M16 14.6a5 5 0 0 1 4.6 4.6" />
    </>
  ),
}

export function Icon({ name, ...rest }: { name: IconName } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...rest}
      className={rest.className ?? 'icon'}
    >
      {PATHS[name]}
    </svg>
  )
}

// src/ui/src/components/icons.jsx — единый набор inline-SVG иконок панели (M34.1).
//
// Никаких икон-пакетов и веб-шрифтов (CSP `default-src 'none'` + бандл): только
// монохромные SVG на `currentColor`, наследующие цвет от текста. Геометрия — viewBox 24,
// обводка stroke-width 1.75, размер через проп `size` (дефолт 18). Проводка в сайдбар/рейл —
// M34.2. Иконки декоративные → `aria-hidden` (лейбл несёт текст рядом).

/** Общая обёртка: задаёт viewBox/обводку/размер; каждая иконка отдаёт только свои фигуры. */
function Svg({ size = 18, children, ...rest }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.75"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  );
}

// — Навигация (порядок сайдбара) —
export const IconDashboard = (p) => (
  <Svg {...p}>
    <rect x="3" y="3" width="7" height="7" rx="1" />
    <rect x="14" y="3" width="7" height="7" rx="1" />
    <rect x="3" y="14" width="7" height="7" rx="1" />
    <rect x="14" y="14" width="7" height="7" rx="1" />
  </Svg>
);

export const IconAccounts = (p) => (
  <Svg {...p}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20c0-3.3 2.9-5.5 6.5-5.5s6.5 2.2 6.5 5.5" />
    <path d="M16.5 4.6a3.5 3.5 0 0 1 0 6.8" />
    <path d="M17.5 15.1c2.3.6 4 2.5 4 4.9" />
  </Svg>
);

export const IconTasks = (p) => (
  <Svg {...p}>
    <line x1="4" y1="8" x2="20" y2="8" />
    <line x1="4" y1="16" x2="20" y2="16" />
    <circle cx="9" cy="8" r="2" />
    <circle cx="15" cy="16" r="2" />
  </Svg>
);

export const IconHistory = (p) => (
  <Svg {...p}>
    <path d="M3.5 12a8.5 8.5 0 1 0 2.7-6.2" />
    <polyline points="3 4 3 7.5 6.5 7.5" />
    <polyline points="12 7.5 12 12 15.5 14" />
  </Svg>
);

export const IconSettings = (p) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1" />
  </Svg>
);

// Вход/онбординг: дверь справа + стрелка внутрь (проводка сайдбара — M34.2).
export const IconLogin = (p) => (
  <Svg {...p}>
    <path d="M14 3.5h4a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5h-4" />
    <polyline points="10 8 14 12 10 16" />
    <line x1="14" y1="12" x2="3" y2="12" />
  </Svg>
);

// — Статусы и действия —
export const IconLiveDot = ({ size = 18, ...rest }) => (
  <Svg size={size} {...rest}>
    <circle cx="12" cy="12" r="5" fill="currentColor" stroke="none" />
  </Svg>
);

export const IconStart = (p) => (
  <Svg {...p}>
    <polygon points="7 5 19 12 7 19" fill="currentColor" stroke="none" />
  </Svg>
);

export const IconStop = (p) => (
  <Svg {...p}>
    <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none" />
  </Svg>
);

// — Управление UI —
export const IconChevron = (p) => (
  <Svg {...p}>
    <polyline points="14 6 8 12 14 18" />
  </Svg>
);

export const IconExternal = (p) => (
  <Svg {...p}>
    <path d="M14 4h6v6" />
    <path d="M20 4l-8 8" />
    <path d="M18 13.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5.5" />
  </Svg>
);

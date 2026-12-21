/** Shows the main gesture once: circle something, the note lands beside it. */

import { useI18n } from '../../i18n';

export function NoteDemo() {
  const t = useI18n((state) => state.t);
  return (
    <svg viewBox="0 0 400 176" className="w-full" role="img" aria-label={t.home.demoAlt}>
      <rect width="400" height="176" rx="14" className="fill-surface-700" />
      <g className="fill-surface-500">
        <rect x="28" y="28" width="84" height="10" rx="5" />
        <rect x="28" y="52" width="150" height="7" rx="3.5" />
        <rect x="28" y="68" width="128" height="7" rx="3.5" />
        <rect x="28" y="84" width="140" height="7" rx="3.5" />
        <rect x="28" y="126" width="96" height="7" rx="3.5" />
        <rect x="28" y="142" width="118" height="7" rx="3.5" />
      </g>
      <rect x="246" y="45" width="92" height="30" rx="8" className="fill-content-muted" />
      <rect x="268" y="57" width="48" height="6" rx="3" className="fill-content-primary" />
      <ellipse
        cx="292"
        cy="60"
        rx="66"
        ry="33"
        pathLength="1"
        fill="none"
        strokeWidth="3"
        strokeLinecap="round"
        className="demo-mark stroke-mark"
      />
      <g className="demo-label">
        <rect x="212" y="104" width="160" height="30" rx="7" className="fill-mark" />
        <text x="292" y="124" textAnchor="middle" className="fill-white text-[13px] font-bold">
          {t.home.demoNote}
        </text>
      </g>
    </svg>
  );
}

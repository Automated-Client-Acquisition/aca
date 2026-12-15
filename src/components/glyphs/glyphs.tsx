import { useId, type ReactNode } from "react";

/**
 * ACA's own icon set. Drawn on a 24px grid in the current text color, in layers of opacity, with
 * shapes knocked out through a mask so the tile shows through. Always sit one on a <GlyphTile>.
 */
export type GlyphProps = { className?: string };
type P = GlyphProps;

/** overlay is drawn after the masked layer, so it can sit inside a cutout. */
function Glyph({ className, cutouts, overlay, children }: P & { cutouts?: ReactNode; overlay?: ReactNode; children: ReactNode }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 24 24" fill={`url(#f${id})`} aria-hidden className={className}>
      <defs>
        {/* Lit from above: full color at the top, a touch of the tile through at the bottom. */}
        <linearGradient id={`f${id}`} x1="0" y1="2" x2="0" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="currentColor" />
          <stop offset="1" stopColor="currentColor" stopOpacity=".8" />
        </linearGradient>
        {cutouts && (
          <mask id={`m${id}`} maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">
            <rect width="24" height="24" fill="#fff" />
            <g fill="#000" stroke="#000">{cutouts}</g>
          </mask>
        )}
      </defs>
      <g mask={cutouts ? `url(#m${id})` : undefined}>{children}</g>
      {overlay}
    </svg>
  );
}

/** Rising bars under a trend arrow: a fintech growing its revenue. */
export function GrowthGlyph(p: P) {
  return (
    <Glyph {...p}>
      <rect x="4" y="15" width="3.6" height="5.5" rx="1.1" opacity=".5" />
      <rect x="10.2" y="12.4" width="3.6" height="8.1" rx="1.1" opacity=".72" />
      <rect x="16.4" y="9.6" width="3.6" height="10.9" rx="1.1" />
      <path d="M4 10.4 9.2 6.2l3.2 2.3L19 3.6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15.6 3.3H19.3V7" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
    </Glyph>
  );
}

/** A founder with a spark: someone who started something. */
export function FounderGlyph(p: P) {
  return (
    <Glyph {...p}>
      <path d="M3.4 20.2a6.6 6.6 0 0 1 13.2 0c0 .5-.4.8-.8.8H4.2a.8.8 0 0 1-.8-.8Z" opacity=".62" />
      <circle cx="10" cy="8.6" r="3.9" />
      <path d="M18.6 2.2c.2 0 .3.1.4.3l.8 1.9 1.9.8c.4.2.4.6 0 .8l-1.9.8-.8 1.9c-.2.4-.6.4-.8 0l-.8-1.9-1.9-.8c-.4-.2-.4-.6 0-.8l1.9-.8.8-1.9c.1-.2.2-.3.4-.3Z" />
    </Glyph>
  );
}

/** An employee badge on its clip: people teams. */
export function BadgeGlyph(p: P) {
  return (
    <Glyph {...p} cutouts={<rect x="10" y="4.2" width="4" height="1.6" rx=".8" stroke="none" />}>
      <rect x="4" y="5.4" width="16" height="16" rx="3.2" opacity=".45" />
      <rect x="8.6" y="2.6" width="6.8" height="4.8" rx="1.6" />
      <circle cx="12" cy="11.9" r="2.7" />
      <path d="M7.4 18.6a4.6 4.6 0 0 1 9.2 0c0 .4-.3.7-.7.7H8.1a.7.7 0 0 1-.7-.7Z" />
    </Glyph>
  );
}

/** A calculator: accounting firms. */
export function LedgerGlyph(p: P) {
  return (
    <Glyph {...p}>
      <rect x="4.6" y="2.4" width="14.8" height="19.2" rx="3.2" opacity=".45" />
      <rect x="7.2" y="5" width="9.6" height="4.2" rx="1.2" />
      {[8.7, 12].flatMap((x) => [12.6, 15.6, 18.6].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.15" />))}
      <circle cx="15.3" cy="12.6" r="1.15" />
      <rect x="14.15" y="14.45" width="2.3" height="5.3" rx="1.15" />
    </Glyph>
  );
}

/** A shopping bag with a spark cut through it: agencies that build stores. */
export function StoreGlyph(p: P) {
  return (
    <Glyph {...p} cutouts={<path stroke="none" d="M12 10.6c.15 0 .27.09.32.23l.62 1.63 1.63.62c.3.11.3.53 0 .64l-1.63.62-.62 1.63c-.11.3-.53.3-.64 0l-.62-1.63-1.63-.62c-.3-.11-.3-.53 0-.64l1.63-.62.62-1.63c.05-.14.17-.23.32-.23Z" />}>
      <path d="M8.9 7.4V6.3a3.1 3.1 0 0 1 6.2 0v1.1" fill="none" stroke="currentColor" strokeOpacity=".7" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M6.5 7h11a1.1 1.1 0 0 1 1.1 1l1.2 11.7a1.2 1.2 0 0 1-1.2 1.3H5.4a1.2 1.2 0 0 1-1.2-1.3L5.4 8a1.1 1.1 0 0 1 1.1-1Z" />
    </Glyph>
  );
}

/** A browser window with an app inside: software companies. */
export function AppWindowGlyph(p: P) {
  return (
    <Glyph
      {...p}
      cutouts={
        <g stroke="none">
          <rect x="6.3" y="11.3" width="3.4" height="5.4" rx=".8" />
          <rect x="11.2" y="11.3" width="6.4" height="1.5" rx=".75" />
          <rect x="11.2" y="14" width="4.4" height="1.5" rx=".75" />
        </g>
      }
    >
      <rect x="2.4" y="3.8" width="19.2" height="16.4" rx="3.2" opacity=".45" />
      <circle cx="5.4" cy="6.9" r=".85" />
      <circle cx="7.8" cy="6.9" r=".85" opacity=".75" />
      <circle cx="10.2" cy="6.9" r=".85" opacity=".5" />
      <rect x="4.6" y="9.6" width="14.8" height="8.6" rx="1.6" />
    </Glyph>
  );
}

/* Search filter sections */

/** A briefcase with its strap and clasp: the job. */
export function BriefcaseGlyph(p: P) {
  return (
    <Glyph {...p} cutouts={<rect x="2" y="12.3" width="20" height="1.7" stroke="none" />} overlay={<rect x="10.5" y="11" width="3" height="4.3" rx="1" />}>
      <path d="M9 7.6V5.9A1.9 1.9 0 0 1 10.9 4h2.2A1.9 1.9 0 0 1 15 5.9v1.7" fill="none" stroke="currentColor" strokeOpacity=".7" strokeWidth="2" />
      <rect x="2.8" y="7.4" width="18.4" height="13.2" rx="3" />
    </Glyph>
  );
}

/** Two office towers, the front one lit: the company. */
export function BuildingGlyph(p: P) {
  return (
    <Glyph
      {...p}
      cutouts={
        <g stroke="none">
          {[6.2, 9.8].flatMap((x) => [6.4, 9.9, 13.4].map((y) => <rect key={`${x}-${y}`} x={x} y={y} width="2" height="2" rx=".5" />))}
          <rect x="7.6" y="17" width="2.8" height="4" rx=".6" />
        </g>
      }
    >
      <rect x="13" y="8.6" width="8.2" height="12.4" rx="1.8" opacity=".45" />
      <rect x="3.2" y="3" width="11.6" height="18" rx="2.2" />
    </Glyph>
  );
}

/** A globe: what the company says it does, on its site and profile. */
export function GlobeGlyph(p: P) {
  return (
    <Glyph
      {...p}
      cutouts={
        <g fill="none" strokeWidth="1.5">
          <ellipse cx="12" cy="12" rx="3.7" ry="8.8" />
          <path d="M3.4 12h17.2" />
        </g>
      }
    >
      <circle cx="12" cy="12" r="9.2" />
    </Glyph>
  );
}

/** A radar with its sweep and a blip: signals. */
export function RadarGlyph(p: P) {
  return (
    <Glyph {...p}>
      <circle cx="12" cy="12" r="9.4" opacity=".32" />
      <circle cx="12" cy="12" r="6.2" opacity=".45" />
      <path d="M12 12V2.6a9.4 9.4 0 0 1 8.5 5.4Z" opacity=".8" />
      <circle cx="12" cy="12" r="2.6" />
      <circle cx="16.6" cy="6.9" r="1.5" />
    </Glyph>
  );
}

/** A map pin over its shadow: location. */
export function PinGlyph(p: P) {
  return (
    <Glyph {...p} cutouts={<circle cx="12" cy="9.4" r="2.6" stroke="none" />}>
      <ellipse cx="12" cy="20.8" rx="5.4" ry="1.6" opacity=".45" />
      <path d="M12 2.4a7.1 7.1 0 0 1 7.1 7.1c0 4.5-4.6 8.9-6.2 10.3a1.4 1.4 0 0 1-1.8 0C9.5 18.4 4.9 14 4.9 9.5A7.1 7.1 0 0 1 12 2.4Z" />
    </Glyph>
  );
}

/** An envelope with its flap: contact data. */
export function EnvelopeGlyph(p: P) {
  return (
    <Glyph {...p} cutouts={<path d="M3.6 7.4 12 13.2l8.4-5.8" fill="none" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />}>
      <rect x="2.4" y="4.8" width="19.2" height="14.4" rx="3" />
    </Glyph>
  );
}

/* App concepts: nav items and page headers. See concepts.ts for which glyph and tone each one uses. */

const STROKE = { fill: "none", stroke: "currentColor", strokeLinecap: "round", strokeLinejoin: "round" } as const;

/** A target with a dart in it: strategy. */
export function TargetGlyph(p: P) {
  return (
    <Glyph {...p} overlay={<><path d="M12 12 19.2 4.8" {...STROKE} strokeWidth="1.9" /><path d="M16.6 3.6h3.8v3.8" {...STROKE} strokeWidth="1.9" /></>}>
      <circle cx="12" cy="12" r="9.3" opacity=".32" />
      <circle cx="12" cy="12" r="6.2" opacity=".6" />
      <circle cx="12" cy="12" r="3" />
    </Glyph>
  );
}

/** A calendar page with one day marked: the content calendar. */
export function CalendarGlyph(p: P) {
  return (
    <Glyph {...p}>
      <rect x="3" y="4.6" width="18" height="16.6" rx="3" opacity=".45" />
      <path d="M3 7.6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v2.6H3Z" />
      <rect x="7" y="2.4" width="2.2" height="4.6" rx="1.1" />
      <rect x="14.8" y="2.4" width="2.2" height="4.6" rx="1.1" />
      {[6.4, 10.9].flatMap((x) => [12.6, 16.4].map((y) => <rect key={`${x}-${y}`} x={x} y={y} width="2.6" height="2.6" rx=".8" opacity=".85" />))}
      <rect x="15.2" y="12.4" width="3.4" height="6.8" rx="1.1" />
    </Glyph>
  );
}

/** Three steps wired together: an automation. */
export function FlowGlyph(p: P) {
  return (
    <Glyph {...p}>
      <path d="M10 5.6h4M6.5 8.2v8.3a2 2 0 0 0 2 2H14" {...STROKE} strokeWidth="1.7" strokeOpacity=".65" />
      <rect x="2.6" y="3" width="7.8" height="5.2" rx="1.7" />
      <rect x="13.6" y="3" width="7.8" height="5.2" rx="1.7" opacity=".55" />
      <rect x="13.6" y="15.9" width="7.8" height="5.2" rx="1.7" />
    </Glyph>
  );
}

/** A horseshoe magnet: lead magnets. */
export function MagnetGlyph(p: P) {
  return (
    <Glyph {...p} cutouts={<rect x="3" y="6.4" width="18" height="1.5" stroke="none" />}>
      <path d="M4.4 3.6a1 1 0 0 1 1-1h3.4a1 1 0 0 1 1 1v7.6a2.2 2.2 0 0 0 4.4 0V3.6a1 1 0 0 1 1-1h3.4a1 1 0 0 1 1 1v7.6a7.6 7.6 0 0 1-15.2 0Z" />
    </Glyph>
  );
}

/** Two speech bubbles, the front one typing: the inbox. */
export function ChatGlyph(p: P) {
  return (
    <Glyph {...p} cutouts={<g stroke="none">{[6.6, 9.6, 12.6].map((x) => <circle key={x} cx={x} cy="9" r="1.05" />)}</g>}>
      <path d="M10.4 9.6h9.1a2.5 2.5 0 0 1 2.5 2.5v5a2.5 2.5 0 0 1-2.5 2.5h-.6v2.3l-3-2.3h-5.5A2.5 2.5 0 0 1 7.9 17v-4.9a2.5 2.5 0 0 1 2.5-2.6Z" opacity=".45" />
      <path d="M4.5 3.2h10.2a2.5 2.5 0 0 1 2.5 2.5v6.6a2.5 2.5 0 0 1-2.5 2.5H9.2L5.6 17.6v-2.8H4.5A2.5 2.5 0 0 1 2 12.3V5.7a2.5 2.5 0 0 1 2.5-2.5Z" />
    </Glyph>
  );
}

/** Two people, one in front: an audience. */
export function PeopleGlyph(p: P) {
  return (
    <Glyph {...p}>
      <circle cx="16.4" cy="8" r="3.1" opacity=".45" />
      <path d="M11.2 20.2a5.6 5.6 0 0 1 11.2 0c0 .4-.3.8-.8.8h-9.6a.8.8 0 0 1-.8-.8Z" opacity=".45" />
      <circle cx="9" cy="8.4" r="3.7" />
      <path d="M2.4 20.2a6.6 6.6 0 0 1 13.2 0c0 .5-.4.8-.8.8H3.2a.8.8 0 0 1-.8-.8Z" />
    </Glyph>
  );
}

/** A table with its header row and first column: tables. */
export function GridGlyph(p: P) {
  return (
    <Glyph {...p}>
      <rect x="2.5" y="3.5" width="19" height="17" rx="3" opacity=".42" />
      <path d="M2.5 6.5a3 3 0 0 1 3-3h13a3 3 0 0 1 3 3v1.9h-19Z" />
      <path d="M2.5 8.4h5.2v12.1H5.5a3 3 0 0 1-3-3Z" />
      {[10.3, 14.7].flatMap((y) => [[9.4, 5.3], [15.8, 4.2]].map(([x, w]) => <rect key={`${x}-${y}`} x={x} y={y} width={w} height="3" rx=".7" opacity=".9" />))}
    </Glyph>
  );
}

/** A friendly robot head: AI agents. */
export function BotGlyph(p: P) {
  return (
    <Glyph
      {...p}
      cutouts={<g stroke="none"><circle cx="9" cy="13.2" r="1.6" /><circle cx="15" cy="13.2" r="1.6" /><rect x="9.6" y="16.3" width="4.8" height="1.3" rx=".65" /></g>}
      overlay={<circle cx="12" cy="3.1" r="1.6" />}
    >
      <path d="M12 7.2V4.4" {...STROKE} strokeWidth="1.8" strokeOpacity=".7" />
      <rect x="1.8" y="11" width="2.6" height="4.6" rx="1.3" opacity=".5" />
      <rect x="19.6" y="11" width="2.6" height="4.6" rx="1.3" opacity=".5" />
      <rect x="4" y="7" width="16" height="13" rx="4.2" />
    </Glyph>
  );
}

/** Two coins, the front one struck with a dollar sign: deals and their value. */
export function CoinsGlyph(p: P) {
  return (
    <Glyph
      {...p}
      cutouts={
        <g transform="translate(10.4 13.6) scale(.78) translate(-12 -12)" fill="none" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14.6 9.4c-.5-.9-1.5-1.4-2.7-1.4-1.6 0-2.8.8-2.8 2.1s1.3 1.7 2.8 2 3 .8 3 2.2-1.3 2.2-3 2.2c-1.3 0-2.4-.5-2.9-1.5M12 6.2v1.8M12 16.3v1.8" />
        </g>
      }
    >
      <circle cx="15.4" cy="9.2" r="6.6" opacity=".45" />
      <circle cx="10.4" cy="13.6" r="7.8" />
    </Glyph>
  );
}

/** A gear: settings. */
export function GearGlyph(p: P) {
  return (
    <Glyph {...p} cutouts={<circle cx="12" cy="12" r="2.9" stroke="none" />}>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <rect key={a} x="10.4" y="1.9" width="3.2" height="4.6" rx="1.1" transform={`rotate(${a} 12 12)`} />)}
      <circle cx="12" cy="12" r="7" />
    </Glyph>
  );
}

/** A book with its ribbon: prompt and skill libraries. */
export function BookGlyph(p: P) {
  return (
    <Glyph {...p} cutouts={<g stroke="none"><rect x="6.9" y="2.6" width="1.3" height="17.6" /><path d="M12 2.6h3.4v6.2l-1.7-1.3-1.7 1.3Z" /></g>}>
      <rect x="6.2" y="3.6" width="14.4" height="18" rx="2.2" opacity=".45" />
      <rect x="3.6" y="2.6" width="14" height="17.6" rx="2.2" />
    </Glyph>
  );
}

/** Rows of people: a lead list. */
export function ListGlyph(p: P) {
  return (
    <Glyph {...p}>
      {[5.5, 12, 18.5].map((y, i) => (
        <g key={y} opacity={i === 0 ? 1 : i === 1 ? 0.7 : 0.45}>
          <circle cx="5" cy={y} r="2.2" />
          <rect x="9" y={y - 1.5} width="12.4" height="3" rx="1.5" />
        </g>
      ))}
    </Glyph>
  );
}

/** A shield with a tick: rules that guard what gets sent. */
export function ShieldGlyph(p: P) {
  return (
    <Glyph {...p} cutouts={<path d="M8.6 12.1 11 14.5l4.5-4.6" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}>
      <path d="M11.4 2.7a1.6 1.6 0 0 1 1.2 0l6.1 2.4a1.4 1.4 0 0 1 .9 1.3v4.9c0 4.4-3 8.1-7.1 10a1.2 1.2 0 0 1-1 0c-4.1-1.9-7.1-5.6-7.1-10V6.4a1.4 1.4 0 0 1 .9-1.3Z" />
    </Glyph>
  );
}

/** Three stacked layers: blueprints. */
export function LayersGlyph(p: P) {
  return (
    <Glyph {...p}>
      <path d="M2.9 16.3 12 20.9l9.1-4.6-2.5-1.3L12 18.3 5.4 15Z" opacity=".4" />
      <path d="M2.9 11.8 12 16.4l9.1-4.6-2.5-1.3L12 13.8 5.4 10.5Z" opacity=".65" />
      <path d="M11.3 2.6a1.5 1.5 0 0 1 1.4 0l7.9 4a.8.8 0 0 1 0 1.4l-7.9 4a1.5 1.5 0 0 1-1.4 0L3.4 8a.8.8 0 0 1 0-1.4Z" />
    </Glyph>
  );
}

/** A clipboard with ticked rows: work to do. */
export function ChecklistGlyph(p: P) {
  return (
    <Glyph {...p}>
      <rect x="3.8" y="4" width="16.4" height="18" rx="3" opacity=".45" />
      <rect x="8.3" y="2.2" width="7.4" height="4.2" rx="1.6" />
      <path d="M7 11.2 8.3 12.5 10.4 10.2M7 16.4 8.3 17.7 10.4 15.4" {...STROKE} strokeWidth="1.7" />
      <rect x="12" y="10.4" width="5.6" height="2" rx="1" />
      <rect x="12" y="15.6" width="4.2" height="2" rx="1" />
    </Glyph>
  );
}

/** A database cylinder: enrichment and stored data. */
export function DatabaseGlyph(p: P) {
  return (
    <Glyph
      {...p}
      cutouts={<g fill="none" strokeWidth="1.4"><ellipse cx="12" cy="5.6" rx="8" ry="2.9" /><path d="M4 11.6c0 1.6 3.6 2.9 8 2.9s8-1.3 8-2.9M4 16.8c0 1.6 3.6 2.9 8 2.9s8-1.3 8-2.9" /></g>}
    >
      <path d="M4 5.6c0-1.6 3.6-2.9 8-2.9s8 1.3 8 2.9v12.8c0 1.6-3.6 2.9-8 2.9s-8-1.3-8-2.9Z" />
    </Glyph>
  );
}

/** Rising bars on a baseline: analytics and reports. */
export function ChartGlyph(p: P) {
  return (
    <Glyph {...p}>
      <rect x="2.6" y="19.4" width="18.8" height="1.8" rx=".9" opacity=".5" />
      <rect x="4.2" y="11.6" width="4" height="6.6" rx="1.2" opacity=".55" />
      <rect x="10" y="7.6" width="4" height="10.6" rx="1.2" opacity=".78" />
      <rect x="15.8" y="3" width="4" height="15.2" rx="1.2" />
    </Glyph>
  );
}

/** A clock with a spark: posting that runs itself. */
export function AutopilotGlyph(p: P) {
  return (
    <Glyph
      {...p}
      cutouts={<path d="M10.6 8.4v4.6l3 1.9" fill="none" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}
      overlay={<path d="M19.2 1.8c.2 0 .3.1.4.3l.7 1.7 1.7.7c.4.2.4.6 0 .8l-1.7.7-.7 1.7c-.2.4-.6.4-.8 0l-.7-1.7-1.7-.7c-.4-.2-.4-.6 0-.8l1.7-.7.7-1.7c.1-.2.2-.3.4-.3Z" />}
    >
      <circle cx="10.6" cy="13.2" r="8.6" />
    </Glyph>
  );
}

/** Two envelopes in a row: an email sequence. */
export function SequenceGlyph(p: P) {
  return (
    <Glyph {...p} cutouts={<path d="M3.6 10.6 10.2 15.2l6.6-4.6" fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />}>
      <rect x="6.4" y="3" width="15.2" height="11.2" rx="2.6" opacity=".45" />
      <rect x="2.4" y="8.6" width="15.6" height="12" rx="2.6" />
    </Glyph>
  );
}

/** A cloud: Microsoft 365 tenants and other hosted accounts. */
export function CloudGlyph(p: P) {
  return (
    <Glyph {...p}>
      <circle cx="17.4" cy="10.4" r="3.6" opacity=".45" />
      <circle cx="7.6" cy="15" r="4.6" />
      <circle cx="12.8" cy="11.2" r="5.8" />
      <circle cx="17.6" cy="15.6" r="4" />
      <rect x="7.6" y="15" width="10" height="4.6" />
    </Glyph>
  );
}

/** A terminal window with a prompt: skills Claude can run. */
export function TerminalGlyph(p: P) {
  return (
    <Glyph
      {...p}
      cutouts={<g strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M6.6 9.4 9.6 12l-3 2.6" fill="none" /><path d="M11.8 15h5" fill="none" /></g>}
    >
      <rect x="2.4" y="4" width="19.2" height="16" rx="3.2" />
    </Glyph>
  );
}

/** A bookmark with a spark cut through it: saved content. */
export function BookmarkGlyph(p: P) {
  return (
    <Glyph {...p} cutouts={<path stroke="none" d="M12 6.4c.15 0 .27.09.32.23l.62 1.63 1.63.62c.3.11.3.53 0 .64l-1.63.62-.62 1.63c-.11.3-.53.3-.64 0l-.62-1.63-1.63-.62c-.3-.11-.3-.53 0-.64l1.63-.62.62-1.63c.05-.14.17-.23.32-.23Z" />}>
      <path d="M5.6 4.6a2.2 2.2 0 0 1 2.2-2.2h8.4a2.2 2.2 0 0 1 2.2 2.2v16c0 .8-.9 1.2-1.5.8L12 18l-4.9 3.4c-.6.4-1.5 0-1.5-.8Z" />
    </Glyph>
  );
}

/** A funnel narrowing into a list: list building. */
export function FunnelGlyph(p: P) {
  return (
    <Glyph {...p}>
      <path d="M3.3 3.4h17.4a.9.9 0 0 1 .8 1.4L19.7 8H4.3L2.5 4.8a.9.9 0 0 1 .8-1.4Z" />
      <path d="M5.4 9.8h13.2l-2.3 4H7.7Z" opacity=".72" />
      <path d="M8.8 15.6h6.4l-1.7 3H10.5Z" opacity=".5" />
      <rect x="10.2" y="19.6" width="3.6" height="2.4" rx="1" />
    </Glyph>
  );
}

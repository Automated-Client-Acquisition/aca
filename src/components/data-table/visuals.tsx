import { useState } from "react";
import { Linkedin } from "lucide-react";
import { cn } from "@/lib/utils";

/** Small visual atoms shared by the Find pages and the table grid. */

const hash = (s: string) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
export const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
export const cleanDomain = (v: string) => v.trim().replace(/^https?:\/\//i, "").replace(/^www\./i, "").split(/[/?#]/)[0].toLowerCase();

/** Round initials avatar with a two-tone gradient picked from the name. */
export function PersonAvatar({ name, size = 28, className }: { name: string; size?: number; className?: string }) {
  const h = hash(name) % 360;
  return (
    <span aria-hidden className={cn("grid shrink-0 select-none place-items-center rounded-full font-semibold text-white shadow-sm", className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38), background: `linear-gradient(140deg, hsl(${h} 72% 64%), hsl(${(h + 38) % 360} 58% 44%))` }}>
      {initials(name)}
    </span>
  );
}

/** Official marks we ship, for domains whose favicon is missing or wrong. */
const LOCAL_LOGOS: Record<string, string> = {
  "quickenrich.io": "/integrations/vendor-quickenrich-mark.png",
  "app.quickenrich.io": "/integrations/vendor-quickenrich-mark.png",
  "moltsets.com": "/integrations/vendor-moltsets.svg",
};

/** Company favicon on a white tile, falling back to tinted initials. */
export function CompanyLogo({ domain, name, size = 28, className }: { domain?: string | null; name?: string | null; size?: number; className?: string }) {
  const d = domain ? cleanDomain(domain) : "";
  const [failed, setFailed] = useState(false);
  const label = name || d || "?";
  const radius = Math.max(4, Math.round(size * 0.24));
  const local = LOCAL_LOGOS[d];
  if (local) {
    return (
      <span aria-hidden className={cn("grid shrink-0 place-items-center overflow-hidden border border-black/[0.06] bg-white shadow-sm dark:border-white/10", className)}
        style={{ width: size, height: size, borderRadius: radius }}>
        <img src={local} alt="" style={{ width: Math.round(size * 0.8), height: Math.round(size * 0.8) }} className="object-contain" />
      </span>
    );
  }
  if (d && !failed) {
    return (
      <span aria-hidden className={cn("grid shrink-0 place-items-center overflow-hidden border border-black/[0.06] bg-white shadow-sm dark:border-white/10", className)}
        style={{ width: size, height: size, borderRadius: radius }}>
        <img src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(d)}&sz=64`} alt="" loading="lazy" decoding="async"
          onError={() => setFailed(true)}
          // Unknown domains come back as a 16px globe: show initials instead.
          onLoad={(e) => { if (e.currentTarget.naturalWidth <= 16) setFailed(true); }}
          style={{ width: Math.round(size * 0.66), height: Math.round(size * 0.66) }} className="object-contain" />
      </span>
    );
  }
  const h = hash(label) % 360;
  return (
    <span aria-hidden className={cn("grid shrink-0 select-none place-items-center font-semibold", className)}
      style={{ width: size, height: size, borderRadius: radius, fontSize: Math.round(size * 0.4), background: `hsl(${h} 70% 50% / 0.12)`, color: `hsl(${h} 55% 40%)` }}>
      {initials(label).slice(0, 1)}
    </span>
  );
}

/** Emoji flag for a two-letter country code. */
export const flagOf = (cc?: string | null) => {
  const c = (cc ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? String.fromCodePoint(...[...c].map((x) => 127397 + x.charCodeAt(0))) : "";
};

/** 1 to 5 from an employee range like "20 - 99", "<5" or "10,001+". */
export function sizeTier(v: unknown): number {
  const n = Number(String(v ?? "").replace(/,/g, "").match(/\d+/)?.[0] ?? NaN);
  if (!Number.isFinite(n)) return 0;
  if (n < 10) return 1;
  if (n < 50) return 2;
  if (n < 250) return 3;
  if (n < 1000) return 4;
  return 5;
}

/** Five ascending bars, filled up to the company's size tier. */
export function SizeBars({ value, className }: { value: unknown; className?: string }) {
  const t = sizeTier(value);
  if (!t) return null;
  return (
    <span aria-hidden className={cn("inline-flex h-3 items-end gap-[2px]", className)}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={cn("w-[3px] rounded-[1px]", i <= t ? "bg-primary/70" : "bg-muted-foreground/20")} style={{ height: 3 + i * 2 }} />
      ))}
    </span>
  );
}

export const formatRange = (v: unknown) => String(v ?? "").replace(/\s*-\s*/g, "–").replace(/\s+/g, "");

/** "linkedin.com/in/jane-doe" → "in/jane-doe". */
export const linkedinHandle = (url: string) => {
  const m = url.match(/linkedin\.com\/((?:in|company|school|pub)\/[^/?#]+)/i);
  return m ? decodeURIComponent(m[1]) : cleanDomain(url);
};

export function LinkedInLink({ url, label, className }: { url: string; label?: string; className?: string }) {
  const href = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" onClick={(e) => e.stopPropagation()} title="Open LinkedIn profile"
      className={cn("inline-flex min-w-0 items-center gap-1.5 text-muted-foreground hover:text-[#0A66C2]", className)}>
      <span className="grid h-4 w-4 shrink-0 place-items-center rounded-[3px] bg-[#0A66C2] text-white"><Linkedin className="h-2.5 w-2.5 fill-current" strokeWidth={0} /></span>
      {label !== "" && <span className="truncate">{label ?? linkedinHandle(url)}</span>}
    </a>
  );
}

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, ArrowUpRight, Radio } from "lucide-react";
import { Link } from "react-router-dom";
import { companyHref, fetchSignalsFeed, formatSignalDate, type PublicSignal } from "@/lib/signals";
import "@/styles/onboarding-signal.css";

type SignalExcerpt = Pick<PublicSignal, "company" | "company_id" | "date" | "title" | "summary" | "source_url">;

// Published in the ACA signal library on this date. A dated source is also
// available in the prerender and when the public feed cannot be reached.
const recordedSignal: SignalExcerpt = {
  company: "Databricks",
  company_id: "7c789645bd884324",
  date: "2026-12-10",
  title: "Databricks opened 1 new GTM role",
  summary: "Databricks opened 1 new GTM role. Roles: Sr. Solutions Engineer (United States). 818 total open roles.",
  source_url: "https://boards.greenhouse.io/databricks",
};

async function loadSignals(): Promise<SignalExcerpt[]> {
  const { signals } = await fetchSignalsFeed({ limit: 6, sort: "latest" });
  return signals.filter((s) => s.verified && s.company && s.date && s.title && /^https?:\/\//i.test(s.source_url));
}

function eventText(signal: SignalExcerpt) {
  // The hiring feed includes the job title and location after "Roles:".
  const roles = signal.summary?.match(/\bRoles:\s*(.+?)(?:\.\s*\d[\d,]* total open roles\b|$)/i)?.[1];
  if (roles) return `Open role · ${roles.split(";")[0].trim().replace(/\.$/, "")}`;
  return signal.title || signal.summary;
}

export function BuyingSignalRecord({ openInNewTab = false }: { openInNewTab?: boolean }) {
  const { data } = useQuery({
    queryKey: ["homepage-public-buying-signals"],
    queryFn: loadSignals,
    staleTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const [offset, setOffset] = useState(0);
  const records = data?.length ? data : [recordedSignal];
  const index = offset % records.length;
  const signal = records[index];
  const linkProps = openInNewTab ? { target: "_blank", rel: "noopener noreferrer" } : {};

  return (
      <div className="home-signal__record">
        <div className="home-signal__head">
          <Link to="/signals#signal-feed" {...linkProps} aria-label={openInNewTab ? "Buying signals (opens in a new tab)" : undefined}><Radio size={16} aria-hidden="true" /> Buying signals <ArrowUpRight size={13} aria-hidden="true" /></Link>
          {records.length > 1 && (
            <div className="home-signal__controls">
              <button type="button" aria-label="Previous buying signal" onClick={() => setOffset((index + records.length - 1) % records.length)}><ArrowLeft size={16} aria-hidden="true" /></button>
              <span aria-hidden="true">{index + 1} / {records.length}</span>
              <button type="button" aria-label="Next buying signal" onClick={() => setOffset((index + 1) % records.length)}><ArrowRight size={16} aria-hidden="true" /></button>
            </div>
          )}
        </div>
        <div className="home-signal__fact" aria-live="polite" aria-atomic="true">
          <Link to={companyHref(signal)} {...linkProps} aria-label={openInNewTab ? `${signal.company} (opens in a new tab)` : undefined} className="home-signal__company">{signal.company}<ArrowUpRight aria-hidden="true" size={18} /></Link>
          <p>{eventText(signal)}</p>
        </div>
        <div className="home-signal__foot">
          <time dateTime={signal.date}>{formatSignalDate(signal.date)}</time>
          <a href={signal.source_url} target="_blank" rel="noopener noreferrer" aria-label={`View the source for ${signal.company} (opens in a new tab)`}>View source <ArrowUpRight size={14} aria-hidden="true" /></a>
        </div>
      </div>
  );
}

export function BuyerSignal({ openInNewTab = false }: { openInNewTab?: boolean }) {
  return (
    <aside className="home-signal" aria-label="Explore public buying signals">
      <picture className="home-signal__art" aria-hidden="true">
        <source media="(max-width: 700px)" srcSet="/media/acquisition-world/card-fan-640.webp" />
        <img src="/media/acquisition-world/card-fan-1152.webp" alt="" width={1152} height={768} fetchPriority="high" />
      </picture>
      <BuyingSignalRecord openInNewTab={openInNewTab} />
    </aside>
  );
}

import { useState } from "react";
import { ClipboardCopy, ExternalLink, FileText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  useConceptHandoff, useRecordConceptLearning, type ConceptEvidence, type ConceptRow, type ProductionBrief,
} from "@/hooks/useCreativeStrategy";

const readable = (value: string) => value.replace(/_/g, " ");

function sourceUrl(source: ConceptEvidence) {
  const value = source.url ?? (source.type === "url" ? source.id : "");
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function ConceptSources({ evidence }: { evidence: ConceptEvidence[] }) {
  return (
    <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
      {evidence.map((source) => {
        const href = sourceUrl(source);
        const label = source.title || (href ? "Open source" : readable(source.type));
        return (
          <li key={`${source.type}:${source.id}`}>
            {href ? (
              <a className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-2" href={href} target="_blank" rel="noreferrer">
                {label}<ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            ) : label}
            {source.note && ` · ${source.note}`}
          </li>
        );
      })}
    </ul>
  );
}

function briefFields(brief: ProductionBrief) {
  return [
    ["Channel and format", [brief.channel, brief.platform, brief.format].filter(Boolean).map(readable).join(" · ")],
    ["Objective", brief.objective],
    ["Audience", brief.audience],
    ["Insight", brief.insight],
    ["Hypothesis", brief.hypothesis],
    ["Success metric", brief.success_metric],
    ["Concept", brief.premise],
    ["Hook", brief.hook],
    ["Draft copy", brief.copy],
    ["Call to action", brief.cta],
    ["Visual direction", brief.visual_direction],
    ["Visual link", brief.visual_url],
    ["Production notes", brief.production_notes],
  ].filter((field): field is [string, string] => !!field[1]);
}

export function ProductionHandoff({ concept }: { concept: ConceptRow }) {
  const [open, setOpen] = useState(false);
  const { data, error, isFetching, refetch } = useConceptHandoff(open ? concept.code : undefined);
  const brief = data?.brief;
  const fields = brief ? briefFields(brief) : [];
  const copy = async () => {
    try {
      const sourceLines = brief?.evidence?.map((source) => [source.title || readable(source.type), source.note, sourceUrl(source) ?? source.id].filter(Boolean).join(" · "));
      await navigator.clipboard.writeText([
        brief?.title, ...fields.map(([name, value]) => `${name}\n${value}`), ...(sourceLines?.length ? [`Sources\n${sourceLines.join("\n")}`] : []),
      ].join("\n\n"));
      toast.success("Production brief copied");
    } catch {
      toast.error("Clipboard unavailable. Select the brief text to copy it.");
    }
  };

  return (
    <section className="space-y-3 border-t pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Production brief</h3>
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(!open)} aria-expanded={open}>
          <FileText className="mr-1.5 h-3.5 w-3.5" />
          {open ? "Hide brief" : "View brief"}
        </Button>
      </div>
      {open && (
        <div className="space-y-3 rounded-xl border bg-muted/30 p-4 text-sm">
          {isFetching && !brief ? <p role="status" className="text-muted-foreground">Loading production brief…</p> : error ? (
            <div className="space-y-2" role="alert">
              <p>{error.message}</p>
              <Button variant="outline" size="sm" onClick={() => void refetch()}>Retry</Button>
            </div>
          ) : brief && (
            <>
              <Button variant="outline" size="sm" onClick={() => void copy()}>
                <ClipboardCopy className="mr-1.5 h-3.5 w-3.5" />Copy brief
              </Button>
              <dl className="space-y-3">
                {fields.map(([label, value]) => (
                  <div key={label}>
                    <dt className="font-medium">{label}</dt>
                    <dd className="whitespace-pre-wrap break-words text-muted-foreground">{value}</dd>
                  </div>
                ))}
                {!!brief.evidence?.length && <div><dt className="font-medium">Sources</dt><dd><ConceptSources evidence={brief.evidence} /></dd></div>}
              </dl>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export function ConceptLearningPanel({ concept }: { concept: ConceptRow }) {
  const learning = concept.learning;
  const save = useRecordConceptLearning();
  const [editing, setEditing] = useState(false);
  const [observation, setObservation] = useState("");
  const [nextStep, setNextStep] = useState("");

  const openForm = () => {
    setObservation(learning?.observation ?? "");
    setNextStep(learning?.next_step ?? "");
    setEditing(true);
  };

  return (
    <section className="space-y-3 border-t pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">What we learned</h3>
        {!editing && <Button variant="outline" size="sm" onClick={openForm}>{learning ? "Edit learning" : "Record learning"}</Button>}
      </div>
      {editing ? (
        <form className="space-y-3" onSubmit={(event) => {
          event.preventDefault();
          save.mutate({ code: concept.code, observation: observation.trim(), next_step: nextStep.trim() }, {
            onSuccess: () => { setEditing(false); toast.success("Learning saved"); },
          });
        }}>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>What happened?</span>
            <Textarea value={observation} required maxLength={2000} rows={2} placeholder="Include results, time period or audience feedback." onChange={(event) => setObservation(event.target.value)} />
          </label>
          <label className="block space-y-1.5 text-sm font-medium">
            <span>What should we try next?</span>
            <Textarea value={nextStep} required maxLength={1200} rows={2} placeholder="Keep, change or stop an element of this concept." onChange={(event) => setNextStep(event.target.value)} />
          </label>
          {save.error && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="cta" disabled={save.isPending || !observation.trim() || !nextStep.trim()}>{save.isPending ? "Saving…" : "Save learning"}</Button>
            <Button type="button" variant="outline" onClick={() => { save.reset(); setEditing(false); }}>Cancel</Button>
          </div>
        </form>
      ) : learning ? (
        <dl className="space-y-2 rounded-xl bg-muted/50 p-3.5 text-sm">
          <div><dt className="font-medium">Observation</dt><dd className="whitespace-pre-wrap text-muted-foreground">{learning.observation}</dd></div>
          <div><dt className="font-medium">Next action</dt><dd className="whitespace-pre-wrap text-muted-foreground">{learning.next_step}</dd></div>
        </dl>
      ) : <p className="text-sm text-muted-foreground">Capture results and the next change to try once you have feedback.</p>}
    </section>
  );
}

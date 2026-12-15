import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Plus, RefreshCw, ShieldCheck, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMessagingSenders, useTwilioConnections, type MessagingSender } from "@/hooks/useMessagingSenders";
import {
  useCancelRegistration,
  useCheckRegistration,
  useMessagingRegistrations,
  useRefreshRegistration,
  useSaveRegistration,
  useSubmitRegistration,
  type MessagingRegistration,
} from "@/hooks/useMessagingRegistrations";
import {
  BUSINESS_TYPES,
  COMPANY_TYPES,
  draftCopy,
  emptyForm,
  formProblems,
  INDUSTRIES,
  JOB_POSITIONS,
  MESSAGE_VOLUMES,
  OPT_IN_TYPES,
  REGISTRATION_STATUS_LABELS,
  registrationFees,
  STEP_LABELS,
  TOLLFREE_CATEGORIES,
  USE_CASES,
  type BrandType,
  type RegistrationForm,
  type RegistrationKind,
} from "@/lib/twilio-registration";
import { cn } from "@/lib/utils";

const isUsLocal = (s: MessagingSender) => s.channel === "sms" && s.address_type === "long_code" && s.country === "US";
const isTollFree = (s: MessagingSender) => s.channel === "sms" && s.address_type === "toll_free";

function Field({ id, label, hint, children }: { id?: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function Problems({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <ul className="space-y-1 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs">
      {items.map((p) => (
        <li key={p} className="flex gap-2">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
          {p}
        </li>
      ))}
    </ul>
  );
}

const STEPS = ["Numbers", "Business", "Contact", "Messages", "Review"] as const;

function RegistrationWizard({
  open,
  onOpenChange,
  existing,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existing: MessagingRegistration | null;
}) {
  const { data: connections = [] } = useTwilioConnections();
  const { data: senders = [] } = useMessagingSenders();
  const save = useSaveRegistration();
  const check = useCheckRegistration();
  const submit = useSubmitRegistration();

  const [step, setStep] = useState(0);
  const [registrationId, setRegistrationId] = useState<string | null>(existing?.id ?? null);
  const [apiKeyId, setApiKeyId] = useState<string>(existing?.api_key_id ?? connections[0]?.id ?? "");
  const local = senders.filter((s) => isUsLocal(s) && s.api_key_id === apiKeyId);
  const tollFree = senders.filter((s) => isTollFree(s) && s.api_key_id === apiKeyId);
  const [kind, setKind] = useState<RegistrationKind>(existing?.kind ?? (local.length ? "a2p_10dlc" : "toll_free"));
  const [brandType, setBrandType] = useState<BrandType>(existing?.brand_type ?? "low_volume_standard");
  const [senderIds, setSenderIds] = useState<string[]>(
    existing?.sender_ids ??
      (kind === "a2p_10dlc" ? local : tollFree).filter((s) => s.registration_status !== "registered").map((s) => s.id),
  );
  const [form, setForm] = useState<RegistrationForm>(() => {
    const base = emptyForm();
    const saved = existing?.form as Partial<RegistrationForm> | undefined;
    if (!saved) return base;
    return {
      ...base,
      ...saved,
      business: { ...base.business, ...saved.business },
      contact: { ...base.contact, ...saved.contact },
      address: { ...base.address, ...saved.address },
      campaign: { ...base.campaign, ...saved.campaign },
      tollfree: { ...base.tollfree, ...saved.tollfree },
    };
  });
  const [review, setReview] = useState<{ problems: string[]; warnings: string[] } | null>(null);
  const [feesOk, setFeesOk] = useState(false);

  const problems = useMemo(() => formProblems(kind, form), [kind, form]);
  const available = kind === "a2p_10dlc" ? local : tollFree;
  const set = <K extends keyof RegistrationForm>(key: K, patch: Partial<RegistrationForm[K]>) =>
    setForm((f) => ({ ...f, [key]: { ...(f[key] as object), ...patch } }));

  const persist = async () => {
    const res = await save.mutateAsync({ registrationId, apiKeyId, kind, brandType, form, senderIds });
    setRegistrationId(res.registration_id);
    return res.registration_id;
  };

  const next = async () => {
    // Prefill the messages step from the business name the first time it's reached
    if (step === 2 && !form.campaign.description && !form.campaign.messageFlow) {
      set("campaign", draftCopy(form.business.legalName));
    }
    const id = await persist();
    if (step === 3) {
      setReview(null);
      setFeesOk(false);
      const result = await check.mutateAsync(id);
      setReview(result);
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  const doSubmit = async () => {
    const id = registrationId ?? (await persist());
    await submit.mutateAsync(id);
    onOpenChange(false);
  };

  const busy = save.isPending || check.isPending || submit.isPending;
  const sectionProblems = step === 1 ? problems.business : step === 2 ? problems.contact : step === 3 ? problems.messages : [];
  const canNext = step === 0 ? !!apiKeyId && senderIds.length > 0 : true;
  const fees = registrationFees(kind, brandType, form.campaign.usecase);
  const samples = form.campaign.samples;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Register US numbers for texting</DialogTitle>
          <DialogDescription>
            US carriers block texts from unregistered numbers. This registers your business with Twilio on your own
            Twilio account. Your answers are saved as you go.
          </DialogDescription>
        </DialogHeader>

        <ol className="flex flex-wrap gap-2 text-xs">
          {STEPS.map((label, i) => (
            <li
              key={label}
              className={cn(
                "rounded-full border px-3 py-1",
                i === step ? "border-amber-500/40 bg-amber-500/5 font-medium" : i < step ? "text-foreground" : "text-muted-foreground",
              )}
            >
              {i + 1}. {label}
            </li>
          ))}
        </ol>

        <div className="space-y-4 py-2">
          {step === 0 && (
            <>
              {connections.length > 1 && (
                <Field label="Twilio account">
                  <Select value={apiKeyId} onValueChange={setApiKeyId}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {connections.map((c) => (
                        <SelectItem key={c.id} value={c.id}>{c.account_name || c.account_sid}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
              <Field label="Which numbers">
                <div className="grid gap-2 sm:grid-cols-2">
                  {([
                    { value: "a2p_10dlc", title: "Local US numbers (A2P 10DLC)", detail: "Brand + campaign review, usually a few days. Small one-time and monthly fees.", count: local.length },
                    { value: "toll_free", title: "Toll-free numbers", detail: "One verification per number, up to about 3 business days. No registration fee.", count: tollFree.length },
                  ] as const).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={!opt.count || !!existing}
                      onClick={() => {
                        setKind(opt.value);
                        setSenderIds((opt.value === "a2p_10dlc" ? local : tollFree).filter((s) => s.registration_status !== "registered").map((s) => s.id));
                      }}
                      className={cn(
                        "rounded-lg border p-3 text-left text-sm transition-colors disabled:opacity-50",
                        kind === opt.value ? "border-amber-500/40 bg-amber-500/5" : "hover:bg-muted",
                      )}
                    >
                      <div className="font-medium">{opt.title}</div>
                      <div className="text-xs text-muted-foreground">{opt.detail}</div>
                      <div className="mt-1 text-xs text-muted-foreground">{opt.count} on this account</div>
                    </button>
                  ))}
                </div>
              </Field>
              <div className="max-h-48 divide-y overflow-y-auto rounded-lg border">
                {available.map((s) => (
                  <label key={s.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm">
                    <Checkbox
                      checked={senderIds.includes(s.id)}
                      disabled={s.registration_status === "registered"}
                      onCheckedChange={(on) => setSenderIds((ids) => (on ? [...ids, s.id] : ids.filter((x) => x !== s.id)))}
                    />
                    <span className="flex-1">{s.address}</span>
                    {s.registration_status === "registered" && <Badge variant="secondary">Registered</Badge>}
                  </label>
                ))}
                {!available.length && <p className="p-3 text-sm text-muted-foreground">No numbers of this type. Sync senders first.</p>}
              </div>
              {kind === "a2p_10dlc" && (
                <Field label="Brand type" hint="Low volume suits most outreach (under about 6,000 texts a day). Standard adds secondary vetting for higher limits.">
                  <Select value={brandType} onValueChange={(v) => setBrandType(v as BrandType)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="low_volume_standard">Low volume standard</SelectItem>
                      <SelectItem value="standard">Standard</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              )}
              <p className="text-xs text-muted-foreground">
                No EIN (sole proprietor)? Register in the Twilio Console under Messaging → Regulatory compliance; ACA
                picks the result up on the next sync.
              </p>
            </>
          )}

          {step === 1 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="rg-name" label="Legal business name" hint="Exactly as on your EIN registration.">
                <Input id="rg-name" value={form.business.legalName} onChange={(e) => set("business", { legalName: e.target.value })} />
              </Field>
              <Field id="rg-ein" label="EIN">
                <Input id="rg-ein" placeholder="12-3456789" value={form.business.ein} onChange={(e) => set("business", { ein: e.target.value })} />
              </Field>
              <Field id="rg-site" label="Website" hint="Carriers check it: live, with your business name and a privacy policy.">
                <Input id="rg-site" placeholder="https://" value={form.business.website} onChange={(e) => set("business", { website: e.target.value })} />
              </Field>
              {kind === "a2p_10dlc" && (
                <>
                  <Field label="Business type">
                    <Select value={form.business.businessType} onValueChange={(v) => set("business", { businessType: v })}>
                      <SelectTrigger><SelectValue placeholder="Pick one" /></SelectTrigger>
                      <SelectContent>{BUSINESS_TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  <Field label="Industry">
                    <Select value={form.business.industry} onValueChange={(v) => set("business", { industry: v })}>
                      <SelectTrigger><SelectValue placeholder="Pick one" /></SelectTrigger>
                      <SelectContent>{INDUSTRIES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  <Field label="Company type">
                    <Select value={form.business.companyType} onValueChange={(v) => set("business", { companyType: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{COMPANY_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  {form.business.companyType === "public" && (
                    <>
                      <Field id="rg-exchange" label="Stock exchange">
                        <Input id="rg-exchange" placeholder="NASDAQ" value={form.business.stockExchange} onChange={(e) => set("business", { stockExchange: e.target.value })} />
                      </Field>
                      <Field id="rg-ticker" label="Ticker">
                        <Input id="rg-ticker" value={form.business.stockTicker} onChange={(e) => set("business", { stockTicker: e.target.value })} />
                      </Field>
                    </>
                  )}
                </>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="rg-first" label="Contact first name">
                <Input id="rg-first" value={form.contact.firstName} onChange={(e) => set("contact", { firstName: e.target.value })} />
              </Field>
              <Field id="rg-last" label="Contact last name">
                <Input id="rg-last" value={form.contact.lastName} onChange={(e) => set("contact", { lastName: e.target.value })} />
              </Field>
              <Field id="rg-email" label="Contact email" hint="Public companies get a verification email here.">
                <Input id="rg-email" type="email" value={form.contact.email} onChange={(e) => set("contact", { email: e.target.value })} />
              </Field>
              <Field id="rg-phone" label="Contact phone">
                <Input id="rg-phone" placeholder="+1 555 123 4567" value={form.contact.phone} onChange={(e) => set("contact", { phone: e.target.value })} />
              </Field>
              {kind === "a2p_10dlc" && (
                <>
                  <Field id="rg-title" label="Job title">
                    <Input id="rg-title" value={form.contact.title} onChange={(e) => set("contact", { title: e.target.value })} />
                  </Field>
                  <Field label="Position">
                    <Select value={form.contact.jobPosition} onValueChange={(v) => set("contact", { jobPosition: v })}>
                      <SelectTrigger><SelectValue placeholder="Pick one" /></SelectTrigger>
                      <SelectContent>{JOB_POSITIONS.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                </>
              )}
              <Field id="rg-street" label="Street address">
                <Input id="rg-street" value={form.address.street} onChange={(e) => set("address", { street: e.target.value })} />
              </Field>
              <Field id="rg-city" label="City">
                <Input id="rg-city" value={form.address.city} onChange={(e) => set("address", { city: e.target.value })} />
              </Field>
              <Field id="rg-region" label="State">
                <Input id="rg-region" placeholder="CA" value={form.address.region} onChange={(e) => set("address", { region: e.target.value })} />
              </Field>
              <Field id="rg-zip" label="ZIP code">
                <Input id="rg-zip" value={form.address.postalCode} onChange={(e) => set("address", { postalCode: e.target.value })} />
              </Field>
              <Field id="rg-notify" label="Email for Twilio's review updates">
                <Input id="rg-notify" type="email" value={form.notificationEmail} onChange={(e) => setForm((f) => ({ ...f, notificationEmail: e.target.value }))} />
              </Field>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              {kind === "a2p_10dlc" ? (
                <Field label="Use case">
                  <Select value={form.campaign.usecase} onValueChange={(v) => set("campaign", { usecase: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {USE_CASES.filter((u) => brandType === "low_volume_standard" || u.value !== "LOW_VOLUME").map((u) => (
                        <SelectItem key={u.value} value={u.value}>{u.label}: {u.detail}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              ) : (
                <Field label="Use case categories">
                  <div className="flex flex-wrap gap-2">
                    {TOLLFREE_CATEGORIES.map((c) => {
                      const on = form.tollfree.useCaseCategories.includes(c.value);
                      return (
                        <button
                          key={c.value}
                          type="button"
                          aria-pressed={on}
                          onClick={() => set("tollfree", {
                            useCaseCategories: on ? form.tollfree.useCaseCategories.filter((v) => v !== c.value) : [...form.tollfree.useCaseCategories, c.value],
                          })}
                          className={cn("rounded-full border px-3 py-1 text-xs", on ? "border-amber-500/40 bg-amber-500/5" : "text-muted-foreground hover:bg-muted")}
                        >
                          {c.label}
                        </button>
                      );
                    })}
                  </div>
                </Field>
              )}
              <Field id="rg-desc" label="What you text people about">
                <Textarea id="rg-desc" rows={3} value={form.campaign.description} onChange={(e) => set("campaign", { description: e.target.value })} />
              </Field>
              <Field id="rg-flow" label="How people agree to get texts" hint="The most common reason for rejection. Say where they give their number, the exact consent wording, and link to it or a screenshot.">
                <Textarea id="rg-flow" rows={4} value={form.campaign.messageFlow} onChange={(e) => set("campaign", { messageFlow: e.target.value })} />
              </Field>
              <Field label={kind === "a2p_10dlc" ? "Sample messages (2 to 5)" : "Sample messages"} hint="Real examples with your business name. Put changing parts in [brackets]. No bit.ly-style links.">
                <div className="space-y-2">
                  {samples.map((s, i) => (
                    <div key={i} className="flex gap-2">
                      <Textarea
                        rows={2}
                        value={s}
                        aria-label={`Sample ${i + 1}`}
                        onChange={(e) => set("campaign", { samples: samples.map((x, j) => (j === i ? e.target.value : x)) })}
                      />
                      {samples.length > 1 && (
                        <Button type="button" variant="outline" size="icon" aria-label="Remove sample" onClick={() => set("campaign", { samples: samples.filter((_, j) => j !== i) })}>
                          <X className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                  ))}
                  {samples.length < 5 && (
                    <Button type="button" variant="outline" size="sm" onClick={() => set("campaign", { samples: [...samples, ""] })}>
                      <Plus className="mr-1 h-3.5 w-3.5" /> Add sample
                    </Button>
                  )}
                </div>
              </Field>
              {kind === "a2p_10dlc" ? (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field id="rg-privacy" label="Privacy policy URL" hint="Should say mobile numbers and SMS consent are never shared or sold.">
                      <Input id="rg-privacy" placeholder="https://" value={form.campaign.privacyPolicyUrl} onChange={(e) => set("campaign", { privacyPolicyUrl: e.target.value })} />
                    </Field>
                    <Field id="rg-terms" label="Terms URL (optional)">
                      <Input id="rg-terms" placeholder="https://" value={form.campaign.termsUrl} onChange={(e) => set("campaign", { termsUrl: e.target.value })} />
                    </Field>
                  </div>
                  <div className="flex flex-wrap gap-6 text-sm">
                    <label className="flex items-center gap-2">
                      <Switch checked={form.campaign.hasEmbeddedLinks} onCheckedChange={(v) => set("campaign", { hasEmbeddedLinks: v })} />
                      Texts contain links
                    </label>
                    <label className="flex items-center gap-2">
                      <Switch checked={form.campaign.hasEmbeddedPhone} onCheckedChange={(v) => set("campaign", { hasEmbeddedPhone: v })} />
                      Texts contain phone numbers
                    </label>
                  </div>
                </>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="How people opt in">
                    <Select value={form.tollfree.optInType} onValueChange={(v) => set("tollfree", { optInType: v })}>
                      <SelectTrigger><SelectValue placeholder="Pick one" /></SelectTrigger>
                      <SelectContent>{OPT_IN_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  <Field label="Texts a month">
                    <Select value={form.tollfree.messageVolume} onValueChange={(v) => set("tollfree", { messageVolume: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>{MESSAGE_VOLUMES.map((v) => <SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  <Field id="rg-optin-img" label="Link to a screenshot of the opt-in" hint="A public image URL showing the form, checkbox or message where they agree.">
                    <Input id="rg-optin-img" placeholder="https://" value={form.tollfree.optInImageUrls[0] ?? ""} onChange={(e) => set("tollfree", { optInImageUrls: [e.target.value] })} />
                  </Field>
                </div>
              )}
            </div>
          )}

          {step === 4 && (
            <div className="space-y-4">
              {check.isPending && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Checking your answers and website…</p>}
              {review && review.problems.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Fix these before submitting</p>
                  <Problems items={review.problems} />
                </div>
              )}
              {review && review.warnings.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Worth fixing (carriers often reject on these)</p>
                  <Problems items={review.warnings} />
                </div>
              )}
              {review && review.problems.length === 0 && review.warnings.length === 0 && (
                <p className="flex items-center gap-2 text-sm"><CheckCircle2 className="h-4 w-4 text-emerald-600" />Everything we can check looks right.</p>
              )}
              <div className="rounded-lg border p-3 text-sm">
                <p className="font-medium">What Twilio charges your Twilio account</p>
                <ul className="mt-1 list-disc pl-5 text-muted-foreground">
                  {fees.map((f) => <li key={f}>{f}</li>)}
                </ul>
                <p className="mt-2 text-xs text-muted-foreground">Twilio's published prices; check Twilio's pricing page for the latest.</p>
              </div>
              <label className="flex items-start gap-2 text-sm">
                <Checkbox checked={feesOk} onCheckedChange={(v) => setFeesOk(v === true)} className="mt-0.5" />
                <span>I confirm these details are accurate and accept Twilio's fees on my Twilio account.</span>
              </label>
            </div>
          )}

          {step > 0 && step < 4 && sectionProblems.length > 0 && <Problems items={sectionProblems} />}
        </div>

        <DialogFooter className="gap-2">
          {step > 0 && (
            <Button type="button" variant="outline" onClick={() => setStep((s) => s - 1)} disabled={busy}>
              Back
            </Button>
          )}
          {step < 4 ? (
            <Button type="button" variant="cta" onClick={next} disabled={busy || !canNext}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {step === 3 ? "Check" : "Next"}
            </Button>
          ) : (
            <Button type="button" variant="cta" onClick={doSubmit} disabled={busy || !feesOk || !review || review.problems.length > 0}>
              {submit.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Submit to Twilio
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function statusVariant(status: MessagingRegistration["status"]): "secondary" | "outline" | "destructive" {
  if (status === "approved") return "secondary";
  if (status === "failed" || status === "action_needed") return "destructive";
  return "outline";
}

/** US carrier registration: which numbers can text US contacts, and registrations submitted from ACA. */
export function UsTextingRegistrationCard() {
  const { data: connections = [] } = useTwilioConnections();
  const { data: senders = [] } = useMessagingSenders();
  const { data: registrations = [] } = useMessagingRegistrations();
  const refresh = useRefreshRegistration();
  const cancel = useCancelRegistration();
  const [wizard, setWizard] = useState<{ open: boolean; existing: MessagingRegistration | null; key: number }>({ open: false, existing: null, key: 0 });

  const us = senders.filter((s) => (isUsLocal(s) || isTollFree(s)) && s.registration_status && s.registration_status !== "not_required");
  if (!connections.length || (!us.length && !registrations.length)) return null;

  const count = (state: string) => us.filter((s) => s.registration_status === state).length;
  const needs = count("needs_registration") + count("failed");
  const addresses = (ids: string[]) => senders.filter((s) => ids.includes(s.id)).map((s) => s.address).join(", ");
  const openWizard = (existing: MessagingRegistration | null) => setWizard((w) => ({ open: true, existing, key: w.key + 1 }));

  return (
    <div className="rounded-xl border bg-card p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-[16rem] flex-1">
          <h3 className="text-lg font-semibold flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-muted-foreground" />
            US texting registration
          </h3>
          <p className="text-sm text-muted-foreground">
            US carriers only deliver texts from registered numbers (A2P 10DLC for local numbers, verification for
            toll-free). Until a number is registered, ACA doesn't use it for US contacts.
          </p>
        </div>
        <Button variant="cta" className="shrink-0" onClick={() => openWizard(null)}>
          Register US numbers
        </Button>
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        <Badge variant="secondary">{count("registered")} registered</Badge>
        {count("in_review") > 0 && <Badge variant="outline">{count("in_review")} in review</Badge>}
        {needs > 0 && <Badge variant="destructive">{needs} need registration</Badge>}
      </div>

      {needs > 0 && (
        <Alert>
          <AlertDescription className="text-sm">
            {us.filter((s) => s.registration_status === "needs_registration" || s.registration_status === "failed").map((s) => (
              <div key={s.id}>
                <span className="font-medium">{s.address}</span>
                {s.registration_detail && <span className="text-muted-foreground">: {s.registration_detail}</span>}
              </div>
            ))}
          </AlertDescription>
        </Alert>
      )}

      {registrations.length > 0 && (
        <div className="divide-y rounded-lg border">
          {registrations.map((r) => (
            <div key={r.id} className="space-y-2 p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-medium">{r.kind === "toll_free" ? "Toll-free verification" : "A2P 10DLC"}</span>
                  <span className="text-muted-foreground"> · {addresses(r.sender_ids) || "no numbers"}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={statusVariant(r.status)}>{REGISTRATION_STATUS_LABELS[r.status] ?? r.status}</Badge>
                  {r.step && r.status !== "approved" && r.status !== "draft" && (
                    <span className="text-xs text-muted-foreground">{STEP_LABELS[r.step] ?? r.step}</span>
                  )}
                </div>
              </div>
              {r.last_error && r.status !== "approved" && <p className="text-xs text-destructive">{r.last_error}</p>}
              {r.errors?.length > 0 && r.status !== "approved" && <Problems items={r.errors} />}
              <div className="flex flex-wrap gap-2">
                {(r.status === "draft" || r.status === "action_needed") && (
                  <Button size="sm" variant="cta" onClick={() => openWizard(r)}>
                    {r.status === "draft" ? "Continue" : "Fix and resubmit"}
                  </Button>
                )}
                {(r.status === "submitting" || r.status === "in_review") && (
                  <Button size="sm" variant="outline" onClick={() => refresh.mutate(r.id)} disabled={refresh.isPending}>
                    <RefreshCw className={cn("mr-2 h-3.5 w-3.5", refresh.isPending && "animate-spin")} />
                    Check now
                  </Button>
                )}
                {r.status !== "approved" && (
                  <Button size="sm" variant="outline" onClick={() => cancel.mutate(r.id)} disabled={cancel.isPending}>
                    <Trash2 className="mr-2 h-3.5 w-3.5" />
                    {r.status === "draft" ? "Delete draft" : "Stop tracking"}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {wizard.open && (
        <RegistrationWizard
          key={wizard.key}
          open={wizard.open}
          existing={wizard.existing}
          onOpenChange={(open) => setWizard((w) => ({ ...w, open }))}
        />
      )}
    </div>
  );
}

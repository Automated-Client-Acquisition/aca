import { useState } from "react";
import { CheckCircle2, Circle, ExternalLink, Loader2, MessageCircle, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useMessagingSenders, useSyncTwilio, useTwilioConnections } from "@/hooks/useMessagingSenders";
import { useWhatsAppTemplates } from "@/hooks/useWhatsAppTemplates";
import { useCreateWhatsAppSender, useVerifyWhatsAppSender, useWhatsAppSenderStatus } from "@/hooks/useMessagingRegistrations";
import { cn } from "@/lib/utils";

const TWILIO_WA_SENDERS = "https://console.twilio.com/us1/develop/sms/senders/whatsapp-senders";
const SELF_SIGNUP_DOCS = "https://www.twilio.com/docs/whatsapp/self-sign-up";
const META_SECURITY_CENTER = "https://business.facebook.com/settings/security";

type Item = { done: boolean; title: string; detail: React.ReactNode; optional?: boolean };

function Checklist({ items }: { items: Item[] }) {
  return (
    <ol className="space-y-3">
      {items.map((item) => (
        <li key={item.title} className="flex gap-3">
          {item.done ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <Circle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          )}
          <div className="text-sm">
            <div className={cn("font-medium", item.done && "text-muted-foreground")}>
              {item.title}
              {item.optional && <span className="ml-2 text-xs font-normal text-muted-foreground">recommended</span>}
            </div>
            <div className="text-xs text-muted-foreground">{item.detail}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}

function AddNumberDialog({
  open,
  onOpenChange,
  keyId,
  defaultName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  keyId: string;
  defaultName: string;
}) {
  const create = useCreateWhatsAppSender();
  const verify = useVerifyWhatsAppSender();
  const status = useWhatsAppSenderStatus();
  const sync = useSyncTwilio();
  const [phone, setPhone] = useState("");
  const [name, setName] = useState(defaultName);
  const [method, setMethod] = useState<"sms" | "voice">("sms");
  const [senderSid, setSenderSid] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [state, setState] = useState<string | null>(null);

  const start = async () => {
    const res = await create.mutateAsync({ keyId, phone, displayName: name, method });
    setSenderSid(res.sender_sid);
    setState(res.status);
  };
  const confirm = async () => {
    const res = await verify.mutateAsync({ keyId, senderSid: senderSid!, code });
    setState(res.status);
  };
  const refresh = async () => {
    const res = await status.mutateAsync({ keyId, senderSid: senderSid! });
    setState(res.status);
    if (res.status === "ONLINE") {
      sync.mutate(keyId);
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add a WhatsApp number</DialogTitle>
          <DialogDescription>
            Registers another number on your WhatsApp Business Account through Twilio. The number must be able to
            receive an SMS or a call, and must not already be on WhatsApp.
          </DialogDescription>
        </DialogHeader>
        {!senderSid ? (
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="wa-phone">Number</Label>
              <Input id="wa-phone" placeholder="+1 555 123 4567" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wa-name">Display name</Label>
              <Input id="wa-name" value={name} onChange={(e) => setName(e.target.value)} />
              <p className="text-xs text-muted-foreground">Meta reviews it. It has to match your business or brand name.</p>
            </div>
            <div className="space-y-1.5">
              <Label>Send the code by</Label>
              <Select value={method} onValueChange={(v) => setMethod(v as "sms" | "voice")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="sms">SMS</SelectItem>
                  <SelectItem value="voice">Phone call</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        ) : (
          <div className="space-y-4 py-2">
            <p className="text-sm">
              Status: <span className="font-medium">{state ?? "…"}</span>
            </p>
            {state !== "ONLINE" && (
              <div className="space-y-1.5">
                <Label htmlFor="wa-code">Code Meta sent to {phone}</Label>
                <Input id="wa-code" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} />
                <p className="text-xs text-muted-foreground">
                  It can take a minute. On a Twilio voice number, the code arrives as a voicemail recording.
                </p>
              </div>
            )}
          </div>
        )}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          {!senderSid ? (
            <Button variant="cta" onClick={start} disabled={create.isPending || !phone.trim() || name.trim().length < 3}>
              {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Send code
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={refresh} disabled={status.isPending}>
                {status.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Check status
              </Button>
              <Button variant="cta" onClick={confirm} disabled={verify.isPending || code.trim().length < 4}>
                {verify.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Verify
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** WhatsApp Business onboarding on the customer's own Twilio account: what's done and what's next. */
export function WhatsAppOnboardingCard() {
  const { data: connections = [] } = useTwilioConnections();
  const { data: senders = [] } = useMessagingSenders();
  const { data: templates = [] } = useWhatsAppTemplates();
  const [addOpen, setAddOpen] = useState(false);

  const wa = senders.filter((s) => s.channel === "whatsapp_business");
  const online = wa.filter((s) => s.status === "active" || s.status === "disabled");
  const named = wa.find((s) => s.wa_display_name);
  const approvedTemplates = templates.filter((t) => t.approval_status === "approved").length;
  const lowQuality = wa.filter((s) => ["LOW", "RED"].includes(String(s.wa_quality_rating ?? "").toUpperCase()));
  const conn = connections[0];
  const canAdd = !!conn && wa.some((s) => (s.metadata as { waba_id?: string } | null)?.waba_id);

  const items: Item[] = [
    {
      done: connections.length > 0,
      title: "Connect Twilio",
      detail: "Your own Twilio account, in the card above.",
    },
    {
      done: wa.length > 0,
      title: "Create your first WhatsApp sender in Twilio",
      detail: (
        <>
          In the Twilio Console: Messaging → Senders → WhatsApp senders → Create new sender, then "Continue with
          Facebook" to create your WhatsApp Business Account and verify the number. Takes a few minutes. Then click
          Sync senders above.{" "}
          <a className="underline" href={TWILIO_WA_SENDERS} target="_blank" rel="noreferrer">Open Twilio</a>
          {" · "}
          <a className="underline" href={SELF_SIGNUP_DOCS} target="_blank" rel="noreferrer">Twilio's guide</a>
        </>
      ),
    },
    {
      done: online.length > 0,
      title: "Sender online",
      detail: wa.length && !online.length
        ? `Twilio shows it as ${wa[0].status_detail ?? wa[0].status}. Finish verification in Twilio, then sync.`
        : online.length
          ? "Twilio and Meta have approved the number."
          : "Once the number is verified, Twilio shows it as online.",
    },
    {
      done: !!named,
      title: "Display name",
      detail: named
        ? `"${named.wa_display_name}". Meta reviews it; until approved, a number can only start 250 conversations a day.`
        : "Set when you create the sender. It must match your business name.",
    },
    {
      done: approvedTemplates > 0,
      title: "At least one approved template",
      detail: "WhatsApp only lets a business start a conversation with an approved template. Create one in WhatsApp templates below.",
    },
    {
      done: false,
      optional: true,
      title: "Verify your business with Meta",
      detail: (
        <>
          Raises your daily limits and lets you add more than 2 numbers. Done in Meta's Security Center, can take a
          few weeks.{" "}
          <a className="underline" href={META_SECURITY_CENTER} target="_blank" rel="noreferrer">Open Meta</a>
        </>
      ),
    },
  ];

  return (
    <div className="rounded-xl border bg-card p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-[16rem] flex-1">
          <h3 className="text-lg font-semibold flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-muted-foreground" />
            WhatsApp Business setup
          </h3>
          <p className="text-sm text-muted-foreground">
            Meta approves every WhatsApp Business number. The first one is created in your Twilio Console; after
            that you can add numbers here.
          </p>
        </div>
        {canAdd && (
          <Button variant="outline" className="shrink-0" onClick={() => setAddOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Add a WhatsApp number
          </Button>
        )}
      </div>

      <Checklist items={items} />

      {lowQuality.length > 0 && (
        <p className="flex items-center gap-2 text-xs text-destructive">
          <ExternalLink className="h-3.5 w-3.5" />
          Meta rates {lowQuality.map((s) => s.address).join(", ")} as low quality. Slow down and check opt-outs, or
          Meta lowers the number's limit.
        </p>
      )}

      {canAdd && addOpen && (
        <AddNumberDialog
          open={addOpen}
          onOpenChange={setAddOpen}
          keyId={wa.find((s) => (s.metadata as { waba_id?: string } | null)?.waba_id)?.api_key_id ?? conn.id}
          defaultName={named?.wa_display_name ?? ""}
        />
      )}
    </div>
  );
}

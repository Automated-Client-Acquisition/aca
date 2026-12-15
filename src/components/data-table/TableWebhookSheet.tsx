import { useRef, useState } from "react";
import { CheckCircle2, Copy, Loader2, Terminal, Webhook } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { GlyphTile } from "@/components/glyphs/GlyphTile";
import { CONCEPTS } from "@/components/glyphs/concepts";
import { useManageTableWebhook, type useTableWebhook } from "@/hooks/useTableWebhook";

const SECRET_HEADER = "x-aca-webhook-secret";
const SAMPLE = {
  Name: "Sam Rivera",
  Email: "sam@example.com",
  Company: "Example Co",
};

async function copy(value: string, label: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(`${label} copied`);
  } catch {
    toast.error(`Couldn't copy ${label.toLowerCase()}.`);
  }
}

export function TableWebhookSheet({ listId, status, onClose }: {
  listId: string;
  status: ReturnType<typeof useTableWebhook>;
  onClose: () => void;
}) {
  const change = useManageTableWebhook(listId);
  const heading = useRef<HTMLHeadingElement>(null);
  const [secret, setSecret] = useState<string>();
  const [confirm, setConfirm] = useState<"rotate" | "disable" | null>(null);
  const [test, setTest] = useState<"sending" | "sent" | null>(null);
  const [error, setError] = useState("");
  const { data } = status;
  const busy = change.isPending || test === "sending";

  async function manage(action: "enable" | "rotate" | "disable") {
    setError("");
    try {
      const result = await change.mutateAsync(action);
      setSecret(result.secret);
      setConfirm(null);
      setTest(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn't update the webhook.");
    } finally {
      change.reset();
    }
  }

  async function sendTest() {
    if (!data || !secret) return;
    setError("");
    setTest("sending");
    try {
      const response = await fetch(data.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", [SECRET_HEADER]: secret },
        body: JSON.stringify(SAMPLE),
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => null);
        throw new Error(typeof failure?.error === "string" ? failure.error : "Couldn't send the test row.");
      }
      setTest("sent");
      void status.refetch();
    } catch (failure) {
      setTest(null);
      setError(failure instanceof Error ? failure.message : "Couldn't send the test row.");
    }
  }

  function copyExample() {
    if (!data) return;
    const secretValue = secret ?? "$ACA_WEBHOOK_SECRET";
    const command = [
      `curl --request POST "${data.url}"`,
      '  --header "Content-Type: application/json"',
      `  --header "${SECRET_HEADER}: ${secretValue}"`,
      `  --data '${JSON.stringify(SAMPLE)}'`,
    ].join(" \\\n");
    void copy(command, "cURL command");
  }

  return (
    <Sheet open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <SheetContent className="flex w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-md"
        onOpenAutoFocus={(event) => { event.preventDefault(); heading.current?.focus(); }}>
        <SheetHeader className="items-start border-b px-6 pb-5 pt-6 pr-12 text-left">
          <GlyphTile glyph={Webhook} tone={CONCEPTS.tables.tone} size="sm" />
          <SheetTitle ref={heading} tabIndex={-1} className="focus:outline-none">Monitor webhook</SheetTitle>
          <SheetDescription>Receive data from another app as rows in this table.</SheetDescription>
        </SheetHeader>
        <div className="space-y-6 p-6">
          {status.isPending && <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading webhook…</div>}
          {!data && status.isError && (
            <div className="space-y-3">
              <p role="alert" className="text-sm text-destructive">{status.error.message}</p>
              <Button variant="outline" onClick={() => void status.refetch()}>Retry</Button>
            </div>
          )}
          {data && !data.enabled && (
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">Create a URL and secret for the app sending your data. Each JSON field gets a column as it arrives.</p>
              <Button variant="cta" disabled={busy} onClick={() => void manage("enable")}>
                {change.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Create webhook
              </Button>
            </div>
          )}
          {data?.enabled && (
            <>
              <div role="status" className="flex items-center gap-2.5 rounded-lg border bg-muted/30 px-3 py-2.5 text-sm">
                {data.last_received_at
                  ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  : <span aria-hidden="true" className="ml-1 mr-1 h-2 w-2 shrink-0 rounded-full bg-amber-500" />}
                {test === "sent" ? "Test row received" : data.last_received_at ? `Last delivery ${new Date(data.last_received_at).toLocaleString()}` : "Waiting for the first delivery"}
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="table-webhook-url">Webhook URL</Label>
                  <div className="flex min-w-0 items-center gap-2">
                    <Input id="table-webhook-url" readOnly value={data.url} className="min-w-0 font-mono text-xs" onFocus={(event) => event.target.select()} />
                    <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label="Copy webhook URL" onClick={() => void copy(data.url, "Webhook URL")}><Copy className="h-4 w-4" /></Button>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor={secret ? "table-webhook-secret" : undefined}>Webhook secret</Label>
                  {secret ? (
                    <>
                      <div className="flex min-w-0 items-center gap-2">
                        <Input id="table-webhook-secret" type="password" readOnly value={secret} className="min-w-0 font-mono" />
                        <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label="Copy webhook secret" onClick={() => void copy(secret, "Webhook secret")}><Copy className="h-4 w-4" /></Button>
                      </div>
                      <p className="text-xs text-muted-foreground">Copy the secret before closing this panel.</p>
                    </>
                  ) : <p className="text-xs text-muted-foreground">Use the secret you saved during setup. You can rotate it below.</p>}
                </div>
              </div>

              <section className="space-y-3 border-t pt-5" aria-labelledby="table-webhook-request">
                <h3 id="table-webhook-request" className="text-sm font-semibold">Send a JSON request</h3>
                <p className="text-sm text-muted-foreground">Send a POST request with your secret in the <code className="whitespace-nowrap text-foreground">{SECRET_HEADER}</code> header.</p>
                <pre className="overflow-x-auto rounded-lg border bg-muted/30 p-3 text-xs leading-relaxed"><code>{JSON.stringify(SAMPLE, null, 2)}</code></pre>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={copyExample}><Terminal className="h-4 w-4" /> Copy cURL</Button>
                  {secret && (
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => void sendTest()}>
                      {test === "sending" && <Loader2 className="h-4 w-4 animate-spin" />}
                      Send test row
                    </Button>
                  )}
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">Reuse an <code>Idempotency-Key</code> header to update the same row on retries.</p>
              </section>

              <section className="space-y-3 border-t pt-5" aria-label="Webhook controls">
                {confirm ? (
                  <>
                    <p className="text-sm" role="status">{confirm === "rotate" ? "Apps using the current secret will need the new one." : "This URL will stop receiving rows. Existing rows stay in the table."}</p>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" disabled={busy} onClick={() => setConfirm(null)}>Cancel</Button>
                      <Button variant="destructive" size="sm" disabled={busy} onClick={() => void manage(confirm)}>
                        {change.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                        {confirm === "rotate" ? "Rotate secret" : "Disable webhook"}
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => setConfirm("rotate")}>Rotate secret</Button>
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => setConfirm("disable")}>Disable webhook</Button>
                  </div>
                )}
              </section>
            </>
          )}
          {error && <p role="alert" className="rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
        </div>
      </SheetContent>
    </Sheet>
  );
}

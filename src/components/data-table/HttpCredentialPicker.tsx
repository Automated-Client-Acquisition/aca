import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, Eye, EyeOff, Loader2, Plus } from "lucide-react";
import { HeaderFields } from "@/components/data-table/HttpHeaderFields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  httpHeaderProblem, requestOrigin, useTableHttpRequests, type HttpHeader, type JwtCredentialConfig,
} from "@/hooks/useTableHttpRequests";

const initialHeaders = (): HttpHeader[] => [{ name: "Authorization", value: "" }];
const initialJwt = (): JwtCredentialConfig => ({
  token_url: "",
  body: "",
  body_type: "json",
  headers: [],
  token_path: "access_token",
  expires_in_path: "expires_in",
  header_name: "Authorization",
  token_type: "Bearer",
});
const validFieldPath = (value: string) => value.length <= 256 && /^[^\s.]+(?:\.[^\s.]+)*$/.test(value);

function jwtProblem(jwt: JwtCredentialConfig): string | null {
  if (!requestOrigin(jwt.token_url)) return "Enter the issuer’s HTTPS token endpoint.";
  if (!validFieldPath(jwt.token_path.trim())) return "Enter the token’s field path in the response.";
  if (jwt.expires_in_path.trim() && !validFieldPath(jwt.expires_in_path.trim())) return "Enter a valid expiry field path.";
  if (!/^[a-z\d_.-]{0,40}$/i.test(jwt.token_type.trim())) return "Enter a token prefix like Bearer, or leave it blank.";
  if (jwt.body.trim() && jwt.body_type === "json") {
    try {
      const value = JSON.parse(jwt.body);
      if (!value || typeof value !== "object" || Array.isArray(value)) return "Use a JSON object for the token request body.";
    } catch {
      return "Enter a valid JSON token request body.";
    }
  }
  if (jwt.body_type === "form" && jwt.body.trim() && !jwt.body.includes("=")) {
    return "Enter form-encoded fields such as grant_type=client_credentials.";
  }
  return httpHeaderProblem(jwt.headers, true) ||
    httpHeaderProblem([{ name: jwt.header_name, value: jwt.token_type || "Bearer" }], true);
}

function JwtFields({ jwt, onChange, disabled }: {
  jwt: JwtCredentialConfig;
  onChange: (value: JwtCredentialConfig) => void;
  disabled: boolean;
}) {
  const id = useId();
  const [revealBody, setRevealBody] = useState(false);
  return (
    <div className="space-y-3">
      <label className="block space-y-1">
        <span className="text-xs font-medium">Token endpoint</span>
        <Input value={jwt.token_url} onChange={(event) => onChange({ ...jwt, token_url: event.target.value })} placeholder="https://auth.example.com/token" spellCheck={false} autoComplete="off" disabled={disabled} />
      </label>
      <label className="block space-y-1">
        <span className="text-xs font-medium">JWT response field</span>
        <Input value={jwt.token_path} onChange={(event) => onChange({ ...jwt, token_path: event.target.value })} placeholder="data.access_token" spellCheck={false} disabled={disabled} />
      </label>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor={`${id}-token-body`} className="text-xs font-medium">Token request body <span className="font-normal text-muted-foreground">(optional)</span></label>
          <Button type="button" variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label={revealBody ? "Hide token request body" : "Show token request body"} onClick={() => setRevealBody(!revealBody)}>
            {revealBody ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          </Button>
        </div>
        <Select value={jwt.body_type} onValueChange={(body_type: JwtCredentialConfig["body_type"]) => onChange({ ...jwt, body_type })} disabled={disabled}>
          <SelectTrigger aria-label="Token request body format" className="h-8"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="json">JSON</SelectItem>
            <SelectItem value="form">Form encoded</SelectItem>
          </SelectContent>
        </Select>
        {revealBody ? (
          <Textarea id={`${id}-token-body`} value={jwt.body} onChange={(event) => onChange({ ...jwt, body: event.target.value })} className="min-h-20 font-mono text-xs" spellCheck={false} autoComplete="off" disabled={disabled} />
        ) : (
          <Input id={`${id}-token-body`} type="password" value={jwt.body} onChange={(event) => onChange({ ...jwt, body: event.target.value })} placeholder={jwt.body_type === "json" ? '{"username":"…","password":"…"}' : "grant_type=client_credentials&client_id=…"} autoComplete="new-password" spellCheck={false} disabled={disabled} />
        )}
        <p className="text-xs text-muted-foreground">ACA sends a POST to the token endpoint and renews the token as it expires.</p>
      </div>
      <details className="group rounded-lg border px-2.5 py-2">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-medium [&::-webkit-details-marker]:hidden">
          Token request headers
          <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-2">
          <HeaderFields headers={jwt.headers} onChange={(headers) => onChange({ ...jwt, headers })} secret allowEmpty disabled={disabled} />
        </div>
      </details>
      <details className="group rounded-lg border px-2.5 py-2">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-medium [&::-webkit-details-marker]:hidden">
          Token expiry and authorization header
          <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-2 space-y-2">
          <label className="block space-y-1">
            <span className="text-xs font-medium">Expiry field in seconds</span>
            <Input value={jwt.expires_in_path} onChange={(event) => onChange({ ...jwt, expires_in_path: event.target.value })} spellCheck={false} disabled={disabled} />
          </label>
          <p className="text-xs text-muted-foreground">Leave blank to use the token’s built-in expiration when available.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="block min-w-0 space-y-1">
              <span className="text-xs font-medium">Auth header name</span>
              <Input value={jwt.header_name} onChange={(event) => onChange({ ...jwt, header_name: event.target.value })} spellCheck={false} disabled={disabled} />
            </label>
            <label className="block min-w-0 space-y-1">
              <span className="text-xs font-medium">Token prefix</span>
              <Input value={jwt.token_type} onChange={(event) => onChange({ ...jwt, token_type: event.target.value })} placeholder="None" spellCheck={false} disabled={disabled} />
            </label>
          </div>
        </div>
      </details>
    </div>
  );
}

export function HttpCredentialPicker({ origin, credentialId, onChange }: {
  origin: string;
  credentialId: string;
  onChange: (id: string) => void;
}) {
  const id = useId();
  const { credentials, save, remove } = useTableHttpRequests();
  const available = credentials.data?.credentials.filter((item) => item.origin === origin) ?? [];
  const selected = available.find((item) => item.id === credentialId);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"headers" | "jwt">("headers");
  const [headers, setHeaders] = useState(initialHeaders);
  const [jwt, setJwt] = useState(initialJwt);
  const latest = useRef({ origin, credentialId, onChange });
  useEffect(() => { latest.current = { origin, credentialId, onChange }; }, [origin, credentialId, onChange]);

  const problem = kind === "jwt" ? jwtProblem(jwt) : httpHeaderProblem(headers, true);
  const canSubmit = !!origin && !!name.trim() && !problem && !save.isPending;
  const closeForm = () => {
    setAdding(false);
    setHeaders(initialHeaders());
    setJwt(initialJwt());
    setName("");
    setKind("headers");
    save.reset();
  };
  const submit = () => {
    if (!canSubmit) return;
    const details = { name: name.trim(), origin };
    save.mutate(kind === "jwt" ? { ...details, kind, jwt } : { ...details, kind, headers }, {
      onSuccess: (credential) => {
        if (latest.current.origin === credential.origin) latest.current.onChange(credential.id);
        closeForm();
      },
    });
  };

  return (
    <div className="space-y-2.5 rounded-xl border p-3 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h4 id={`${id}-title`} className="text-sm font-medium">Authentication</h4>
        {credentials.data?.can_manage && !adding && (
          <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" disabled={!origin} onClick={() => { save.reset(); setAdding(true); }}>
            <Plus className="h-3 w-3" /> Add credential
          </Button>
        )}
      </div>
      <Select value={credentialId || "__none"} onValueChange={(value) => { setDeleting(false); onChange(value === "__none" ? "" : value); }}>
        <SelectTrigger aria-labelledby={`${id}-title`} className="h-9 min-w-0 [&>span]:truncate"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="__none">No authentication</SelectItem>
          {credentialId && !selected && <SelectItem value={credentialId} disabled>Credential unavailable</SelectItem>}
          {available.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}
        </SelectContent>
      </Select>
      {selected && (
        <p className="break-words text-xs text-muted-foreground">
          {selected.kind === "jwt" ? "Dynamic JWT" : "Saved headers"}
          {!!selected.header_names?.length && ` · ${selected.header_names.join(", ")}`}
        </p>
      )}
      {credentials.error && <p role="alert" className="text-xs text-destructive">{credentials.error.message}</p>}
      {credentialId && !selected && !credentials.isPending && !credentials.error && <p className="text-xs text-destructive">Choose a credential for this endpoint or select no authentication.</p>}
      {credentials.data?.can_manage && selected && !adding && (deleting ? (
        <div className="space-y-2 rounded-lg bg-muted/40 p-2.5">
          <p className="text-xs">Deleting {selected.name} will disconnect the imports and columns that use it.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" size="sm" disabled={remove.isPending} onClick={() => setDeleting(false)}>Cancel</Button>
            <Button type="button" variant="destructive" size="sm" disabled={remove.isPending} onClick={() => remove.mutate(selected.id, {
              onSuccess: () => {
                if (latest.current.credentialId === selected.id) latest.current.onChange("");
                setDeleting(false);
              },
            })}>Delete credential</Button>
          </div>
        </div>
      ) : <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs text-muted-foreground" onClick={() => { remove.reset(); setDeleting(true); }}>Delete credential</Button>)}
      {remove.error && <p role="alert" className="text-xs text-destructive">{remove.error.message}</p>}
      {adding && (
        <div className="space-y-3 rounded-lg bg-muted/40 p-2.5">
          <p className="text-xs text-muted-foreground">Workspace members can use this credential for <span className="break-all font-medium">{origin || "the configured API"}</span>.</p>
          <label className="block space-y-1">
            <span className="text-xs font-medium">Credential name</span>
            <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="CRM connection" className="h-8" maxLength={100} disabled={save.isPending} />
          </label>
          <Select value={kind} onValueChange={(value: "headers" | "jwt") => { save.reset(); setKind(value); }} disabled={save.isPending}>
            <SelectTrigger aria-label="Credential type" className="h-8"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="headers">Static headers</SelectItem>
              <SelectItem value="jwt">Dynamic JWT</SelectItem>
            </SelectContent>
          </Select>
          {kind === "jwt" ? <JwtFields jwt={jwt} onChange={setJwt} disabled={save.isPending} /> : (
            <HeaderFields headers={headers} onChange={setHeaders} secret disabled={save.isPending} />
          )}
          {save.error && <p role="alert" className="text-xs text-destructive">{save.error.message}</p>}
          {problem && ((kind === "jwt" && jwt.token_url) || (kind === "headers" && headers.every(({ name: label, value }) => label.trim() && value.trim()))) && (
            <p className="text-xs text-destructive">{problem}</p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" size="sm" disabled={save.isPending} onClick={closeForm}>Cancel</Button>
            <Button type="button" variant="cta" size="sm" disabled={!canSubmit} onClick={submit}>
              {save.isPending && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}
              Save credential
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

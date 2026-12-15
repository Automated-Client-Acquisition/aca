import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
const SEPARATORS = /[,;\n]+/;

/** "Kevin Burton <kb@x.com>" → { name: "Kevin Burton", address: "kb@x.com" }. */
function parseEntry(entry: string): { name: string; address: string; valid: boolean } {
  const trimmed = entry.trim();
  const angle = trimmed.match(/^(.*)<([^>]+)>\s*$/);
  const address = (angle ? angle[2] : trimmed).trim();
  const name = angle ? angle[1].trim().replace(/^"|"$/g, "") : "";
  return { name, address, valid: EMAIL_RE.test(address) };
}

function splitEntries(value: string): string[] {
  return value.split(SEPARATORS).map((part) => part.trim()).filter(Boolean);
}

/** Split a recipient list ("a@x.com, Bob <b@y.com>; c@z.com") into deduped addresses + invalid entries. */
export function parseRecipientList(value: string): { emails: string[]; invalid: string[] } {
  const emails: string[] = [];
  const invalid: string[] = [];
  for (const entry of splitEntries(value)) {
    const { address, valid } = parseEntry(entry);
    if (!valid) invalid.push(entry);
    else if (!emails.some((e) => e.toLowerCase() === address.toLowerCase())) emails.push(address);
  }
  return { emails, invalid };
}

/** Add entries to a list, skipping addresses that are already in it. */
export function appendRecipients(value: string, additions: string[]): string {
  const entries = splitEntries(value);
  const seen = new Set(entries.map((e) => parseEntry(e).address.toLowerCase()));
  for (const addition of additions) {
    const key = parseEntry(addition).address.toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    entries.push(addition.trim());
  }
  return entries.join(", ");
}

interface RecipientInputProps {
  label: string;
  /** Committed recipients, comma separated. */
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

/**
 * Gmail-style recipient field: typing an address then comma, semicolon, Enter, Tab,
 * space or clicking away turns it into a chip; pasting a list makes one chip per
 * address; Backspace in the empty field removes the last chip.
 */
export function RecipientInput({ label, value, onChange, disabled, placeholder }: RecipientInputProps) {
  const [pending, setPending] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const entries = splitEntries(value);

  const commit = (text: string) => {
    const additions = splitEntries(text);
    if (additions.length) onChange(appendRecipients(value, additions));
    setPending("");
  };

  const removeAt = (index: number) => {
    onChange(entries.filter((_, i) => i !== index).join(", "));
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const text = pending.trim();
    if ((e.key === "Enter" || e.key === "," || e.key === ";") && text) {
      e.preventDefault();
      commit(text);
    } else if (e.key === "Enter") {
      // Never let Enter in a recipient field send the message.
      e.preventDefault();
    } else if (e.key === "Tab" && text) {
      e.preventDefault();
      commit(text);
    } else if (e.key === "Backspace" && !pending && entries.length) {
      e.preventDefault();
      // Gmail puts the last chip back into the field for editing.
      const last = entries[entries.length - 1];
      onChange(entries.slice(0, -1).join(", "));
      setPending(last);
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text");
    if (!SEPARATORS.test(text) && !/\s/.test(text.trim())) return;
    e.preventDefault();
    // Pasted "a@x.com b@y.com" (space separated, no names) splits on spaces too.
    const normalized = text.includes("<") ? text : text.replace(/\s+/g, ",");
    commit(`${pending},${normalized}`);
  };

  return (
    <div className="flex items-start gap-2">
      <span className="w-7 shrink-0 pt-1 text-xs text-muted-foreground">{label}</span>
      <div
        className={cn(
          "flex min-h-7 flex-1 flex-wrap items-center gap-1 border-b py-0.5",
          disabled ? "cursor-not-allowed opacity-60" : "cursor-text",
        )}
        onClick={() => inputRef.current?.focus()}
      >
        {entries.map((entry, index) => {
          const { name, address, valid } = parseEntry(entry);
          return (
            <span
              key={`${entry}-${index}`}
              title={valid ? entry : `Not a valid email: ${entry}`}
              className={cn(
                "inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-xs",
                valid ? "bg-muted text-foreground" : "border-destructive bg-destructive/10 text-destructive",
              )}
            >
              <span className="truncate">{name || address}</span>
              {!disabled && (
                <button
                  type="button"
                  className="shrink-0 rounded-full opacity-60 hover:opacity-100"
                  aria-label={`Remove ${address}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    removeAt(index);
                  }}
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </span>
          );
        })}
        <input
          ref={inputRef}
          value={pending}
          aria-label={`${label} recipients`}
          onChange={(e) => {
            const next = e.target.value;
            // Typing a separator mid-text (mobile keyboards skip keydown) commits too.
            if (SEPARATORS.test(next)) commit(next);
            else if (/\s$/.test(next) && !next.includes("<") && parseEntry(next).valid) commit(next);
            else setPending(next);
          }}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onBlur={() => pending.trim() && commit(pending)}
          placeholder={entries.length ? "" : placeholder}
          disabled={disabled}
          className="h-6 min-w-[8rem] flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground"
        />
      </div>
    </div>
  );
}

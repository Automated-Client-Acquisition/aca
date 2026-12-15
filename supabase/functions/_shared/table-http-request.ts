import { Buffer } from 'node:buffer';
import { isIPv4 } from 'node:net';
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.81.1';
import { decryptApiKey, encryptApiKey } from './unipile-client.ts';
import type { CellResult, Row } from './table-runners.ts';
import { sendPinnedRequest, TableHttpResponseTooLargeError } from './table-http-transport.ts';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const DEADLINE_MS = 10_000;
const MAX_BODY_BYTES = 32_000;
const MAX_RESPONSE_BYTES = 64_000;
const MAX_IMPORT_RESPONSE_BYTES = 4_000_000;
const MAX_TOKEN_AGE_MS = 55 * 60_000;
const CREDENTIAL_FIELDS = 'id,name,origin,header_names,kind';
const PLACEHOLDER = /\{\{\s*([^{}]+?)\s*\}\}/g;
const DNS_NAME = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const RESERVED_HEADER = /^(?:host|content-(?:length|type)|accept-encoding|connection|transfer-encoding|trailer|upgrade|expect|idempotency-key|forwarded|x-forwarded-.*|proxy-.*)$/i;
const SECRET_HEADER = /^(?:authorization|cookie)$|(?:api[-_]?key|token|secret|password)/i;

export class HttpRequestConfigurationError extends Error {}

export const isHttpRequestColumn = (col: { type?: string; config?: { kind?: string } } | null) =>
  col?.type === 'enrichment' && col.config?.kind === 'http_request';

export function validateTableHttpUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new HttpRequestConfigurationError('Enter an absolute HTTPS endpoint.');
  }
  if (value.length > 8192 || value.includes('\\') || url.protocol !== 'https:' || !DNS_NAME.test(url.hostname) || url.hostname.length > 253 ||
      url.username || url.password || url.port || url.hash) {
    throw new HttpRequestConfigurationError('Use a public HTTPS hostname with the standard port, without credentials or a fragment in the URL.');
  }
  return url;
}

function readHttpConfig(raw: unknown) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new HttpRequestConfigurationError('Configure the HTTP request first.');
  }
  const config = raw as Record<string, unknown>;
  const method = typeof config.method === 'string' ? config.method : '';
  const url = typeof config.url === 'string' ? config.url.trim() : '';
  const body = typeof config.body === 'string' ? config.body.trim() : '';
  const responsePath = typeof config.response_path === 'string' ? config.response_path.trim() : '';
  const responseOutputs = readTableHttpOutputs(config.response_outputs ?? []);
  const headers = readTableHttpHeaders(config.headers ?? []);
  const credentialId = config.credential_id == null ? null : requireCredentialId(config.credential_id);
  if (!METHODS.includes(method)) throw new HttpRequestConfigurationError('Choose a supported HTTP method.');
  const authority = /^https:\/\/([^/?#]+)/i.exec(url)?.[1];
  if (!authority || /[{}\s]/.test(authority) || url.includes('\\') || url.length > 4096) {
    throw new HttpRequestConfigurationError('Enter a fixed HTTPS hostname. Reference columns in the path or query string.');
  }
  const origin = validateTableHttpUrl(url).origin;
  if (responsePath && (responsePath.length > 256 || !responsePath.split('.').every(Boolean))) {
    throw new HttpRequestConfigurationError('Enter a dot-separated response field path.');
  }
  if (body && method === 'GET') throw new HttpRequestConfigurationError('GET requests cannot include a body.');
  if (Buffer.byteLength(body) > MAX_BODY_BYTES) throw new HttpRequestConfigurationError('The request body exceeds 32 KB.');
  let jsonBody: unknown;
  if (body) {
    try {
      jsonBody = JSON.parse(body);
    } catch {
      throw new HttpRequestConfigurationError('Enter valid JSON and put column references inside JSON strings.');
    }
  }
  return { method, url, jsonBody, origin, responsePath, responseOutputs, credentialId, headers };
}

function validHeaderName(name: string): boolean {
  return /^[a-z][a-z0-9_-]{0,79}$/.test(name) && !RESERVED_HEADER.test(name);
}

export function readTableHttpHeaders(raw: unknown, credential = false): Record<string, string> {
  if (!Array.isArray(raw) || raw.length > 8) {
    throw new HttpRequestConfigurationError('Enter up to eight headers.');
  }
  const headers = new Map<string, string>();
  for (const header of raw) {
    const name = typeof header?.name === 'string' ? header.name.trim().toLowerCase() : '';
    const value = typeof header?.value === 'string' ? header.value.trim() : '';
    if (!validHeaderName(name) || headers.has(name)) {
      throw new HttpRequestConfigurationError('Enter distinct, supported header names.');
    }
    if (!credential && SECRET_HEADER.test(name)) {
      throw new HttpRequestConfigurationError('Save authentication headers in an encrypted credential.');
    }
    if (!/^[\x20-\x7e]{1,2048}$/.test(value)) {
      throw new HttpRequestConfigurationError('Enter valid header values of up to 2,048 characters.');
    }
    headers.set(name, value);
  }
  return Object.fromEntries(headers);
}

function validFieldPath(path: string): boolean {
  return path.length <= 256 && /^[^\s.]+(?:\.[^\s.]+)*$/.test(path);
}

function readTableHttpOutputs(raw: unknown) {
  if (!Array.isArray(raw) || raw.length > 12) throw new HttpRequestConfigurationError('Map up to 12 HTTP response fields.');
  const seen = new Set<string>();
  return raw.map((field) => {
    const key = typeof field?.key === 'string' ? field.key : '';
    const path = typeof field?.path === 'string' ? field.path.trim() : '';
    if (!/^out_[a-f0-9]{24}$/.test(key) || seen.has(key) || !validFieldPath(path)) {
      throw new HttpRequestConfigurationError('Each HTTP output needs a distinct column and response field path.');
    }
    seen.add(key);
    return { key, path };
  });
}

function readJwtCredential(raw: unknown) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new HttpRequestConfigurationError('Configure the JWT token exchange.');
  }
  const config = raw as Record<string, unknown>;
  const tokenUrl = validateTableHttpUrl(typeof config.token_url === 'string' ? config.token_url.trim() : '');
  const headers = readTableHttpHeaders(config.headers ?? [], true);
  const bodyType = config.body_type ?? 'json';
  if (bodyType !== 'json' && bodyType !== 'form') {
    throw new HttpRequestConfigurationError('Choose JSON or form data for the token exchange.');
  }
  let body: string | undefined;
  if (config.body != null && typeof config.body !== 'string') {
    throw new HttpRequestConfigurationError('Enter the token exchange body as text.');
  }
  if (typeof config.body === 'string' && config.body.trim()) {
    body = config.body.trim();
    if (Buffer.byteLength(body) > MAX_BODY_BYTES) {
      throw new HttpRequestConfigurationError('The token exchange body exceeds 32 KB.');
    }
    if (bodyType === 'json') {
      try {
        const parsed = JSON.parse(body);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
      } catch {
        throw new HttpRequestConfigurationError('Enter a JSON object for the token exchange body.');
      }
    }
  }
  const tokenPath = String(config.token_path ?? 'access_token').trim();
  const expiresInPath = String(config.expires_in_path ?? 'expires_in').trim();
  const headerName = String(config.header_name ?? 'authorization').trim().toLowerCase();
  const tokenType = String(config.token_type ?? 'Bearer').trim();
  if (!validFieldPath(tokenPath) || (expiresInPath && !validFieldPath(expiresInPath))) {
    throw new HttpRequestConfigurationError('Enter dot-separated token and expiry field paths.');
  }
  if (!validHeaderName(headerName)) throw new HttpRequestConfigurationError('Enter a supported JWT header name.');
  if (!/^[a-z\d_.-]{0,40}$/i.test(tokenType)) {
    throw new HttpRequestConfigurationError('Enter a token prefix like Bearer, or leave it blank for the raw token.');
  }
  return { tokenUrl: tokenUrl.href, headers, body, bodyType, tokenPath, expiresInPath, headerName, tokenType };
}

function requireCredentialId(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(value)) {
    throw new HttpRequestConfigurationError('Choose a valid saved credential.');
  }
  return value;
}

function encryptionKey(): string {
  const key = Deno.env.get('ENCRYPTION_KEY');
  if (!key || !/^[a-f\d]{64}$/i.test(key)) throw new HttpRequestConfigurationError('HTTP credential storage is unavailable.');
  return key;
}

export async function listHttpCredentials(supabase: SupabaseClient, organizationId: string) {
  const { data, error } = await supabase.from('table_http_credentials').select(CREDENTIAL_FIELDS)
    .eq('organization_id', organizationId).order('name');
  if (error) throw new Error('Could not load HTTP credentials.');
  return data ?? [];
}

export async function saveHttpCredential(supabase: SupabaseClient, organizationId: string, raw: Record<string, unknown>) {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  const kind = raw.kind ?? 'headers';
  if (kind !== 'headers' && kind !== 'jwt') throw new HttpRequestConfigurationError('Choose an HTTP credential type.');
  const origin = validateTableHttpUrl(typeof raw.origin === 'string' ? raw.origin.trim() : '');
  if (origin.pathname !== '/' || origin.search) throw new HttpRequestConfigurationError('Enter the credential’s HTTPS origin only.');
  if (!name || name.length > 100) throw new HttpRequestConfigurationError('Enter a credential name of up to 100 characters.');

  const jwt = kind === 'jwt' ? readJwtCredential(raw.jwt) : undefined;
  const headers = jwt ? undefined : readTableHttpHeaders(raw.headers, true);
  if (headers && !Object.keys(headers).length) throw new HttpRequestConfigurationError('Enter at least one authentication header.');
  const { data, error } = await supabase.from('table_http_credentials').insert({
    organization_id: organizationId,
    name,
    origin: origin.origin,
    kind,
    header_names: jwt ? [jwt.headerName] : Object.keys(headers ?? {}),
    encrypted_value: await encryptApiKey(JSON.stringify(jwt ?? headers), encryptionKey()),
  }).select(CREDENTIAL_FIELDS).single();
  if (error) throw new Error('Could not save the HTTP credential.');
  return data;
}

export async function deleteHttpCredential(supabase: SupabaseClient, organizationId: string, id: unknown) {
  const { error } = await supabase.from('table_http_credentials').delete()
    .eq('organization_id', organizationId).eq('id', requireCredentialId(id));
  if (error) throw new Error('Could not delete the HTTP credential.');
}

function rowValue(data: Row['data'], key: string): unknown {
  if (!Object.hasOwn(data, key) || data[key] == null || data[key] === '') {
    throw new HttpRequestConfigurationError(`Missing row value for {{${key}}}.`);
  }
  return data[key];
}

function rowText(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function mapBody(value: unknown, data: Row['data'], depth = 0): unknown {
  if (depth > 40) throw new HttpRequestConfigurationError('Request body is nested too deeply.');
  if (typeof value === 'string') {
    const exact = /^\{\{\s*([^{}]+?)\s*\}\}$/.exec(value);
    if (exact) return rowValue(data, exact[1]);
    return value.replace(PLACEHOLDER, (_, key) => rowText(rowValue(data, key)));
  }
  if (Array.isArray(value)) return value.map((item) => mapBody(item, data, depth + 1));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, mapBody(item, data, depth + 1)]));
  }
  return value;
}

export function prepareTableHttpRequest(raw: unknown) {
  const config = readHttpConfig(raw);
  return {
    ...config,
    forResponse(value: unknown) {
      return {
        value: readTableHttpPath(value, config.responsePath),
        extra: projectTableHttpFields(value, config.responseOutputs),
      };
    },
    forRow(data: Row['data']) {
      const rendered = config.url.replace(PLACEHOLDER, (_, key) => encodeURIComponent(rowText(rowValue(data, key))));
      if (rendered.length > 8192) throw new HttpRequestConfigurationError('The row’s request URL exceeds 8 KB.');
      const url = validateTableHttpUrl(rendered);
      if (url.origin !== config.origin) throw new HttpRequestConfigurationError('The request hostname changed after mapping the row.');
      const body = config.jsonBody === undefined ? undefined : JSON.stringify(mapBody(config.jsonBody, data));
      if (body !== undefined && Buffer.byteLength(body) > MAX_BODY_BYTES) {
        throw new HttpRequestConfigurationError('The row’s request body exceeds 32 KB.');
      }
      const headers = Object.fromEntries(Object.entries(config.headers).map(([name, value]) => {
        const rendered = value.replace(PLACEHOLDER, (_, key) => rowText(rowValue(data, key)));
        if (!/^[\x20-\x7e]{1,2048}$/.test(rendered)) {
          throw new HttpRequestConfigurationError(`The row value for header "${name}" is invalid or too long.`);
        }
        return [name, rendered];
      }));
      return { url, body, headers };
    },
  };
}

export function isPublicHttpAddress(address: string): boolean {
  if (!isIPv4(address)) return false;
  const [a, b, c] = address.split('.').map(Number);
  return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b < 32) ||
    (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113));
}

async function resolvePublicAddress(hostname: string, signal: AbortSignal): Promise<string> {
  const resolver = new URL('https://cloudflare-dns.com/dns-query');
  resolver.searchParams.set('name', hostname);
  resolver.searchParams.set('type', 'A');
  const response = await fetch(resolver, {
    headers: { Accept: 'application/dns-json' }, redirect: 'error', signal,
  });
  if (!response.ok) throw new HttpRequestConfigurationError('Could not resolve the request hostname.');
  const dns = await response.json();
  const addresses: string[] = (dns.Answer ?? []).filter((answer: { type: number }) => answer.type === 1)
    .map((answer: { data: string }) => answer.data);
  if (dns.Status !== 0 || !addresses.length || !addresses.every(isPublicHttpAddress)) {
    throw new HttpRequestConfigurationError('The endpoint must resolve to a public IPv4 address.');
  }
  return addresses[0];
}

export function readTableHttpPath(value: unknown, path: string): unknown {
  if (!path) return value;
  for (const key of path.split('.')) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) {
      throw new HttpRequestConfigurationError('The response field path did not match.');
    }
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

function projectTableHttpFields(value: unknown, fields: Array<{ key: string; path: string }>) {
  return Object.fromEntries(fields.map(({ key, path }) => {
    try {
      return [key, readTableHttpPath(value, path)];
    } catch (error) {
      if (!(error instanceof HttpRequestConfigurationError)) throw error;
      return [key, null];
    }
  }));
}

function redact(value: unknown, secrets: RegExp): unknown {
  if (typeof value === 'string') return value.replace(secrets, '[redacted]');
  if (Array.isArray(value)) return value.map((item) => redact(item, secrets));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [
      key.replace(secrets, '[redacted]'), redact(item, secrets),
    ]));
  }
  return value;
}

type TableHttpRequest = {
  url: string | URL;
  method: string;
  headers?: Record<string, string>;
  body?: string;
  maxResponseBytes?: number;
  idempotencyKey?: string;
};

type HttpResponse = { status: number; text: string };
type PublicRequest = Omit<TableHttpRequest, 'url' | 'headers' | 'maxResponseBytes' | 'idempotencyKey'> & {
  url: URL;
  headers: Record<string, string>;
  maxResponseBytes: number;
  contentType?: string;
  signal: AbortSignal;
};

class TableHttpTransportError extends Error {}

async function sendPublicHttp(request: PublicRequest): Promise<HttpResponse> {
  const { url, method, body, signal, maxResponseBytes } = request;
  let address: string;
  try {
    address = await resolvePublicAddress(url.hostname, signal);
    signal.throwIfAborted();
  } catch (error) {
    if (error instanceof HttpRequestConfigurationError) throw error;
    throw new HttpRequestConfigurationError('The request hostname could not be reached.');
  }
  const headers: Record<string, string> = {
    accept: 'application/json, text/plain',
    'accept-encoding': 'identity',
    ...request.headers,
  };
  if (body !== undefined) {
    headers['content-type'] = request.contentType ?? 'application/json';
    headers['content-length'] = String(Buffer.byteLength(body));
  }
  try {
    return await sendPinnedRequest(url, address, method, headers, body, signal, maxResponseBytes);
  } catch (error) {
    if (error instanceof HttpRequestConfigurationError) throw error;
    if (error instanceof TableHttpResponseTooLargeError) throw new HttpRequestConfigurationError(error.message);
    throw new TableHttpTransportError('The HTTP request failed or timed out.');
  }
}

function optionalHttpPath(value: unknown, path: string): unknown {
  if (!path) return undefined;
  try {
    return readTableHttpPath(value, path);
  } catch {
    return undefined;
  }
}

function jwtExpiry(token: string): number | undefined {
  const segments = token.split('.');
  if (segments.length !== 3) return undefined;
  try {
    // The provider validates authenticity. This unverified claim only shortens our cache TTL.
    const expiry = JSON.parse(Buffer.from(segments[1], 'base64url').toString('utf8')).exp;
    return typeof expiry === 'number' && Number.isFinite(expiry) ? expiry * 1000 : undefined;
  } catch {
    return undefined;
  }
}

function makeJwtTokenProvider(config: ReturnType<typeof readJwtCredential>, send: typeof sendPublicHttp) {
  type Token = { value: string; refreshAt: number };
  let cached: Token | undefined;
  let pending: Promise<Token> | undefined;

  const fetchToken = async () => {
    const started = Date.now();
    let response: HttpResponse;
    try {
      response = await send({
        url: validateTableHttpUrl(config.tokenUrl),
        method: 'POST',
        headers: config.headers,
        body: config.body,
        contentType: config.bodyType === 'form' ? 'application/x-www-form-urlencoded' : 'application/json',
        signal: AbortSignal.timeout(DEADLINE_MS),
        maxResponseBytes: MAX_RESPONSE_BYTES,
      });
    } catch {
      throw new HttpRequestConfigurationError('The JWT token exchange could not be completed. Check the HTTPS token endpoint.');
    }
    if (response.status < 200 || response.status >= 300) {
      throw new HttpRequestConfigurationError(`The JWT token endpoint returned HTTP ${response.status}.`);
    }
    let payload: unknown;
    try {
      payload = JSON.parse(response.text);
    } catch {
      throw new HttpRequestConfigurationError('The JWT token endpoint did not return JSON.');
    }
    const token = optionalHttpPath(payload, config.tokenPath);
    if (typeof token !== 'string' || !/^[\x21-\x7e]{1,8192}$/.test(token)) {
      throw new HttpRequestConfigurationError('The JWT token path did not return a valid token.');
    }
    const expiry = optionalHttpPath(payload, config.expiresInPath);
    const seconds = typeof expiry === 'string' && expiry.trim() ? Number(expiry) : expiry;
    const relativeExpiry = typeof seconds === 'number' && Number.isFinite(seconds)
      ? started + seconds * 1000
      : Infinity;
    const expiresAt = Math.min(started + MAX_TOKEN_AGE_MS, relativeExpiry, jwtExpiry(token) ?? Infinity);
    const remaining = expiresAt - Date.now();
    if (remaining <= 0) throw new HttpRequestConfigurationError('The JWT token endpoint returned an expired token.');
    return { value: token, refreshAt: expiresAt - Math.min(60_000, Math.floor(remaining / 10)) };
  };

  return {
    async get(): Promise<Token> {
      if (cached && Date.now() < cached.refreshAt) return cached;
      if (!pending) pending = fetchToken().then((token) => cached = token).finally(() => { pending = undefined; });
      return await pending;
    },
    invalidate(token: Token) {
      if (cached === token) cached = undefined;
    },
  };
}

function redactHttpText(text: string, values: string[], maxBytes: number): string {
  const secrets = values.flatMap((value) => [value, encodeURIComponent(value)])
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!secrets.length || !text) return text;

  const pattern = new RegExp(secrets.join('|'), 'g');
  let payload: unknown;
  let parsed = true;
  try {
    payload = JSON.parse(text);
  } catch {
    parsed = false;
  }
  const safe = parsed ? JSON.stringify(redact(payload, pattern)) : text.replace(pattern, '[redacted]');
  if (Buffer.byteLength(safe) > maxBytes) {
    throw new HttpRequestConfigurationError(`The response exceeds ${maxBytes / 1000} KB.`);
  }
  return safe;
}

export async function makeTableHttpClient(
  supabase: SupabaseClient,
  organizationId: string,
  config: { url: string | URL; credentialId?: string | null },
  send: typeof sendPublicHttp = sendPublicHttp,
) {
  const { origin } = validateTableHttpUrl(String(config.url));
  let headers: Record<string, string> = {};
  let jwt: ReturnType<typeof readJwtCredential> | undefined;
  if (config.credentialId) {
    const id = requireCredentialId(config.credentialId);
    const { data, error } = await supabase.from('table_http_credentials').select('origin,kind,encrypted_value')
      .eq('organization_id', organizationId).eq('id', id).maybeSingle();
    if (error) throw new Error('Could not load the HTTP credential.');
    if (!data) throw new HttpRequestConfigurationError('The saved credential was removed. Select another one.');
    if (data.origin !== origin) throw new HttpRequestConfigurationError('The saved credential belongs to a different HTTPS origin.');
    const decrypted = JSON.parse(await decryptApiKey(data.encrypted_value, encryptionKey()));
    if (data.kind === 'jwt') jwt = decrypted;
    else headers = decrypted;
  }
  const tokens = jwt && makeJwtTokenProvider(jwt, send);
  const secretHeaders = Object.values(headers).map((value) => value.replace(/^(?:Bearer|Basic)\s+/i, ''));

  return async (request: TableHttpRequest): Promise<HttpResponse> => {
    const url = validateTableHttpUrl(String(request.url));
    if (url.origin !== origin) throw new HttpRequestConfigurationError('The request moved to a different HTTPS origin.');
    if (request.body !== undefined && Buffer.byteLength(request.body) > MAX_BODY_BYTES) {
      throw new HttpRequestConfigurationError('The request body exceeds 32 KB.');
    }
    const maxResponseBytes = request.maxResponseBytes ?? MAX_RESPONSE_BYTES;
    if (!Number.isSafeInteger(maxResponseBytes) || maxResponseBytes < 1 || maxResponseBytes > MAX_IMPORT_RESPONSE_BYTES) {
      throw new HttpRequestConfigurationError('Invalid HTTP response size limit.');
    }

    const deadline = AbortSignal.timeout(tokens ? 2 * DEADLINE_MS : DEADLINE_MS);
    const sendWithToken = async (token?: string) => {
      if (deadline.aborted) throw new HttpRequestConfigurationError('The HTTP request timed out.');
      const auth = jwt && token
        ? { [jwt.headerName]: jwt.tokenType ? `${jwt.tokenType} ${token}` : token }
        : {};
      return await send({
        url,
        method: request.method,
        headers: {
          ...request.headers, ...headers, ...auth,
          ...(request.idempotencyKey ? { 'idempotency-key': request.idempotencyKey } : {}),
        },
        body: request.body,
        maxResponseBytes,
        signal: AbortSignal.any([deadline, AbortSignal.timeout(DEADLINE_MS)]),
      });
    };

    let token = await tokens?.get();
    let response = await sendWithToken(token?.value);
    if (response.status === 401 && tokens && token) {
      tokens.invalidate(token);
      // A refused GET can safely try a fresh token. Requests that might write
      // return the first status and never repeat the operation automatically.
      if (request.method === 'GET' && !deadline.aborted) {
        token = await tokens.get();
        response = await sendWithToken(token.value);
        if (response.status === 401) tokens.invalidate(token);
      }
    }
    const secrets = token ? [...secretHeaders, token.value] : secretHeaders;
    return { status: response.status, text: redactHttpText(response.text, secrets, maxResponseBytes) };
  };
}

function cell(outcome: CellResult['outcome'], value: unknown, error?: string, status?: number): CellResult {
  return {
    value, outcome, credits: 0,
    meta: { status: outcome, provider: 'HTTP Request', at: new Date().toISOString(), error, http_status: status },
  };
}

export async function makeHttpRequest(supabase: SupabaseClient, organizationId: string, config: unknown, run?: { id: string }) {
  const spec = prepareTableHttpRequest(config);
  const client = await makeTableHttpClient(supabase, organizationId, { url: spec.url, credentialId: spec.credentialId });

  return async (row: Row): Promise<CellResult> => {
    const finish = async (result: CellResult) => {
      if (!run) return result;
      const { error } = await supabase.rpc('finish_table_http_attempt', {
        p_run_id: run.id, p_row_id: row.id, p_result: result,
      });
      if (error) throw new Error('Could not persist the HTTP attempt result.');
      return result;
    };
    if (run) {
      const { data, error } = await supabase.rpc('claim_table_http_attempt', { p_run_id: run.id, p_row_id: row.id });
      if (error) throw new Error('Could not reserve this HTTP request.');
      if (data?.status === 'previous') {
        if (data.result) return data.result;
        return await finish(cell('error', null, 'The previous request was interrupted. Check the destination before running this row again.'));
      }
      if (data?.status === 'busy') return cell('error', null, 'An earlier request for this row is still in flight.');
      if (data?.status !== 'claimed') return cell('error', null, 'The run stopped before sending this request.');
    }

    let output: CellResult;
    let responseStatus: number | undefined;
    try {
      const { url, body, headers: requestHeaders } = spec.forRow(row.data);
      const response = await client({
        url,
        method: spec.method,
        headers: requestHeaders,
        body,
        idempotencyKey: run && spec.method !== 'GET' ? `aca-${run.id}-${row.id}` : undefined,
      });
      responseStatus = response.status;
      if (response.status < 200 || response.status >= 300) {
        output = cell('error', null, response.status >= 300 && response.status < 400
          ? `HTTP ${response.status} redirect. Enter the final URL.`
          : `The destination returned HTTP ${response.status}.`, response.status);
      } else {
        let value: unknown = response.text || `HTTP ${response.status}`;
        if (response.text) {
          try { value = JSON.parse(response.text); } catch { /* Keep plaintext responses. */ }
        }
        const projected = spec.forResponse(value);
        if (Buffer.byteLength(JSON.stringify(projected.value)) > MAX_RESPONSE_BYTES) {
          throw new HttpRequestConfigurationError('The response exceeds 64 KB.');
        }
        output = cell('found', projected.value, undefined, response.status);
        if (spec.responseOutputs.length) output.extra = projected.extra;
      }
    } catch (error) {
      const message = error instanceof HttpRequestConfigurationError
        ? error.message
        : error instanceof TableHttpTransportError && spec.method !== 'GET'
        ? 'The response could not be read. Check the destination before running this row again.'
        : 'The HTTP request failed or timed out.';
      output = cell('error', null, message, responseStatus);
    }
    return await finish(output);
  };
}

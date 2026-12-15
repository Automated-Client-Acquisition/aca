/* eslint-disable no-control-regex -- HTTP framing must reject raw control bytes. */
const MAX_HEADER_BYTES = 32_768;
const MAX_LINE_BYTES = 8192;
const HTTP_TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export class TableHttpResponseTooLargeError extends Error {
  constructor(limit: number) {
    super(`The response exceeds ${limit / 1000} KB.`);
  }
}

type Reader = { read(destination: Uint8Array): Promise<number | null> };

class ResponseReader {
  private readonly buffer = new Uint8Array(8192);
  private offset = 0;
  private length = 0;

  constructor(private readonly source: Reader) {}

  private async fill() {
    while (this.offset >= this.length) {
      const n = await this.source.read(this.buffer);
      if (n === null) return false;
      this.offset = 0;
      this.length = n;
    }
    return true;
  }

  async line(): Promise<string> {
    const bytes: number[] = [];
    while (await this.fill()) {
      while (this.offset < this.length) {
        const byte = this.buffer[this.offset++];
        if (byte === 0x0a) {
          if (bytes.pop() !== 0x0d) throw new Error('Invalid HTTP line ending.');
          return decoder.decode(Uint8Array.from(bytes));
        }
        if (bytes.length >= MAX_LINE_BYTES) throw new Error('HTTP response line is too long.');
        bytes.push(byte);
      }
    }
    throw new Error('Incomplete HTTP response line.');
  }

  async read(destination: Uint8Array): Promise<number> {
    let count = 0;
    while (count < destination.length && await this.fill()) {
      const n = Math.min(destination.length - count, this.length - this.offset);
      destination.set(this.buffer.subarray(this.offset, this.offset + n), count);
      this.offset += n;
      count += n;
    }
    return count;
  }

  async readExactly(destination: Uint8Array): Promise<void> {
    if (await this.read(destination) !== destination.length) throw new Error('Incomplete HTTP response body.');
  }
}

async function readHeaders(reader: ResponseReader): Promise<Map<string, string>> {
  const values = new Map<string, string>();
  let total = 0;
  while (true) {
    const line = await reader.line();
    if (!line) return values;
    total += encoder.encode(line).length + 2;
    if (total > MAX_HEADER_BYTES) throw new Error('HTTP response headers are too large.');
    const colon = line.indexOf(':');
    const name = line.slice(0, colon).toLowerCase();
    if (colon < 1 || !HTTP_TOKEN.test(name) || /[\x00-\x08\x0a-\x1f\x7f]/.test(line)) {
      throw new Error('Invalid HTTP response header.');
    }
    const value = line.slice(colon + 1).trim();
    if (values.has(name) && (name === 'content-length' || name === 'transfer-encoding')) {
      throw new Error('Ambiguous HTTP response framing.');
    }
    values.set(name, values.has(name) ? `${values.get(name)}, ${value}` : value);
  }
}

async function readChunked(reader: ResponseReader, body: Uint8Array, limit: number): Promise<number> {
  let size = 0;
  let metadata = 0;
  while (true) {
    const line = await reader.line();
    metadata += encoder.encode(line).length + 4;
    if (metadata > limit * 8 + MAX_HEADER_BYTES) throw new Error('Excessive HTTP chunk metadata.');
    const hex = line.split(';', 1)[0].trim();
    if (!/^[\da-f]+$/i.test(hex) || /[\x00-\x1f\x7f]/.test(line)) throw new Error('Invalid HTTP chunk length.');
    const count = Number.parseInt(hex, 16);
    if (!Number.isSafeInteger(count) || count > limit - size) throw new TableHttpResponseTooLargeError(limit);
    if (!count) {
      await readHeaders(reader); // Consume bounded trailers.
      return size;
    }
    await reader.readExactly(body.subarray(size, size + count));
    size += count;
    if (await reader.line() !== '') throw new Error('Invalid HTTP chunk ending.');
  }
}

async function decodeBody(body: Uint8Array, encoding: string | undefined, limit: number): Promise<string> {
  if (encoding !== 'gzip') return decoder.decode(body);
  const stream = new Blob([Uint8Array.from(body)]).stream().pipeThrough(new DecompressionStream('gzip'));
  const reader = stream.getReader();
  const text = new TextDecoder();
  const chunks: string[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) return chunks.join('') + text.decode();
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new TableHttpResponseTooLargeError(limit);
    }
    chunks.push(text.decode(value, { stream: true }));
  }
}

export async function readPinnedHttpResponse(source: Reader, maxResponseBytes: number): Promise<{ status: number; text: string }> {
  const reader = new ResponseReader(source);
  let status: number;
  let headers: Map<string, string>;
  let interim = 0;
  while (true) {
    const statusLine = await reader.line();
    const statusMatch = /^HTTP\/1\.[01] ([1-5]\d{2})(?: [^\r\n]*)?$/.exec(statusLine);
    if (!statusMatch) throw new Error('Invalid HTTP response status.');
    status = Number(statusMatch[1]);
    headers = await readHeaders(reader);
    if (status >= 200 || status === 101) break;
    if (++interim > 5) throw new Error('Too many interim HTTP responses.');
  }

  // Non-success responses retain only their status. No redirects are followed.
  if (status < 200 || status >= 300 || status === 204 || status === 205) return { status, text: '' };
  const transfer = headers.get('transfer-encoding')?.toLowerCase();
  const length = headers.get('content-length');
  const encoding = headers.get('content-encoding')?.toLowerCase();
  if (encoding && encoding !== 'identity' && encoding !== 'gzip') throw new Error('The server returned an unsupported HTTP content encoding.');
  if (transfer !== undefined && (transfer !== 'chunked' || length !== undefined)) {
    throw new Error('Unsupported or ambiguous HTTP response framing.');
  }
  if (length !== undefined) {
    if (!/^\d+$/.test(length)) throw new Error('Invalid HTTP content length.');
    const count = Number(length);
    if (!Number.isSafeInteger(count) || count > maxResponseBytes) throw new TableHttpResponseTooLargeError(maxResponseBytes);
    const body = new Uint8Array(count);
    await reader.readExactly(body);
    return { status, text: await decodeBody(body, encoding, maxResponseBytes) };
  }
  if (transfer === 'chunked') {
    const body = new Uint8Array(maxResponseBytes);
    const size = await readChunked(reader, body, maxResponseBytes);
    return { status, text: await decodeBody(body.subarray(0, size), encoding, maxResponseBytes) };
  }

  const body = new Uint8Array(maxResponseBytes + 1);
  const size = await reader.read(body);
  if (size > maxResponseBytes) throw new TableHttpResponseTooLargeError(maxResponseBytes);
  return { status, text: await decodeBody(body.subarray(0, size), encoding, maxResponseBytes) };
}

function encodeRequest(url: URL, method: string, values: Record<string, string>, body?: string): Uint8Array {
  const target = url.pathname + url.search;
  if (!HTTP_TOKEN.test(method) || /[\x00-\x20\x7f]/.test(target)) throw new Error('Invalid HTTP request line.');
  const headers = new Map<string, string>();
  for (const [name, value] of Object.entries(values)) {
    if (!HTTP_TOKEN.test(name) || /[^\x20-\x7e]/.test(value)) throw new Error('Invalid HTTP request header.');
    headers.set(name.toLowerCase(), value);
  }
  headers.set('host', url.hostname);
  headers.set('connection', 'close');
  headers.set('accept-encoding', 'identity');
  headers.delete('transfer-encoding');
  const payload = encoder.encode(body ?? '');
  if (body !== undefined || ['POST', 'PUT', 'PATCH'].includes(method)) {
    headers.set('content-length', String(payload.length));
  }
  else headers.delete('content-length');
  const fields = Array.from(headers, ([name, value]) => `${name}: ${value}\r\n`).join('');
  const head = encoder.encode(`${method} ${target} HTTP/1.1\r\n${fields}\r\n`);
  const request = new Uint8Array(head.length + payload.length);
  request.set(head);
  request.set(payload, head.length);
  return request;
}

export async function sendPinnedRequest(
  url: URL, address: string, method: string, headers: Record<string, string>, body: string | undefined, signal: AbortSignal,
  maxResponseBytes: number,
): Promise<{ status: number; text: string }> {
  signal.throwIfAborted();
  const request = encodeRequest(url, method, headers, body);
  let connection: Deno.Conn | undefined;
  const close = () => {
    try { connection?.close(); } catch { /* The TCP resource was consumed by startTls or already closed. */ }
  };
  let abort!: () => void;
  const aborted = new Promise<never>((_, reject) => {
    abort = () => {
      reject(signal.reason);
      close();
    };
  });

  signal.addEventListener('abort', abort, { once: true });
  const task = (async () => {
    try {
      // The address is the caller's validated numeric IP. The hostname is
      // used for certificate verification and SNI, without another DNS lookup.
      const tcp = await Deno.connect({ hostname: address, port: 443, transport: 'tcp' });
      connection = tcp;
      signal.throwIfAborted();
      const tls = await Deno.startTls(tcp, { hostname: url.hostname });
      connection = tls;
      signal.throwIfAborted();
      for (let offset = 0; offset < request.length;) {
        const n = await tls.write(request.subarray(offset));
        if (!n) throw new Error('HTTP request could not be written.');
        offset += n;
      }
      return await readPinnedHttpResponse(tls, maxResponseBytes);
    } finally {
      close();
    }
  })();
  try {
    return await Promise.race([task, aborted]);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

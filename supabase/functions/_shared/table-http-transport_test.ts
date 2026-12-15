import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { gzipSync } from 'node:zlib';
import { readPinnedHttpResponse, sendPinnedRequest, TableHttpResponseTooLargeError } from './table-http-transport.ts';

function response(text: string | Uint8Array, limit = 1024) {
  const bytes = typeof text === 'string' ? new TextEncoder().encode(text) : text;
  let offset = 0;
  return readPinnedHttpResponse({
    read(destination) {
      // Split the status, headers, chunk markers and payload across arbitrary reads.
      const end = Math.min(offset + 7, bytes.length);
      if (end === offset) return Promise.resolve(null);
      destination.set(bytes.subarray(offset, end));
      const count = end - offset;
      offset = end;
      return Promise.resolve(count);
    },
  }, limit);
}

Deno.test('pinned HTTP reads content-length and EOF-framed responses', async () => {
  assert.deepEqual(await response('HTTP/1.1 200 OK\r\nContent-Length: 3\r\n\r\nabc', 3), { status: 200, text: 'abc' });
  assert.deepEqual(await response('HTTP/1.0 200 OK\r\n\r\nabc', 3), { status: 200, text: 'abc' });
  assert.deepEqual(await response('HTTP/1.1 204 No Content\r\n\r\n'), { status: 204, text: '' });
});

Deno.test('pinned HTTP consumes interim responses and decodes chunked framing with trailers', async () => {
  assert.deepEqual(await response(
    'HTTP/1.1 103 Early Hints\r\nLink: </a>\r\n\r\nHTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n' +
    '2;sample=yes\r\nab\r\n3\r\ncde\r\n0\r\nX-Sample: done\r\n\r\n',
    5,
  ), { status: 200, text: 'abcde' });
});

Deno.test('pinned HTTP caps every framing mode and rejects truncated or ambiguous responses', async () => {
  const status = 'HTTP/1.1 200 OK\r\n';
  await assert.rejects(response(status + 'Content-Length: 3\r\n\r\nabc', 2), TableHttpResponseTooLargeError);
  await assert.rejects(response(status + 'Transfer-Encoding: chunked\r\n\r\n3\r\nabc\r\n0\r\n\r\n', 2), TableHttpResponseTooLargeError);
  await assert.rejects(response(status + '\r\nabc', 2), TableHttpResponseTooLargeError);
  await assert.rejects(response(status + 'Content-Length: 8\r\n\r\nabc'), /Incomplete/);
  await assert.rejects(response(status + 'Content-Length: 3\r\nTransfer-Encoding: chunked\r\n\r\nabc'), /ambiguous/);
  await assert.rejects(response(status + 'Content-Length: 3\r\nContent-Length: 3\r\n\r\nabc'), /Ambiguous/);
});

Deno.test('pinned HTTP returns redirect status without reading an untrusted body', async () => {
  assert.deepEqual(await response('HTTP/1.1 302 Found\r\nLocation: https://example.com\r\n\r\n'), { status: 302, text: '' });
});

Deno.test('pinned HTTP reads compressed provider results within their decoded size limit', async () => {
  const text = JSON.stringify({ data: ['a'.repeat(1000)] });
  const encoded = gzipSync(text);
  const head = Buffer.from(`HTTP/1.1 200 OK\r\nContent-Length: ${encoded.length}\r\nContent-Encoding: gzip\r\n\r\n`);
  const wire = Buffer.concat([head, encoded]);
  assert.deepEqual(await response(wire, 1024), { status: 200, text });
  await assert.rejects(response(wire, 256), TableHttpResponseTooLargeError);
});

Deno.test('pinned HTTP accepts an already aborted deadline without opening a socket', async () => {
  const abort = new Error('test deadline');
  await assert.rejects(sendPinnedRequest(new URL('https://example.com'), '203.0.113.1', 'GET', {}, undefined, AbortSignal.abort(abort), 1024), abort);
});

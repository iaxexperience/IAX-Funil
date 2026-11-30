import { it, expect, vi } from 'vitest';
import { postSigned, newSecret } from '@/features/support/webhooks.server';
async function hmacHex(secret: string, text: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
}
it('assina e o kit confere', async () => {
  const secret = newSecret();
  expect(secret).toMatch(/^whsec_[0-9a-f]{48}$/);
  let seen: { headers: Headers; body: string } | null = null;
  vi.stubGlobal('fetch', async (_u: string, init: RequestInit) => { seen = { headers: new Headers(init.headers), body: String(init.body) }; return new Response('{}', { status: 200 }); });
  const r = await postSigned('https://x.test/hook', secret, 'ping', { type: 'ping' });
  expect(r.ok).toBe(true);
  const ts = seen!.headers.get('x-iax-timestamp')!;
  const sig = seen!.headers.get('x-iax-signature')!.replace(/^sha256=/, '');
  expect(sig).toBe(await hmacHex(secret, `${ts}.${seen!.body}`));
  expect(sig).not.toBe(await hmacHex('outro', `${ts}.${seen!.body}`));
  vi.stubGlobal('fetch', async () => new Response('nope', { status: 401 }));
  const bad = await postSigned('https://x.test/hook', secret, 'ping', {});
  expect(bad).toMatchObject({ ok: false, status: 401 });
  vi.unstubAllGlobals();
});

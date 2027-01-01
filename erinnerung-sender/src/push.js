// Sends an empty web push message, signed with the key of this sender (VAPID, RFC 8292).
// The message carries no content: the app on the phone chooses the words itself.
const PUSH_HOSTS = ['web.push.apple.com', 'fcm.googleapis.com', 'updates.push.services.mozilla.com'];
const PUSH_DOMAINS = ['.push.apple.com', '.notify.windows.com', '.push.services.mozilla.com'];
const KEY_TYPE = { name: 'ECDSA', namedCurve: 'P-256' };

const base64Url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const jsonPart = value => base64Url(new TextEncoder().encode(JSON.stringify(value)));

// Only the push services of browsers, so the sender cannot be used to call any other address.
export function validEndpoint(endpoint) {
  let url;
  try { url = new URL(endpoint); } catch { return false; }
  return typeof endpoint === 'string' && endpoint.length < 1024 && url.protocol === 'https:' && !url.port && !url.username &&
    (PUSH_HOSTS.includes(url.hostname) || PUSH_DOMAINS.some(domain => url.hostname.endsWith(domain)));
}

export async function createKeys() {
  const pair = await crypto.subtle.generateKey(KEY_TYPE, true, ['sign', 'verify']);
  return { publicKey: base64Url(await crypto.subtle.exportKey('raw', pair.publicKey)), privateKey: await crypto.subtle.exportKey('jwk', pair.privateKey) };
}

export async function sendPush(endpoint, { publicKey, privateKey }, { subject, ttl, now = Date.now() }) {
  const key = await crypto.subtle.importKey('jwk', privateKey, KEY_TYPE, false, ['sign']);
  const unsigned = `${jsonPart({ typ: 'JWT', alg: 'ES256' })}.${jsonPart({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 3600, sub: subject })}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned));
  const response = await fetch(endpoint, {
    method: 'POST',
    redirect: 'manual',
    headers: { Authorization: `vapid t=${unsigned}.${base64Url(signature)}, k=${publicKey}`, TTL: String(ttl), Urgency: 'high' },
  });
  await response.body?.cancel();
  return response.status;
}

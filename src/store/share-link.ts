import type { FirePlan } from '../engine/types';
import { MAX_PLAN_BYTES, parsePlan } from './plan-store';
import { upgradeV1Plan } from './upgrade-plan';

// The plan travels in the URL fragment, which browsers do not send to the server.
/** Compressed plan: deflate-raw JSON as base64url. */
const PREFIX = '#p=';
/** Links made before compression: base64 of the URI-encoded JSON. */
const LEGACY_PREFIX = '#plan=';

/** Run bytes through a stream; rejects once the output is larger than any plan. */
async function pipe(
  bytes: Uint8Array<ArrayBuffer>,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array<ArrayBuffer>> {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) return new Uint8Array(await new Blob(chunks).arrayBuffer());
    size += value.length;
    if (size > MAX_PLAN_BYTES) {
      await reader.cancel();
      throw new Error('Plan is too large');
    }
    chunks.push(value);
  }
}

/** `baseUrl` is the page address without a fragment. */
export async function createShareLink(plan: FirePlan, baseUrl: string): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(plan));
  const bytes = await pipe(json, new CompressionStream('deflate-raw'));
  const base64 = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
  const base64url = base64.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  return `${baseUrl}${PREFIX}${base64url}`;
}

export function hasSharedPlan(hash: string): boolean {
  return hash.startsWith(PREFIX) || hash.startsWith(LEGACY_PREFIX);
}

/** Decode the plan in a share link's fragment. Rejects if the link is damaged. */
export async function readSharedPlan(hash: string): Promise<FirePlan> {
  if (hash.startsWith(LEGACY_PREFIX)) {
    // Some apps escape the base64 "=" padding when a link is pasted
    const base64 = decodeURIComponent(hash.slice(LEGACY_PREFIX.length));
    return upgradeV1Plan(parsePlan(decodeURIComponent(atob(base64))));
  }
  const base64 = hash.slice(PREFIX.length).replaceAll('-', '+').replaceAll('_', '/');
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  const json = await pipe(bytes, new DecompressionStream('deflate-raw'));
  return parsePlan(new TextDecoder().decode(json));
}

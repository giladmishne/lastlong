import { describe, it, expect } from 'vitest';
import { createShareLink, hasSharedPlan, readSharedPlan } from '../share-link';
import { FULL_PLAN } from './full-plan';

const legacyBase64 = btoa(encodeURIComponent(JSON.stringify(FULL_PLAN)));
const legacyHash = `#plan=${legacyBase64}`;

async function shareHash(plan = FULL_PLAN): Promise<string> {
  return new URL(await createShareLink(plan, 'https://example.com/')).hash;
}

describe('share links', () => {
  it('round-trips a plan, including non-ASCII text', async () => {
    const plan = { ...FULL_PLAN, children: [{ ...FULL_PLAN.children[0], name: 'Zoë 子' }] };
    const hash = await shareHash(plan);
    expect(hasSharedPlan(hash)).toBe(true);
    expect(hash).toMatch(/^#p=[\w-]+$/);
    expect(await readSharedPlan(hash)).toEqual(plan);
  });

  it('is less than half as long as the old format', async () => {
    expect((await shareHash()).length).toBeLessThan(legacyHash.length / 2);
  });

  it('still opens links in the old format', async () => {
    expect(hasSharedPlan(legacyHash)).toBe(true);
    expect(await readSharedPlan(legacyHash)).toEqual(FULL_PLAN);
    expect(legacyBase64).toMatch(/=$/);
    expect(await readSharedPlan(`#plan=${encodeURIComponent(legacyBase64)}`)).toEqual(FULL_PLAN);
  });

  it('rejects damaged links and links without a plan', async () => {
    const hash = await shareHash();
    await expect(readSharedPlan(hash.slice(0, hash.length / 2))).rejects.toThrow();
    await expect(readSharedPlan(legacyHash.slice(0, legacyHash.length / 2))).rejects.toThrow();
    await expect(readSharedPlan('#p=')).rejects.toThrow();
    await expect(readSharedPlan('#plan=')).rejects.toThrow();
    await expect(readSharedPlan(`#plan=${btoa('{}')}`)).rejects.toThrow('Not a Last Long plan');
  });

  it('rejects links that unpack to more than a plan can hold', async () => {
    const plan = { ...FULL_PLAN, children: [{ ...FULL_PLAN.children[0], name: 'x'.repeat(5_000_000) }] };
    const hash = await shareHash(plan);
    expect(hash.length).toBeLessThan(20_000);
    await expect(readSharedPlan(hash)).rejects.toThrow('too large');
  });

  it('ignores other fragments', () => {
    expect(hasSharedPlan('')).toBe(false);
    expect(hasSharedPlan('#fire-results')).toBe(false);
  });
});

import type { FirePlan } from '../engine/types';
import { normalizePlan } from './plan-store';

/** A plan kept under a name in this browser. Names are unique. */
export interface SavedPlan {
  name: string;
  /** ISO timestamp of the last save. */
  savedAt: string;
  plan: FirePlan;
}

const STORAGE_KEY = 'lastlong-saved-plans';

/** All saved plans, newest first; empty when there are none or storage is blocked. */
export function readSavedPlans(): SavedPlan[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((entry) => typeof entry?.name === 'string' && typeof entry.plan === 'object' && entry.plan)
      .map((entry) => ({
        name: entry.name,
        savedAt: typeof entry.savedAt === 'string' ? entry.savedAt : '',
        plan: normalizePlan(entry.plan),
      }));
  } catch {
    return [];
  }
}

// The functions below return the new list and throw if the browser refuses to
// store it. Each re-reads storage first so that another tab's changes survive.

function write(plans: SavedPlan[]): SavedPlan[] {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(plans));
  return plans;
}

/** Save under `name`, replacing a plan that already has it. */
export function savePlanAs(name: string, plan: FirePlan): SavedPlan[] {
  const others = readSavedPlans().filter((saved) => saved.name !== name);
  return write([{ name, savedAt: new Date().toISOString(), plan }, ...others]);
}

export function renameSavedPlan(name: string, newName: string): SavedPlan[] {
  const plans = readSavedPlans();
  if (newName !== name && plans.some((saved) => saved.name === newName)) {
    throw new Error(`You already have a plan named "${newName}"`);
  }
  return write(plans.map((saved) => (saved.name === name ? { ...saved, name: newName } : saved)));
}

export function deleteSavedPlan(name: string): SavedPlan[] {
  return write(readSavedPlans().filter((saved) => saved.name !== name));
}

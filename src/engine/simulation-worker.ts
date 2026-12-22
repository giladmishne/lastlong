import { runFullSimulation } from './projection';
import type { FirePlan, SimulationResult } from './types';

export type WorkerReply = { result: SimulationResult } | { error: string };

self.onmessage = (event: MessageEvent<FirePlan>) => {
  let reply: WorkerReply;
  try {
    reply = { result: runFullSimulation(event.data) };
  } catch (error) {
    reply = { error: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(reply);
};

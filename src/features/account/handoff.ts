import type { FirstLoginNextStep } from './types';

export type FirstLoginHandoff = {
  firstLoginProof: string;
  firstLoginProofExpiresAt: string | null;
  flowId: string;
  nextStep: Exclude<FirstLoginNextStep, 'LOGIN'>;
  phone: string;
  name: string;
};

let pendingHandoff: FirstLoginHandoff | null = null;

/**
 * Stores sensitive `firstLoginProof` in memory when transitioning from
 * API-ACC-04 (`FIRST_LOGIN_REQUIRED`) to FirstLoginMigration so proofs
 * are never placed in navigation URL params.
 */
export function setFirstLoginHandoff(handoff: FirstLoginHandoff): void {
  pendingHandoff = handoff;
}

export function consumeFirstLoginHandoff(): FirstLoginHandoff | null {
  const value = pendingHandoff;
  pendingHandoff = null;
  return value;
}

export type RephoneHandoff = {
  rephoneProof: string;
  rephoneProofExpiresAt: string | null;
};

let pendingRephoneHandoff: RephoneHandoff | null = null;

/**
 * Stores sensitive `rephoneProof` in memory when `API-ACC-06` or `API-ACC-08`
 * returns `PHONE_REQUIRED`, so proofs are never placed in navigation URL params.
 */
export function setRephoneHandoff(handoff: RephoneHandoff): void {
  pendingRephoneHandoff = handoff;
}

export function consumeRephoneHandoff(): RephoneHandoff | null {
  const value = pendingRephoneHandoff;
  pendingRephoneHandoff = null;
  return value;
}

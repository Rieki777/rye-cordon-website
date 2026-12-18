// Thrown inside decideGate()'s transaction by a gate kind's effects to roll
// it back and answer not_allowed (shared/gates.ts). Its own module so effects
// that live beside their station's code (shared/order-gate.ts) can throw it
// without importing gates.ts at runtime.
export class GateNotAllowed extends Error {}

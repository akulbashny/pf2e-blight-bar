// Bridge from applyDamage wrapper → preUpdateActor (sync).
// Queue handles rapid successive hits.
export const pendingBlightMap = new Map();     // tokenId → Array<{ value, source }>

// Written synchronously by preUpdateActor after computing the HP/blight split.
// Consumed in the applyDamage post-wrap to annotate the PF2E damage-taken message.
export const pendingBreakdownMap = new Map();  // tokenId → { blightTaken, normalTaken, source }

// Note: applied-blight records for undo tracking live as flags on the
// damage-taken chat messages themselves (flags.pf2e-blight-bar.appliedBlight),
// so they survive reloads. Only the transient per-application bridges are here.

// Bridge from undoDamage wrapper → preUpdateActor undo branch.
// undoDamage wrapper pushes here; preUpdateActor consumes it synchronously.
export const pendingUndoBlightMap = new Map(); // tokenId → Array<{ value }>

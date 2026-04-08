// Bridge from applyDamage wrapper → preUpdateActor (sync).
// Queue handles rapid successive hits.
export const pendingBlightMap = new Map();     // tokenId → Array<{ value, source }>

// Written synchronously by preUpdateActor after computing the HP/blight split.
// Consumed in the applyDamage post-wrap to annotate the PF2E damage-taken message.
export const pendingBreakdownMap = new Map();  // tokenId → { blightTaken, normalTaken, source }

// Keyed by the damage-taken chat message ID — populated after applyDamage resolves.
// Each blight application links to its specific message so undo can target it precisely,
// regardless of the order in which cards are reverted.
export const appliedBlightByMsg = new Map();   // msgId   → { value, tokenId }

// Bridge from undoDamage wrapper → preUpdateActor undo branch.
// undoDamage wrapper pushes here; preUpdateActor consumes it synchronously.
export const pendingUndoBlightMap = new Map(); // tokenId → Array<{ value }>

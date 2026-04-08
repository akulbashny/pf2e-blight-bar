import { pendingBlightMap, pendingBreakdownMap, appliedBlightByMsg, pendingUndoBlightMap } from "./state.js";
import { bbLog } from "../utils.js";

// ── libWrapper: intercept ActorPF2e.applyDamage ───────────────────────────────
// Wraps applyDamage so we see blight/blight-healing instances before the HP write.
//
// After wrapped() resolves, PF2E has created a damage-taken chat message with the
// AppliedDamageFlag stored in flags.pf2e.appliedDamage. We find that message,
// link our blight record to it by ID for undo tracking, and annotate the chat card.
export function registerDamageIntercept() {
  if (typeof libWrapper === "undefined") {
    console.warn("[Blight Bar] libWrapper not found — blight detection requires libWrapper.");
    return;
  }

  // ── applyDamage wrapper ────────────────────────────────────────────────────
  libWrapper.register(
    "pf2e-blight-bar",
    "CONFIG.Actor.documentClass.prototype.applyDamage",
    async function(wrapped, params) {
      const damage = params?.damage;
      const token  = params?.token;

      let net = 0;
      if (damage && token && typeof damage === "object") {
        const instances = damage.instances ?? [];
        bbLog(`applyDamage: intercepted for token "${token.name}" (${token.id}), ${instances.length} instance(s)`);

        let blightAmt = 0, healingAmt = 0;
        for (const inst of instances) {
          bbLog(`  instance type="${inst.type}" total=${inst.total}`);
          if (inst.type === "blight")         blightAmt  += inst.total ?? 0;
          if (inst.type === "blight-healing") healingAmt += inst.total ?? 0;
        }

        net = blightAmt - healingAmt;
        if (net !== 0) {
          const source = params?.item?.name ?? params?.message?.flags?.pf2e?.origin?.name ?? "unknown source";
          bbLog(`applyDamage: net blight=${net} from "${source}" — queuing for token ${token.id}`);
          if (!pendingBlightMap.has(token.id)) pendingBlightMap.set(token.id, []);
          pendingBlightMap.get(token.id).push({ value: net, source });
        } else {
          bbLog(`applyDamage: no blight in this roll — passing through`);
        }
      }

      const result = await wrapped(params);

      // After wrapped: PF2E has created a damage-taken message for this actor.
      // Link our blight record to it for undo tracking and annotate the chat card.
      if (net !== 0 && token?.actor) {
        const actorUuid = token.actor.uuid;
        const breakdown = pendingBreakdownMap.get(token.id);
        pendingBreakdownMap.delete(token.id);

        const msg = [...game.messages].reverse().find(m =>
          m.flags?.pf2e?.context?.type === "damage-taken" &&
          m.flags?.pf2e?.appliedDamage?.uuid === actorUuid &&
          !appliedBlightByMsg.has(m.id)
        );

        if (msg) {
          appliedBlightByMsg.set(msg.id, { value: net, tokenId: token.id });
          bbLog(`applyDamage: linked blight ${net} to damage-taken msg ${msg.id}`);

          if (breakdown) {
            const parts = [];
            if (breakdown.normalTaken > 0) parts.push(`<strong>${breakdown.normalTaken}</strong> HP`);
            if (breakdown.blightTaken > 0) parts.push(`<strong>${breakdown.blightTaken}</strong> Blight`);
            const breakdownLine = `<div class="bb-blight-breakdown" style="font-size:0.85em;opacity:0.8;margin-top:2px;">↳ ${parts.join(" + ")} (from ${breakdown.source})</div>`;
            await msg.update({ content: msg.content + breakdownLine });
          }
        } else {
          console.warn("[Blight Bar] applyDamage: could not find damage-taken message — undo may not reverse blight.");
        }
      }

      return result;
    },
    "MIXED"
  );

  console.log("[Blight Bar] libWrapper registered for ActorPF2e.applyDamage.");

  // ── undoDamage wrapper ─────────────────────────────────────────────────────
  // PF2E's undoDamage() calls actor.update(..., { damageUndo: true }) directly,
  // bypassing applyDamage. We match the AppliedDamageFlag to its damage-taken
  // message using reference equality so out-of-order undos work correctly.
  libWrapper.register(
    "pf2e-blight-bar",
    "CONFIG.Actor.documentClass.prototype.undoDamage",
    async function(wrapped, appliedDamage) {
      const msg = game.messages.find(m => {
        if (!appliedBlightByMsg.has(m.id)) return false;
        // Reference equality: PF2E passes this.flags.pf2e.appliedDamage directly.
        // Deep equality breaks when PF2E mutates isReverted on the flag after a prior undo.
        return m.flags?.pf2e?.appliedDamage === appliedDamage;
      });

      if (msg) {
        const record = appliedBlightByMsg.get(msg.id);
        appliedBlightByMsg.delete(msg.id);
        bbLog(`undoDamage: found blight record for msg ${msg.id} — reversing ${record.value} blight on token ${record.tokenId}`);

        if (!pendingUndoBlightMap.has(record.tokenId)) pendingUndoBlightMap.set(record.tokenId, []);
        pendingUndoBlightMap.get(record.tokenId).push({ value: record.value });

        const annotation = `<div class="bb-blight-breakdown" style="font-size:0.85em;opacity:0.8;margin-top:2px;">↳ Reversed: <strong>${Math.abs(record.value)}</strong> Blight restored</div>`;
        msg.update({ content: msg.content + annotation });
      } else {
        bbLog("undoDamage: no blight record for this application — nothing to reverse");
      }

      return wrapped(appliedDamage);
    },
    "MIXED"
  );

  console.log("[Blight Bar] libWrapper registered for ActorPF2e.undoDamage.");
}


// ── preUpdateActor: intercept blight damage and undo ─────────────────────────
// Runs synchronously before the actor write — the only place we can atomically
// modify both HP and blight in a single transaction with no race conditions.
//
// APPLY  (!options.damageUndo): consume pendingBlightMap, strip blight from HP loss.
// UNDO   (options.damageUndo):  consume pendingUndoBlightMap, inject blight reversal.
export function registerPreUpdateActorHook() {
  Hooks.on("preUpdateActor", (actor, changes, options) => {
    const proposedHP = foundry.utils.getProperty(changes, "system.attributes.hp.value");
    if (proposedHP === undefined) return;

    const currentHP = actor.system.attributes.hp.value;

    const token = canvas.tokens.placeables.find(t => t.actor?.id === actor.id);
    if (!token) {
      console.warn("[Blight Bar] preUpdateActor: no token on scene for", actor.name);
      return;
    }

    // ── UNDO branch ────────────────────────────────────────────────────────
    if (options?.damageUndo === true) {
      const queue = pendingUndoBlightMap.get(token.id);
      if (!queue?.length) {
        bbLog(`preUpdateActor [UNDO]: no pending blight reversal for ${actor.name}`);
        return;
      }

      const pending = queue.shift();
      if (!queue.length) pendingUndoBlightMap.delete(token.id);

      const currentBlight  = actor.system.attributes.blight ?? 0;
      const restoredBlight = Math.max(0, currentBlight - pending.value);
      bbLog(`preUpdateActor [UNDO]: ${actor.name} blight ${currentBlight} - ${pending.value} → ${restoredBlight}`);
      foundry.utils.setProperty(changes, "system.attributes.blight", restoredBlight);
      return;
    }

    // ── APPLY branch ───────────────────────────────────────────────────────
    if (proposedHP >= currentHP) return;

    const queue = pendingBlightMap.get(token.id);
    if (!queue?.length) {
      bbLog(`preUpdateActor [APPLY]: no pending blight for ${actor.name} — HP write passes through`);
      return;
    }

    const pending = queue.shift();
    if (!queue.length) pendingBlightMap.delete(token.id);

    const hpLoss      = currentHP - proposedHP;
    const blightTaken = Math.min(Math.abs(pending.value), hpLoss);
    const normalTaken = hpLoss - blightTaken;
    const adjustedHP  = currentHP - normalTaken;

    bbLog(`preUpdateActor [APPLY]: ${actor.name} HP ${currentHP}→${adjustedHP} | hpLoss=${hpLoss} blight=${blightTaken} normal=${normalTaken}`);
    foundry.utils.setProperty(changes, "system.attributes.hp.value", adjustedHP);

    if (options != null && typeof options.damageTaken === "number") {
      options.damageTaken = normalTaken;
      bbLog(`preUpdateActor [APPLY]: corrected options.damageTaken → ${normalTaken}`);
    }

    const currentBlight = actor.system.attributes.blight ?? 0;
    const newBlight     = Math.max(0, currentBlight + pending.value);
    bbLog(`preUpdateActor [APPLY]: ${actor.name} blight ${currentBlight} + ${pending.value} → ${newBlight}`);
    foundry.utils.setProperty(changes, "system.attributes.blight", newBlight);

    // Pass breakdown to the post-wrap so it can annotate the PF2E damage-taken message.
    pendingBreakdownMap.set(token.id, { blightTaken: Math.abs(pending.value), normalTaken, source: pending.source });
  });
}


// ── renderChatMessage: rewrite damage total on roll cards with blight ─────────
// Purely visual — modifies the rendered DOM, no DB write.
// Fires on every render (initial + re-renders), so the split persists across refreshes.
export function registerChatAnnotation() {
  Hooks.on("renderChatMessage", (message, html) => {
    const rolls = message.rolls;
    if (!rolls?.length) return;

    for (const roll of rolls) {
      const instances = roll.instances;
      if (!instances?.length) continue;

      let blightTotal = 0;
      let normalTotal = 0;
      for (const inst of instances) {
        const v = inst.total ?? 0;
        if (inst.type === "blight")              blightTotal += v;
        else if (inst.type !== "blight-healing") normalTotal += v;
      }

      if (blightTotal === 0) return;

      // html may be a jQuery object or a plain HTMLElement depending on Foundry version
      const root    = html[0] ?? html;
      const totalEl = root.querySelector?.("h4.dice-total");
      if (!totalEl) return;

      const normalPart = normalTotal > 0
        ? `${normalTotal} <span style="font-size:0.7em;font-weight:normal;opacity:0.75;">Damage</span> <span style="opacity:0.5;">+</span> `
        : "";
      const blightPart = `<span style="color:#9b59b6;">${blightTotal} <span style="font-size:0.7em;font-weight:normal;">Blight</span></span>`;
      totalEl.innerHTML = normalPart + blightPart;
      break;
    }
  });
}

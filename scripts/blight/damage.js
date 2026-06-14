import { pendingBlightMap, pendingBreakdownMap, pendingUndoBlightMap } from "./state.js";
import { bbLog } from "../utils.js";

const MOD = "pf2e-blight-bar";

// ── GM-routed chat message updates ────────────────────────────────────────────
// Players usually don't own the PF2E damage-taken message, so a direct
// msg.update() fails with a permission error and the breakdown annotation and
// undo record are lost. Those updates are emitted over the module's own socket
// (requires "socket": true in module.json) and performed by the GM's client.
const SOCKET = "module.pf2e-blight-bar";

export function registerSocketHandlers() {
  game.socket.on(SOCKET, (data) => {
    // Socket events broadcast to every other client — only the active GM
    // executes, so two logged-in GMs can't apply the same update twice.
    if (game.user !== game.users.activeGM) return;
    if (data?.action === "updateMessage") {
      bbLog(`socket: updateMessage for msg ${data.msgId}`);
      game.messages.get(data.msgId)?.update(data.update);
    }
  });
}

async function updateMessage(msg, update) {
  if (msg.canUserModify(game.user, "update")) return msg.update(update);
  if (game.users.activeGM) {
    bbLog(`updateMessage: no permission for msg ${msg.id} — routing through GM socket`);
    return game.socket.emit(SOCKET, { action: "updateMessage", msgId: msg.id, update });
  }
  console.warn(`[Blight Bar] Cannot update chat message ${msg.id} — no permission and no GM connected.`);
}

// ── libWrapper: intercept ActorPF2e.applyDamage ───────────────────────────────
// Wraps applyDamage so we see blight/blight-healing instances before the HP write.
//
// After wrapped() resolves, PF2E has created a damage-taken chat message with the
// AppliedDamageFlag stored in flags.pf2e.appliedDamage. We find that message,
// store our blight record on it as a flag for undo tracking (survives reloads),
// and annotate the chat card.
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
      let entry = null;
      if (damage && token && typeof damage === "object") {
        const instances = damage.instances ?? [];
        bbLog(`applyDamage: intercepted for token "${token.name}" (${token.id}), ${instances.length} instance(s)`);

        let blightAmt = 0, healingAmt = 0, normalAmt = 0;
        for (const inst of instances) {
          bbLog(`  instance type="${inst.type}" total=${inst.total}`);
          if (inst.type === "blight")              blightAmt  += inst.total ?? 0;
          else if (inst.type === "blight-healing") healingAmt += inst.total ?? 0;
          else                                     normalAmt  += inst.total ?? 0;
        }

        net = blightAmt - healingAmt;
        if (net !== 0) {
          const source = params?.item?.name ?? params?.message?.flags?.pf2e?.origin?.name
            ?? game.i18n.localize("BLIGHTBAR.Chat.UnknownSource");
          bbLog(`applyDamage: net blight=${net} from "${source}" — queuing for token ${token.id}`);
          entry = { value: net, source, normalDamage: normalAmt };
          if (!pendingBlightMap.has(token.id)) pendingBlightMap.set(token.id, []);
          pendingBlightMap.get(token.id).push(entry);
        } else {
          bbLog(`applyDamage: no blight in this roll — passing through`);
        }
      }

      let result;
      let consumed = false;
      try {
        result = await wrapped(params);
      } finally {
        // If preUpdateActor never consumed our entry (damage fully absorbed, no
        // token on the active scene, or wrapped() threw), discard it — a stale
        // entry would convert part of the next unrelated hit into blight.
        if (entry) {
          const queue = pendingBlightMap.get(token.id);
          const idx   = queue?.indexOf(entry) ?? -1;
          consumed    = idx < 0;
          if (idx >= 0) {
            queue.splice(idx, 1);
            if (!queue.length) pendingBlightMap.delete(token.id);
            bbLog(`applyDamage: pending blight for token ${token.id} was never consumed — discarded`);
          }
        }
      }

      // After wrapped: PF2E has created a damage-taken message for this actor.
      // Link our blight record to it for undo tracking and annotate the chat card.
      if (consumed && token?.actor) {
        const actorUuid = token.actor.uuid;
        const breakdown = pendingBreakdownMap.get(token.id);
        pendingBreakdownMap.delete(token.id);

        const msg = [...game.messages].reverse().find(m =>
          m.flags?.pf2e?.context?.type === "damage-taken" &&
          m.flags?.pf2e?.appliedDamage?.uuid === actorUuid &&
          !m.flags?.[MOD]?.appliedBlight
        );

        if (msg) {
          bbLog(`applyDamage: linked blight ${net} to damage-taken msg ${msg.id}`);

          // Persist the blight record on the message itself so undo still
          // reverses blight after a reload.
          const update = { [`flags.${MOD}.appliedBlight`]: { value: net, tokenId: token.id } };
          if (breakdown) {
            const parts = [];
            if (breakdown.normalTaken > 0) parts.push(`<strong>${breakdown.normalTaken}</strong> ${game.i18n.localize("BLIGHTBAR.Chat.HP")}`);
            if (breakdown.blightTaken > 0) parts.push(`<strong>${breakdown.blightTaken}</strong> ${game.i18n.localize("BLIGHTBAR.Chat.Blight")}`);
            const from = game.i18n.format("BLIGHTBAR.Chat.From", { source: breakdown.source });
            update.content = `${msg.content}<div class="bb-blight-breakdown" style="font-size:0.85em;opacity:0.8;margin-top:2px;">↳ ${parts.join(" + ")} (${from})</div>`;

            // PF2E recorded the full pre-split damage (HP + blight) as the HP
            // undo delta, so its "undo damage" button would restore the blight
            // portion to HP too — over-restoring. Rewrite the recorded hp.value
            // delta to the HP actually taken so undo only touches real HP.
            // (Only runs when blight was involved; pure-HP cards are untouched.)
            const applied  = foundry.utils.deepClone(msg.flags.pf2e.appliedDamage);
            const hpUpdate = applied?.updates?.find(u => u.path === "system.attributes.hp.value");
            if (hpUpdate && hpUpdate.value !== breakdown.normalTaken) {
              bbLog(`applyDamage: correcting recorded HP undo delta ${hpUpdate.value} → ${breakdown.normalTaken}`);
              hpUpdate.value = breakdown.normalTaken;
              update["flags.pf2e.appliedDamage"] = applied;
            }
          }
          await updateMessage(msg, update);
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
        if (!m.flags?.[MOD]?.appliedBlight) return false;
        // Reference equality: PF2E passes this.flags.pf2e.appliedDamage directly.
        // Deep equality breaks when PF2E mutates isReverted on the flag after a prior undo.
        return m.flags?.pf2e?.appliedDamage === appliedDamage;
      });

      if (msg) {
        const record = msg.flags[MOD].appliedBlight;
        bbLog(`undoDamage: found blight record for msg ${msg.id} — reversing ${record.value} blight on token ${record.tokenId}`);

        if (!pendingUndoBlightMap.has(record.tokenId)) pendingUndoBlightMap.set(record.tokenId, []);
        pendingUndoBlightMap.get(record.tokenId).push({ value: record.value });

        const reversed   = game.i18n.format("BLIGHTBAR.Chat.Reversed", { amount: Math.abs(record.value) });
        const annotation = `<div class="bb-blight-breakdown" style="font-size:0.85em;opacity:0.8;margin-top:2px;">↳ ${reversed}</div>`;
        // Remove the record in the same write so the reversal can never be applied twice.
        updateMessage(msg, { content: msg.content + annotation, [`flags.${MOD}.-=appliedBlight`]: null });
      } else {
        bbLog("undoDamage: no blight record for this application — nothing to reverse");
      }

      return wrapped(appliedDamage);
    },
    "MIXED"
  );

  console.log("[Blight Bar] libWrapper registered for ActorPF2e.undoDamage.");
}


// ── _preUpdate: intercept blight damage and undo ──────────────────────────────
// Runs synchronously before the actor write — the only place we can atomically
// modify both HP and blight in a single transaction with no race conditions.
//
// The split is applied inside Actor#_preUpdate (via libWrapper) rather than a
// preUpdateActor hook listener: _preUpdate always runs before the hook chain,
// so other modules' listeners (e.g. damage-numbers reading the proposed HP
// change for its popup) see the already-corrected HP value regardless of load
// order. Falls back to the plain hook without libWrapper — cosmetic only,
// since without libWrapper no blight is ever queued.
//
// APPLY  (!options.damageUndo): consume pendingBlightMap, strip blight from HP loss.
// UNDO   (options.damageUndo):  consume pendingUndoBlightMap, inject blight reversal.
export function registerPreUpdateActorHook() {
  if (typeof libWrapper !== "undefined") {
    libWrapper.register(
      MOD,
      "CONFIG.Actor.documentClass.prototype._preUpdate",
      async function(wrapped, changes, options, user) {
        _applyBlightSplit(this, changes, options);
        return wrapped(changes, options, user);
      },
      "WRAPPER"
    );
    console.log("[Blight Bar] libWrapper registered for ActorPF2e._preUpdate.");
  } else {
    Hooks.on("preUpdateActor", (actor, changes, options) => _applyBlightSplit(actor, changes, options));
  }
}

function _applyBlightSplit(actor, changes, options) {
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

    // PF2E feeds the recorded (pre-split) damage total into the undo floaty
    // text — correct it to the HP actually being restored by this write.
    if (options != null && typeof options.damageTaken === "number") {
      options.damageTaken = currentHP - proposedHP;
      bbLog(`preUpdateActor [UNDO]: corrected options.damageTaken → ${options.damageTaken}`);
    }
    foundry.utils.setProperty(options, `${MOD}.blightDelta`, -pending.value);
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

  const hpLoss = currentHP - proposedHP;
  // When the proposed HP clamps at 0, hpLoss no longer reveals how the roll
  // split between normal and blight damage — fall back to the rolled normal
  // damage so blight cannot shield the actor from a lethal normal portion.
  const normalTaken = proposedHP === 0
    ? Math.min(pending.normalDamage ?? 0, hpLoss)
    : Math.max(0, hpLoss - Math.abs(pending.value));
  const blightTaken = hpLoss - normalTaken;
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

  // Marker for the blight popup — travels with the broadcast operation so
  // every connected client can show the scrolling text.
  foundry.utils.setProperty(options, `${MOD}.blightDelta`, pending.value);

  // Pass breakdown to the post-wrap so it can annotate the PF2E damage-taken message.
  pendingBreakdownMap.set(token.id, { blightTaken: Math.abs(pending.value), normalTaken, source: pending.source });
}


// ── updateActor: purple blight popup over the token ──────────────────────────
// Driven by the blightDelta marker set in _applyBlightSplit. The marker travels
// inside the update operation, so this hook fires with it on every client and
// each shows its own scrolling text. Gated by the world setting "blight-popup"
// and core's scrolling-status-text setting.
export function registerBlightPopup() {
  Hooks.on("updateActor", (actor, _changed, options) => {
    const delta = foundry.utils.getProperty(options ?? {}, `${MOD}.blightDelta`);
    if (!delta) return;
    if (!game.settings.get(MOD, "blight-popup")) return;
    if (game.settings.get("core", "scrollingStatusText") !== true) return;

    const text = `${delta > 0 ? "+" : "-"}${Math.abs(delta)}`;
    const fill = game.settings.get(MOD, "blight-popup-color") || "#9b59b6";
    // Size like PF2E's own damage numbers (16 + 32 * percent-of-max-HP) so the
    // two read at the same scale.
    const hpMax    = actor.system?.attributes?.hp?.max;
    const percent  = hpMax ? Math.clamp(Math.abs(delta) / hpMax, 0, 1) : 0.5;
    const fontSize = 16 + 32 * percent;
    bbLog(`blightPopup: "${text}" (${fill}, ${Math.round(fontSize)}px) on ${actor.name}`);
    for (const token of actor.getActiveTokens()) {
      if (!token.visible || !token.renderable) continue;
      // Offset to the right of token center so it doesn't sit on top of the
      // HP number PF2E spawns at the same moment.
      canvas.interface.createScrollingText({ x: token.center.x + token.w / 4, y: token.center.y }, text, {
        anchor: CONST.TEXT_ANCHOR_POINTS.TOP,
        fontSize,
        fill,
        stroke: 0x000000,
        strokeThickness: 4,
        jitter: 0.25,
      });
    }
  });
}


// ── renderChatMessageHTML: rewrite damage total on roll cards with blight ─────
// Purely visual — modifies the rendered DOM, no DB write.
// Fires on every render (initial + re-renders), so the split persists across refreshes.
export function registerChatAnnotation() {
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const rolls = message.rolls;
    if (!rolls?.length) return;

    const totalEls = html.querySelectorAll("h4.dice-total");

    for (const [i, roll] of rolls.entries()) {
      const instances = roll.instances;
      if (!instances?.length) continue;

      let blightTotal = 0;
      let normalTotal = 0;
      for (const inst of instances) {
        const v = inst.total ?? 0;
        if (inst.type === "blight")              blightTotal += v;
        else if (inst.type !== "blight-healing") normalTotal += v;
      }

      if (blightTotal === 0) continue;

      // Totals render in roll order — match each roll to its own element so a
      // multi-roll message annotates the correct card section.
      const totalEl = totalEls[i];
      if (!totalEl) continue;

      const color = game.settings.get(MOD, "blight-popup-color") || "#9b59b6";
      const normalPart = normalTotal > 0
        ? `${normalTotal} <span style="font-size:0.7em;font-weight:normal;opacity:0.75;">${game.i18n.localize("BLIGHTBAR.Chat.Damage")}</span> <span style="opacity:0.5;">+</span> `
        : "";
      const blightPart = `<span style="color:${color};">${blightTotal} <span style="font-size:0.7em;font-weight:normal;">${game.i18n.localize("BLIGHTBAR.Chat.Blight")}</span></span>`;
      totalEl.innerHTML = normalPart + blightPart;
    }
  });
}

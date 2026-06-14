import { bbLog } from "../utils.js";

const MOD              = "pf2e-blight-bar";
const COOLDOWN_TYPE    = "bolus-cooldown";
const SECONDS_PER_DAY  = 86400;


// Cooldown effect template — name, description, duration, start.value, and
// flags.expiresAt filled at runtime (i18n is not ready at module-import time).
const COOLDOWN_EFFECT = {
  name: "",
  type: "effect",
  img: "systems/pf2e/icons/default-icons/effect.svg",
  system: {
    description: { value: "" },
    level:    { value: 0 },
    traits:   { value: [], rarity: "common" },
    duration: { value: 8, unit: "hours", expiry: null, sustained: false },
    start:    { value: 0, initiative: null },
    rules:    [],
    slug:     "bolus-cooldown",
    source:   { value: "Blight Bar" },
    badge:    null,
    context:  null,
    tokenIcon: { show: true },
    expired:  false,
  },
  flags: { [MOD]: { type: COOLDOWN_TYPE, expiresAt: 0 } },
};

// ── Tier config helpers ───────────────────────────────────────────────────────

function getTierConfig(tier) {
  return (game.settings.get(MOD, "bolus-config") ?? []).find(t => t.tier === tier);
}

function toRoman(n) {
  return ["I","II","III","IV","V","VI","VII","VIII","IX","X"][n - 1] ?? String(n);
}

// ── Consume intercept ─────────────────────────────────────────────────────────

export function registerBolusIntercept() {
  if (typeof libWrapper === "undefined") {
    console.warn("[Blight Bar] libWrapper not found — bolus interception disabled.");
    return;
  }

  libWrapper.register(
    MOD,
    "CONFIG.PF2E.Item.documentClasses.consumable.prototype.consume",
    async function(wrapped, ...args) {
      const bolusFlags = this.flags?.[MOD]?.bolus;
      if (!bolusFlags) return wrapped(...args);

      const itemName = this.name;
      bbLog(`consume: intercepted "${itemName}" (tier ${bolusFlags.tier}) on actor "${this.actor?.name}"`);

      // Spoiled bolus — block entirely without consuming
      if (bolusFlags.tier === 0) {
        ui.notifications.warn(game.i18n.localize("BLIGHTBAR.Bolus.SpoiledWarning"));
        bbLog(`consume: blocked — spoiled bolus`);
        return;
      }

      const actor = this.actor;
      if (!actor) return wrapped(...args);

      // Read stats from world config (GM-editable), fall back to item flags
      const cfg            = getTierConfig(bolusFlags.tier) ?? bolusFlags;
      const reduction      = cfg.reduction      ?? 10;
      const floor          = cfg.floor          ?? 0;
      const dc             = cfg.dc             ?? 25;
      const cooldownHours  = cfg.cooldownHours  ?? 8;
      const cooldownSeconds = cooldownHours * 3600;
      bbLog(`consume: tier ${bolusFlags.tier} — reduction=${reduction} floor=${floor} overuseDC=${dc} cooldown=${cooldownHours}h`);

      const currentBlight = foundry.utils.getProperty(actor.system, "attributes.blight") ?? 0;

      // Active cooldown: worldTime < expiresAt
      const cooldown = actor.itemTypes.effect.find(e => {
        const f = e.flags?.[MOD];
        return f?.type === COOLDOWN_TYPE && game.time.worldTime < (f.expiresAt ?? 0);
      });

      if (cooldown) {
        const remaining = Math.round(((cooldown.flags[MOD].expiresAt - game.time.worldTime) / 3600) * 10) / 10;
        bbLog(`consume: cooldown active — ${remaining}h remaining — triggering overuse path`);
        await _handleOveruse(actor, dc, currentBlight);
      } else {
        // Remove any stale expired cooldown effects
        const stale = actor.itemTypes.effect.filter(e => e.flags?.[MOD]?.type === COOLDOWN_TYPE);
        if (stale.length) {
          bbLog(`consume: removing ${stale.length} stale cooldown effect(s)`);
          for (const e of stale) await e.delete();
        }

        const newBlight = Math.max(floor, currentBlight - reduction);
        const reduced   = currentBlight - newBlight;
        await actor.update({ "system.attributes.blight": newBlight });
        bbLog(`consume: blight ${currentBlight} → ${newBlight} (reduced ${reduced}, floor=${floor})`);

        const effectData = foundry.utils.deepClone(COOLDOWN_EFFECT);
        effectData.name  = game.i18n.localize("BLIGHTBAR.Bolus.CooldownName");
        effectData.system.description.value = game.i18n.localize("BLIGHTBAR.Bolus.CooldownDescription");
        effectData.system.start.value    = game.time.worldTime;
        effectData.system.duration.value = cooldownHours;
        effectData.flags[MOD].expiresAt  = game.time.worldTime + cooldownSeconds;
        await Item.create(effectData, { parent: actor });
        bbLog(`consume: cooldown effect created, expires at worldTime=${effectData.flags[MOD].expiresAt}`);

        ui.notifications.info(game.i18n.format("BLIGHTBAR.Bolus.Reduced", { name: actor.name, reduced, from: currentBlight, to: newBlight }));
      }

      // Always consume the item regardless of overuse outcome
      bbLog(`consume: calling wrapped() to complete item consumption`);
      return wrapped(...args);
    },
    "MIXED"
  );
}

async function _handleOveruse(actor, dc, currentBlight) {
  bbLog(`overuse: rolling DC ${dc} Fortitude for ${actor.name} (current blight ${currentBlight})`);

  await ChatMessage.create({
    content: game.i18n.format("BLIGHTBAR.Chat.OverusePrompt", { name: actor.name, dc }),
    speaker: ChatMessage.getSpeaker({ actor }),
  });

  const roll = await actor.saves?.fortitude?.roll({ dc: { value: dc }, skipDialog: false });
  if (!roll) {
    bbLog(`overuse: no roll result returned — skipping penalty`);
    return;
  }

  // degreeOfSuccess: 0 = crit fail, 1 = fail, 2 = success, 3 = crit success
  const degree = roll.degreeOfSuccess ?? 2;
  bbLog(`overuse: degree of success = ${degree} (0=critFail 1=fail 2=success 3=critSuccess)`);

  if (degree <= 0) {
    await actor.update({ "system.attributes.blight": currentBlight + 10 });
    bbLog(`overuse: crit fail — blight ${currentBlight} → ${currentBlight + 10}`);
    await ChatMessage.create({
      content: game.i18n.format("BLIGHTBAR.Chat.OveruseCritFail", { name: actor.name }),
      speaker: ChatMessage.getSpeaker({ actor }),
    });
  } else if (degree === 1) {
    await actor.update({ "system.attributes.blight": currentBlight + 10 });
    bbLog(`overuse: fail — blight ${currentBlight} → ${currentBlight + 10}`);
    ui.notifications.warn(game.i18n.format("BLIGHTBAR.Bolus.OveruseFailed", { name: actor.name }));
  } else {
    bbLog(`overuse: success — no penalty`);
  }
}

// ── Inventory time display ────────────────────────────────────────────────────

function _formatDuration(seconds) {
  const days  = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  const mins = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  return `${mins}m`;
}

function _bolusSheetHandler(app, html) {
  const actor = app.document ?? app.actor;
  if (!actor) return;

  const now  = game.time.worldTime;
  const root = html instanceof HTMLElement ? html : (html[0] ?? html);

  let bolusCount = 0;
  for (const item of actor.items) {
    const bolusFlags = item.flags?.[MOD]?.bolus;
    if (!bolusFlags || bolusFlags.tier === 0) continue;
    bolusCount++;
  }
  bbLog(`bolusTimeDisplay: actor="${actor.name}" bolus items=${bolusCount}`);

  for (const item of actor.items) {
    const bolusFlags = item.flags?.[MOD]?.bolus;
    if (!bolusFlags || bolusFlags.tier === 0) continue;

    let nextDegradeAt = bolusFlags.nextDegradeAt ?? 0;
    bbLog(`bolusTimeDisplay: "${item.name}" tier=${bolusFlags.tier} nextDegradeAt=${nextDegradeAt}`);

    // Lazy-init: item was in inventory before the createItem hook fired (e.g. pre-existing items).
    // Sentinel is exactly 0; worldTime can be a large negative number so <= 0 is wrong.
    if (nextDegradeAt === 0) {
      const cfg         = getTierConfig(bolusFlags.tier) ?? bolusFlags;
      const degradeDays = cfg.degradeDays ?? 0;
      if (degradeDays === 0) continue; // Non-degrading tier — no timer needed
      nextDegradeAt = now + degradeDays * SECONDS_PER_DAY;
      item.update({
        [`flags.${MOD}.bolus.nextDegradeAt`]: nextDegradeAt,
        [`flags.${MOD}.bolus.degradeDays`]:   degradeDays,
        [`flags.${MOD}.bolus.originalTier`]:  bolusFlags.originalTier ?? bolusFlags.tier,
      });
      bbLog(`bolusTimeDisplay: lazy-init nextDegradeAt for "${item.name}" → ${nextDegradeAt}`);
      continue; // Skip badge this render; sheet will re-render after the update
    }

    // Try all known PF2E sheet row selectors (v6 jQuery-style and v7 ApplicationV2)
    const row = root.querySelector(`[data-item-id="${item.id}"]`)
             ?? root.querySelector(`[data-id="${item.id}"]`)
             ?? root.querySelector(`[data-entry-id="${item.id}"]`)
             ?? root.querySelector(`li[data-item-id="${item.id}"]`);
    if (!row) {
      bbLog(`bolusTimeDisplay: no row found for "${item.name}" (id=${item.id}) — inventory tab may not be active`);
      continue;
    }

    // Reuse the existing badge (re-render or live time refresh) or create one
    let badge = row.querySelector(".bb-degrade-timer");
    if (!badge) {
      // Try all known PF2E name element selectors
      const nameEl = row.querySelector("h4.item-name")
                  ?? row.querySelector(".item-name h4")
                  ?? row.querySelector(".item-name a")
                  ?? row.querySelector(".item-name span")
                  ?? row.querySelector("a.item-name")
                  ?? row.querySelector("span.item-name")
                  ?? row.querySelector(".item-name")
                  ?? row.querySelector(".name")
                  ?? row.querySelector("h4")
                  ?? row.querySelector("a");
      if (!nameEl) {
        bbLog(`bolusTimeDisplay: no name element for "${item.name}" — row outer HTML: ${row.outerHTML.slice(0, 300)}`);
        continue;
      }
      badge = document.createElement("span");
      badge.className = "bb-degrade-timer";
      nameEl.appendChild(badge);
    }

    const remaining = nextDegradeAt - now;
    if (remaining > 0) {
      badge.textContent = `⌛ ${_formatDuration(remaining)}`;
      badge.title       = game.i18n.format("BLIGHTBAR.Bolus.DegradesIn", { duration: _formatDuration(remaining) });
      badge.classList.remove("bb-degrade-imminent");
    } else {
      badge.textContent = `⌛ ${game.i18n.localize("BLIGHTBAR.Bolus.Spoiling")}`;
      badge.title       = game.i18n.localize("BLIGHTBAR.Bolus.SpoilingTooltip");
      badge.classList.add("bb-degrade-imminent");
    }
    bbLog(`bolusTimeDisplay: badge set on "${item.name}" (${remaining > 0 ? _formatDuration(remaining) : "imminent"})`);
  }
}

export function registerBolusTimeDisplay() {
  // Hook on generic ActorSheet (ApplicationV1 / legacy) and PF2E v7 ApplicationV2 class names
  for (const hook of ["renderActorSheet", "renderCharacterSheetPF2e", "renderNPCSheetPF2e"]) {
    Hooks.on(hook, _bolusSheetHandler);
  }

  // Sheets don't re-render on time advance — refresh badges on every open
  // actor sheet (both AppV1 and AppV2 registries) so countdowns stay current.
  Hooks.on("updateWorldTime", () => {
    const openApps = [
      ...Object.values(ui.windows),
      ...foundry.applications.instances.values(),
    ];
    for (const app of openApps) {
      const doc = app.actor ?? app.document;
      if (doc?.documentName === "Actor" && app.element) _bolusSheetHandler(app, app.element);
    }
  });
}

// ── Degradation ───────────────────────────────────────────────────────────────

export function registerDegradationHook() {
  // Set nextDegradeAt when a bolus first enters an actor's inventory
  Hooks.on("createItem", async (item, _options, userId) => {
    if (userId !== game.user.id) return;
    const bolusFlags = item.flags?.[MOD]?.bolus;
    if (!bolusFlags || bolusFlags.tier === 0 || bolusFlags.nextDegradeAt !== 0) return;
    if (!item.parent) return;

    const cfg         = getTierConfig(bolusFlags.tier) ?? bolusFlags;
    const degradeDays = cfg.degradeDays ?? 0;
    if (degradeDays === 0) {
      bbLog(`createItem: "${item.name}" on ${item.parent.name} — degradeDays=0, no timer set`);
      return;
    }

    const nextDegradeAt = game.time.worldTime + degradeDays * SECONDS_PER_DAY;
    bbLog(`createItem: "${item.name}" on ${item.parent.name} — nextDegradeAt=${nextDegradeAt} (${degradeDays} days from now)`);
    await item.update({
      [`flags.${MOD}.bolus.nextDegradeAt`]: nextDegradeAt,
      [`flags.${MOD}.bolus.degradeDays`]:   degradeDays,
      [`flags.${MOD}.bolus.originalTier`]:  bolusFlags.originalTier ?? bolusFlags.tier,
    });
  });

  // Check degradation on time advance, and restoration on time rewind
  Hooks.on("updateWorldTime", async (worldTime, delta) => {
    if (!game.user.isGM) return;
    if (delta > 0) {
      bbLog(`updateWorldTime: delta=${delta}s, worldTime=${worldTime} — checking bolus degradation`);
      await _checkAllDegradation(worldTime);
    } else if (delta < 0) {
      bbLog(`updateWorldTime: delta=${delta}s, worldTime=${worldTime} — checking bolus restoration (time rewind)`);
      await _checkAllUpgrades(worldTime);
    }
  });
}

async function _checkAllDegradation(worldTime) {
  const pack = game.packs.get(`${MOD}.pf2e-blight-bar-items`);
  if (!pack) {
    console.warn("[Blight Bar] pf2e-blight-bar-items compendium not found — bolus degradation skipped.");
    return;
  }
  const index = await pack.getIndex();

  let checked = 0;
  // All actor types — boluses spoil in party stashes, loot actors, and NPC
  // inventories just as they do on character sheets.
  for (const actor of game.actors) {
    for (const item of [...actor.items]) {
      if (item.type !== "consumable") continue;
      const bolusFlags = item.flags?.[MOD]?.bolus;
      if (!bolusFlags) continue;
      if (bolusFlags.tier === 0) continue; // spoiled — nothing further to degrade to
      const nextDegradeAt = bolusFlags.nextDegradeAt ?? 0;
      if (nextDegradeAt === 0) continue; // 0 = sentinel "not yet initialised"
      checked++;
      bbLog(`degradation check: ${actor.name} "${item.name}" nextDegradeAt=${nextDegradeAt} worldTime=${worldTime} — ${worldTime >= nextDegradeAt ? "DEGRADING" : "not yet"}`);
      if (worldTime >= nextDegradeAt) {
        await _degradeItem(actor, item, bolusFlags, pack, index, worldTime);
      }
    }
  }
  if (checked > 0) bbLog(`degradation check complete: ${checked} bolus item(s) checked`);
}

async function _degradeItem(actor, item, bolusFlags, pack, index, worldTime) {
  const currentTier  = bolusFlags.tier;
  const newTier      = currentTier - 1;
  const originalTier = bolusFlags.originalTier ?? currentTier;
  // The replacement item degrades at the NEW tier's configured rate, not the
  // rate the old tier happened to carry.
  const degradeDays  = getTierConfig(newTier)?.degradeDays ?? bolusFlags.degradeDays ?? 7;

  const targetName = currentTier <= 1
    ? "Bolus (Spoiled)"
    : `Bolus (Tier ${toRoman(newTier)})`;

  const entry = index.find(e => e.name === targetName);
  if (!entry) {
    console.error(`[Blight Bar] Compendium item "${targetName}" not found — degradation skipped for ${actor.name}.`);
    return;
  }

  const doc         = await pack.getDocument(entry._id);
  const newItemData = doc.toObject();

  if (degradeDays > 0) {
    // Spoiled items (newTier 0) carry the timer flags too: nothing reads them
    // for further degradation, but they encode when the item spoiled and what
    // it was, so a time rewind can restore it to Tier I.
    const nextDegrade = worldTime + degradeDays * SECONDS_PER_DAY;
    foundry.utils.setProperty(newItemData, `flags.${MOD}.bolus.nextDegradeAt`, nextDegrade);
    foundry.utils.setProperty(newItemData, `flags.${MOD}.bolus.degradeDays`,   degradeDays);
    foundry.utils.setProperty(newItemData, `flags.${MOD}.bolus.originalTier`,  originalTier);
    bbLog(`degradeItem: ${actor.name} "${item.name}" → "${targetName}" (next degrade at ${nextDegrade}, originalTier=${originalTier})`);
  } else {
    bbLog(`degradeItem: ${actor.name} "${item.name}" → "${targetName}" (non-degrading — no timer)`);
  }

  try {
    await Item.create(newItemData, { parent: actor });
    await item.delete();
    console.log(`[Blight Bar] ${actor.name}: ${item.name} degraded to ${newItemData.name}.`);
  } catch (err) {
    console.error("[Blight Bar] Degradation failed:", err);
  }
}

// ── Time-rewind restoration ───────────────────────────────────────────────────

async function _checkAllUpgrades(worldTime) {
  const pack = game.packs.get(`${MOD}.pf2e-blight-bar-items`);
  if (!pack) return;
  const index = await pack.getIndex();

  let checked = 0;
  // Mirrors _checkAllDegradation: restoration covers every actor type too.
  for (const actor of game.actors) {
    for (const item of [...actor.items]) {
      if (item.type !== "consumable") continue;
      // Spoiled items (tier 0) participate too: ones spoiled by degradation
      // carry timer flags and can be restored to Tier I by a rewind.
      const bolusFlags = item.flags?.[MOD]?.bolus;
      if (!bolusFlags) continue;

      const nextDegradeAt = bolusFlags.nextDegradeAt ?? 0;
      if (nextDegradeAt === 0) continue;                  // un-initialised or non-degrading

      const degradeDays = bolusFlags.degradeDays ?? 0;
      if (degradeDays === 0) continue;                    // non-degrading tier — never restore

      checked++;

      const originalTier = bolusFlags.originalTier ?? bolusFlags.tier;
      if (bolusFlags.tier < originalTier) {
        // degradedAt = the worldTime at which this item was created from the tier above
        const degradedAt = nextDegradeAt - degradeDays * SECONDS_PER_DAY;
        bbLog(`upgradeCheck: ${actor.name} "${item.name}" degradedAt=${degradedAt} worldTime=${worldTime} — ${worldTime < degradedAt ? "RESTORING" : "not needed"}`);
        if (worldTime < degradedAt) {
          await _upgradeItem(actor, item, bolusFlags, pack, index, degradedAt, worldTime);
          continue;
        }
      }

      // Cap: rewinding time must never leave a bolus with more remaining time
      // than a freshly created one of its tier.
      const maxNextDegradeAt = worldTime + degradeDays * SECONDS_PER_DAY;
      if (nextDegradeAt > maxNextDegradeAt) {
        bbLog(`upgradeCheck: ${actor.name} "${item.name}" timer exceeds tier max after rewind — capping ${nextDegradeAt} → ${maxNextDegradeAt}`);
        await item.update({ [`flags.${MOD}.bolus.nextDegradeAt`]: maxNextDegradeAt });
      }
    }
  }
  if (checked > 0) bbLog(`upgrade check complete: ${checked} bolus item(s) checked`);
}

async function _upgradeItem(actor, item, bolusFlags, pack, index, restoredNextDegradeAt, worldTime) {
  const currentTier  = bolusFlags.tier;
  const originalTier = bolusFlags.originalTier ?? currentTier;
  const targetTier   = Math.min(currentTier + 1, originalTier);

  const targetName = `Bolus (Tier ${toRoman(targetTier)})`;
  const entry      = index.find(e => e.name === targetName);
  if (!entry) {
    console.error(`[Blight Bar] Compendium item "${targetName}" not found — restoration skipped for ${actor.name}.`);
    return;
  }

  const doc         = await pack.getDocument(entry._id);
  const newItemData = doc.toObject();

  const cfg         = getTierConfig(targetTier) ?? bolusFlags;
  const degradeDays = cfg.degradeDays ?? bolusFlags.degradeDays ?? 7;

  // Cap: restored item can't have more time than a fresh item would from current worldTime
  const maxNextDegrade      = worldTime + degradeDays * SECONDS_PER_DAY;
  const cappedNextDegradeAt = Math.min(restoredNextDegradeAt, maxNextDegrade);

  foundry.utils.setProperty(newItemData, `flags.${MOD}.bolus.nextDegradeAt`, cappedNextDegradeAt);
  foundry.utils.setProperty(newItemData, `flags.${MOD}.bolus.degradeDays`,   degradeDays);
  foundry.utils.setProperty(newItemData, `flags.${MOD}.bolus.originalTier`,  originalTier);

  bbLog(`upgradeItem: ${actor.name} "${item.name}" (tier ${currentTier}) → "${targetName}" (tier ${targetTier}) nextDegradeAt=${cappedNextDegradeAt} originalTier=${originalTier}`);

  try {
    await Item.create(newItemData, { parent: actor });
    await item.delete();
    console.log(`[Blight Bar] ${actor.name}: ${item.name} restored to ${targetName}.`);
  } catch (err) {
    console.error("[Blight Bar] Restoration failed:", err);
  }
}

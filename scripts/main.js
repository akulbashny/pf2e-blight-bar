import { registerDamageIntercept, registerPreUpdateActorHook, registerChatAnnotation, registerSocketHandlers, registerBlightPopup } from "./blight/damage.js";
import { ensureBlightMacro, ensureTransferBlightMacro, ensureGmBlightMacro } from "./blight/macro.js";
import { resolveActor } from "./utils.js";
import { blightLevelTable } from "./constants.js";
import { registerBolusIntercept, registerDegradationHook, registerBolusTimeDisplay } from "./items/bolus.js";
import { bbLog } from "./utils.js";

// settings.js and the apps/* modules read the `foundry` global at evaluation
// time (they destructure foundry.applications.* at module top level). Importing
// them statically here evaluates them as soon as our module loads, which can
// run before core finishes defining `foundry` — causing an intermittent
// "foundry is not defined" on reload. Importing them dynamically inside the
// init/ready hooks guarantees `foundry` exists first.

Hooks.once("init", async () => {
  bbLog("init — registering settings, intercepts, and templates");
  Handlebars.registerHelper("blight_level_inc", (i) => i + 1);

  registerDamageIntercept();
  registerPreUpdateActorHook();
  registerChatAnnotation();
  registerBolusIntercept();

  const { registerSettings } = await import("./settings.js");
  registerSettings();

  foundry.applications.handlebars.loadTemplates([
    "modules/pf2e-blight-bar/templates/blight-bar-fancy.html",
  ]);
  bbLog("init — complete");
});


Hooks.once("ready", async () => {
  console.log("[Blight Bar] ready — user:", game.user.name, "| isGM:", game.user.isGM);

  registerBolusTimeDisplay();
  registerSocketHandlers();
  registerBlightPopup();

  const { BlightBarApp } = await import("./apps/BlightBarApp.js");
  const { GmBlightPanel } = await import("./apps/GmBlightPanel.js");

  window.blightBar = {
    bar:     null,
    gmPanel: null,

    /**
     * Enable verbose debug logging.
     * Usage in browser console: window.blightBar.DEBUG = true
     * Disable:                  window.blightBar.DEBUG = false
     */
    DEBUG: false,

    // ── Primary blight ───────────────────────────────────────────────────
    setBlight: async (value, actorRef) => {
      const target = resolveActor(actorRef);
      if (!target) return console.warn("[Blight Bar] setBlight: no target for ref:", actorRef);
      await target.update({ "system.attributes.blight": Math.max(0, value) });
    },
    increaseBlight: async (value, actorRef) => {
      const target = resolveActor(actorRef);
      if (!target) return console.warn("[Blight Bar] increaseBlight: no target for ref:", actorRef);
      const cur = foundry.utils.getProperty(target.system, "attributes.blight") || 0;
      await target.update({ "system.attributes.blight": Math.max(0, cur + value) });
    },
    reduceBlight: async (value, actorRef) => {
      const target = resolveActor(actorRef);
      if (!target) return console.warn("[Blight Bar] reduceBlight: no target for ref:", actorRef);
      const cur = foundry.utils.getProperty(target.system, "attributes.blight") || 0;
      await target.update({ "system.attributes.blight": Math.max(0, cur - value) });
    },
    getBlight: (actorRef) => {
      const target = resolveActor(actorRef);
      return foundry.utils.getProperty(target?.system, "attributes.blight") || 0;
    },

    // ── Secondary blight ─────────────────────────────────────────────────
    setBlightSecondary: async (value, actorRef) => {
      const target = resolveActor(actorRef);
      if (!target) return console.warn("[Blight Bar] setBlightSecondary: no target for ref:", actorRef);
      await target.update({ "system.attributes.blightSecondary": Math.max(0, value) });
    },
    increaseBlightSecondary: async (value, actorRef) => {
      const target = resolveActor(actorRef);
      if (!target) return console.warn("[Blight Bar] increaseBlightSecondary: no target for ref:", actorRef);
      const cur = foundry.utils.getProperty(target.system, "attributes.blightSecondary") || 0;
      await target.update({ "system.attributes.blightSecondary": Math.max(0, cur + value) });
    },
    reduceBlightSecondary: async (value, actorRef) => {
      const target = resolveActor(actorRef);
      if (!target) return console.warn("[Blight Bar] reduceBlightSecondary: no target for ref:", actorRef);
      const cur = foundry.utils.getProperty(target.system, "attributes.blightSecondary") || 0;
      await target.update({ "system.attributes.blightSecondary": Math.max(0, cur - value) });
    },
    getBlightSecondary: (actorRef) => {
      const target = resolveActor(actorRef);
      return foundry.utils.getProperty(target?.system, "attributes.blightSecondary") || 0;
    },

    // ── Transfer blight between bars ──────────────────────────────────────
    // toSecondary=true: primary → secondary; false: secondary → primary
    transferBlight: async (amount, toSecondary = true, actorRef) => {
      const target = resolveActor(actorRef);
      if (!target) return console.warn("[Blight Bar] transferBlight: no target for ref:", actorRef);

      const secConfig = game.settings.get("pf2e-blight-bar", "secondary-blight-config") ?? {};
      const config    = secConfig[target.id];
      if (!config) return ui.notifications.error(game.i18n.format("BLIGHTBAR.Transfer.NoSecondary", { name: target.name }));

      const level   = Number(target.system.details.level?.value || 1);
      const ovr     = JSON.parse(game.settings.get("pf2e-blight-bar", "blight-bar-overrides") || "[]");
      const maxPri  = ovr[level - 1] > 0 ? ovr[level - 1] : blightLevelTable[Math.min(level - 1, 19)] || 300;
      const maxSec  = config.levels[level - 1] || blightLevelTable[Math.min(level - 1, 19)] || 300;

      const primary   = foundry.utils.getProperty(target.system, "attributes.blight") || 0;
      const secondary = foundry.utils.getProperty(target.system, "attributes.blightSecondary") || 0;

      let newPrimary, newSecondary;
      if (toSecondary) {
        if (primary < amount) {
          ui.notifications.warn(game.i18n.format("BLIGHTBAR.Transfer.NotEnoughPrimary", { current: primary, amount }));
          return;
        }
        if (secondary + amount > maxSec) {
          ui.notifications.warn(game.i18n.format("BLIGHTBAR.Transfer.OverflowSecondary", { label: config.label, current: secondary, amount, max: maxSec }));
          return;
        }
        newPrimary   = primary   - amount;
        newSecondary = secondary + amount;
      } else {
        if (secondary < amount) {
          ui.notifications.warn(game.i18n.format("BLIGHTBAR.Transfer.NotEnoughSecondary", { label: config.label, current: secondary, amount }));
          return;
        }
        if (primary + amount > maxPri) {
          ui.notifications.warn(game.i18n.format("BLIGHTBAR.Transfer.OverflowPrimary", { current: primary, amount, max: maxPri }));
          return;
        }
        newPrimary   = primary   + amount;
        newSecondary = secondary - amount;
      }

      await target.update({
        "system.attributes.blight":          newPrimary,
        "system.attributes.blightSecondary": newSecondary,
      });
    },
  };

  if (game.user.isGM) {
    bbLog("ready (GM): ensuring macros");
    await ensureBlightMacro();
    await ensureTransferBlightMacro();
    await ensureGmBlightMacro();

    registerDegradationHook();

    // Initialise blight attributes for all player characters
    const playerUsers = game.users.filter(u => !u.isGM && u.character);
    bbLog(`ready (GM): checking blight attributes for ${playerUsers.length} player(s)`);
    for (const u of playerUsers) {
      const char      = u.character;
      const secConfig = game.settings.get("pf2e-blight-bar", "secondary-blight-config") ?? {};
      const updates   = {};

      if (foundry.utils.getProperty(char.system, "attributes.blight") === undefined) {
        console.log(`[Blight Bar] Initialising blight=0 on ${char.name}`);
        updates["system.attributes.blight"] = 0;
      }
      if (secConfig[char.id] &&
          foundry.utils.getProperty(char.system, "attributes.blightSecondary") === undefined) {
        console.log(`[Blight Bar] Initialising blightSecondary=0 on ${char.name}`);
        updates["system.attributes.blightSecondary"] = 0;
      }
      if (Object.keys(updates).length) {
        bbLog(`ready (GM): applying updates to ${char.name}:`, updates);
        await char.update(updates);
      }
    }

    bbLog("ready (GM): rendering GM panel");
    window.blightBar.gmPanel = new GmBlightPanel();
    await window.blightBar.gmPanel.render({ force: true });

    Hooks.on("updateActor", (actor, changed) => {
      const attrs = changed?.system?.attributes;
      if (attrs?.blight !== undefined || attrs?.blightSecondary !== undefined) {
        bbLog(`updateActor (GM): blight change on "${actor.name}" — refreshing GM panel`);
        window.blightBar.gmPanel?.updateBlight(actor.id);
      }
    });

  } else {
    const char = game.user.character;
    if (!char) {
      console.warn("[Blight Bar] No assigned character — Blight Bar will not render.");
      return;
    }
    bbLog(`ready (player): character="${char.name}" id=${char.id}`);

    if (foundry.utils.getProperty(char.system, "attributes.blight") === undefined) {
      bbLog("ready (player): blight attribute missing — initialising to 0");
      await char.update({ "system.attributes.blight": 0 });
    }

    bbLog("ready (player): rendering BlightBarApp");
    window.blightBar.bar = new BlightBarApp({ posKey: char.id });
    await window.blightBar.bar.render({ force: true });

    Hooks.on("updateActor", (actor, changed) => {
      if (actor.id !== char.id) return;
      const attrs = changed?.system?.attributes;
      if (attrs?.blight !== undefined || attrs?.blightSecondary !== undefined) {
        bbLog(`updateActor (player): blight change on "${actor.name}" — re-rendering bar`);
        window.blightBar.bar.updateBlight();
      }
    });
  }
  bbLog("ready — complete");
});

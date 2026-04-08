import { BlightBarConfig } from "./apps/BlightBarConfig.js";
import { BlightBarPlayerSettings } from "./apps/BlightBarPlayerSettings.js";
import { SecondaryBlightPanel } from "./apps/SecondaryBlightPanel.js";
import { BolusConfig } from "./apps/BolusConfig.js";
import { EyeConfig } from "./apps/EyeConfig.js";
import { DEFAULT_BOLUS_CONFIG, DEFAULT_EYE_CONFIG } from "./constants.js";

export function registerSettings() {
  game.settings.register("pf2e-blight-bar", "debug", {
    name: "Debug Logging",
    hint: "Log verbose Blight Bar diagnostics to the browser console.",
    scope: "client",
    config: true,
    type: Boolean,
    default: false
  });

  game.settings.register("pf2e-blight-bar", "blight-bar-positions", {
    name: "Blight Bar Positions",
    scope: "client",
    config: false,
    type: Object,
    default: {}
  });

  game.settings.register("pf2e-blight-bar", "blight-bar-overrides", {
    name: "Blight Per Level Overrides",
    scope: "world",
    config: false,
    type: String,
    default: JSON.stringify([])
  });

  game.settings.register("pf2e-blight-bar", "blight-bar-disable-blink", {
    name: "Disable Eye Blinking",
    scope: "client",
    config: false,
    type: Boolean,
    default: false
  });

  game.settings.register("pf2e-blight-bar", "blight-bar-disable-eyes", {
    name: "Disable Eyes",
    scope: "client",
    config: false,
    type: Boolean,
    default: false
  });

  game.settings.register("pf2e-blight-bar", "secondary-blight-config", {
    name: "Secondary Blight Bar Config",
    scope: "world",
    config: false,
    requiresReload: true,
    type: Object,
    default: {}
  });

  game.settings.register("pf2e-blight-bar", "bolus-config", {
    name: "Bolus Tier Config",
    scope: "world",
    config: false,
    type: Array,
    default: DEFAULT_BOLUS_CONFIG
  });

  game.settings.register("pf2e-blight-bar", "blight-bar-eye-config", {
    name: "Eye Configuration",
    scope: "world",
    config: false,
    type: Array,
    default: DEFAULT_EYE_CONFIG
  });

  game.settings.registerMenu("pf2e-blight-bar", "blight-levels-config", {
    name: "Configure Blight Levels",
    label: "Configure Blight Levels",
    hint: "Set maximum blight per character level (GM only).",
    icon: "fas fa-smog",
    type: BlightBarConfig,
    restricted: true
  });

  game.settings.registerMenu("pf2e-blight-bar", "secondary-blight-bars", {
    name: "Secondary Blight Bars",
    label: "Secondary Blight Bars",
    hint: "Assign a secondary blight bar to individual players (GM only).",
    icon: "fas fa-layer-group",
    type: SecondaryBlightPanel,
    restricted: true
  });

  game.settings.registerMenu("pf2e-blight-bar", "bolus-config-menu", {
    name: "Configure Boluses",
    label: "Configure Boluses",
    hint: "Adjust bolus tier stats (reduction, floor, overuse DC, degradation). Set Degrade Days to 0 to disable degradation (GM only).",
    icon: "fas fa-flask",
    type: BolusConfig,
    restricted: true
  });

  game.settings.registerMenu("pf2e-blight-bar", "eye-config-menu", {
    name: "Configure Eyes",
    label: "Configure Eyes",
    hint: "Set the number, position, blink timing, and activation threshold of the eyes on the blight bar (GM only).",
    icon: "fas fa-eye",
    type: EyeConfig,
    restricted: true
  });

  game.settings.registerMenu("pf2e-blight-bar", "blight-bar-settings", {
    name: "Blight Bar",
    label: "Blight Bar",
    hint: "Personalise your blight bar: style, position, and visibility.",
    icon: "fas fa-eye",
    type: BlightBarPlayerSettings,
    restricted: false
  });
}


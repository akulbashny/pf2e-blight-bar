import { BlightBarConfig } from "./apps/BlightBarConfig.js";
import { BlightBarPlayerSettings } from "./apps/BlightBarPlayerSettings.js";
import { SecondaryBlightPanel } from "./apps/SecondaryBlightPanel.js";
import { BolusConfig } from "./apps/BolusConfig.js";
import { EyeConfig } from "./apps/EyeConfig.js";
import { DEFAULT_BOLUS_CONFIG, DEFAULT_EYE_CONFIG } from "./constants.js";
import { getAllBars } from "./utils.js";

// Foundry invokes onChange locally for client-scope settings and on every
// connected client for world-scope settings — so attaching this to a setting
// makes its changes apply live everywhere without a reload.
const rerenderBars = () => getAllBars().forEach(bar => bar.render({ force: true }));

export function registerSettings() {
  game.settings.register("pf2e-blight-bar", "debug", {
    name: "BLIGHTBAR.Settings.Debug.Name",
    hint: "BLIGHTBAR.Settings.Debug.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: false
  });

  game.settings.register("pf2e-blight-bar", "blight-popup", {
    name: "BLIGHTBAR.Settings.Popup.Name",
    hint: "BLIGHTBAR.Settings.Popup.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });

  game.settings.register("pf2e-blight-bar", "blight-popup-color", {
    name: "BLIGHTBAR.Settings.PopupColor.Name",
    hint: "BLIGHTBAR.Settings.PopupColor.Hint",
    scope: "world",
    config: true,
    type: new foundry.data.fields.ColorField({ nullable: false, initial: "#9b59b6" })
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
    default: JSON.stringify([]),
    onChange: rerenderBars
  });

  game.settings.register("pf2e-blight-bar", "blight-bar-disable-blink", {
    name: "Disable Eye Blinking",
    scope: "client",
    config: false,
    type: Boolean,
    default: false,
    onChange: rerenderBars
  });

  game.settings.register("pf2e-blight-bar", "blight-bar-disable-eyes", {
    name: "Disable Eyes",
    scope: "client",
    config: false,
    type: Boolean,
    default: false,
    onChange: rerenderBars
  });

  game.settings.register("pf2e-blight-bar", "secondary-blight-config", {
    name: "Secondary Blight Bar Config",
    scope: "world",
    config: false,
    type: Object,
    default: {},
    onChange: rerenderBars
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
    default: DEFAULT_EYE_CONFIG,
    onChange: rerenderBars
  });

  game.settings.registerMenu("pf2e-blight-bar", "blight-levels-config", {
    name: "BLIGHTBAR.Settings.LevelsMenu.Name",
    label: "BLIGHTBAR.Settings.LevelsMenu.Name",
    hint: "BLIGHTBAR.Settings.LevelsMenu.Hint",
    icon: "fas fa-smog",
    type: BlightBarConfig,
    restricted: true
  });

  game.settings.registerMenu("pf2e-blight-bar", "secondary-blight-bars", {
    name: "BLIGHTBAR.Settings.SecondaryMenu.Name",
    label: "BLIGHTBAR.Settings.SecondaryMenu.Name",
    hint: "BLIGHTBAR.Settings.SecondaryMenu.Hint",
    icon: "fas fa-layer-group",
    type: SecondaryBlightPanel,
    restricted: true
  });

  game.settings.registerMenu("pf2e-blight-bar", "bolus-config-menu", {
    name: "BLIGHTBAR.Settings.BolusMenu.Name",
    label: "BLIGHTBAR.Settings.BolusMenu.Name",
    hint: "BLIGHTBAR.Settings.BolusMenu.Hint",
    icon: "fas fa-flask",
    type: BolusConfig,
    restricted: true
  });

  game.settings.registerMenu("pf2e-blight-bar", "eye-config-menu", {
    name: "BLIGHTBAR.Settings.EyeMenu.Name",
    label: "BLIGHTBAR.Settings.EyeMenu.Name",
    hint: "BLIGHTBAR.Settings.EyeMenu.Hint",
    icon: "fas fa-eye",
    type: EyeConfig,
    restricted: true
  });

  game.settings.registerMenu("pf2e-blight-bar", "blight-bar-settings", {
    name: "BLIGHTBAR.Settings.PlayerMenu.Name",
    label: "BLIGHTBAR.Settings.PlayerMenu.Name",
    hint: "BLIGHTBAR.Settings.PlayerMenu.Hint",
    icon: "fas fa-eye",
    type: BlightBarPlayerSettings,
    restricted: false
  });
}


import { DEFAULT_BOLUS_CONFIG } from "../constants.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class BolusConfig extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "bolus-config",
    window: { title: "Configure Bolus Tiers", resizable: true },
    position: { width: 660, height: "auto" },
  };

  static PARTS = {
    config: { template: "modules/pf2e-blight-bar/templates/bolus-config.html" }
  };

  async _prepareContext(_options) {
    const saved = game.settings.get("pf2e-blight-bar", "bolus-config") ?? DEFAULT_BOLUS_CONFIG;
    // Merge saved values over defaults so new fields added in updates appear
    const tiers = DEFAULT_BOLUS_CONFIG.map(def => ({ ...def, ...(saved.find(s => s.tier === def.tier) ?? {}) }));
    return { tiers };
  }

  _onRender(_context, _options) {
    const el = this.element;

    el.querySelector("#save-bolus-config")?.addEventListener("click", async () => {
      const formData = new FormDataExtended(el.querySelector("form"));
      const tiers = DEFAULT_BOLUS_CONFIG.map(def => ({
        tier:         def.tier,
        name:         def.name,
        reduction:    Math.max(1, Number(formData.object[`reduction-${def.tier}`])     || def.reduction),
        floor:        Math.max(0, Number(formData.object[`floor-${def.tier}`])         ?? def.floor),
        dc:           Math.max(0, Number(formData.object[`dc-${def.tier}`])            || def.dc),
        degradeDays:  Math.max(0, Number(formData.object[`degrade-${def.tier}`])      ?? def.degradeDays),
        cooldownHours: Math.max(0, Number(formData.object[`cooldown-${def.tier}`])    ?? def.cooldownHours),
      }));
      await game.settings.set("pf2e-blight-bar", "bolus-config", tiers);
      ui.notifications.info("Bolus configuration saved.");
    });

    el.querySelector("#restore-bolus-defaults")?.addEventListener("click", async () => {
      await game.settings.set("pf2e-blight-bar", "bolus-config", DEFAULT_BOLUS_CONFIG);
      ui.notifications.info("Bolus configuration reset to defaults.");
      this.render({ force: true });
    });
  }
}

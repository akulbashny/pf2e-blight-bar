import { DEFAULT_BOLUS_CONFIG } from "../constants.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const { FormDataExtended } = foundry.applications.ux;

export class BolusConfig extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "bolus-config",
    window: { title: "BLIGHTBAR.BolusConfig.Title", resizable: true },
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
      // Empty or non-numeric fields keep the tier default. 0 is a valid value
      // (e.g. Degrade Days 0 disables degradation), so don't use || here.
      const num = (raw, fallback) => {
        const n = Number(raw);
        return raw === "" || raw == null || Number.isNaN(n) ? fallback : n;
      };
      const tiers = DEFAULT_BOLUS_CONFIG.map(def => ({
        tier:          def.tier,
        name:          def.name,
        reduction:     Math.max(1, num(formData.object[`reduction-${def.tier}`], def.reduction)),
        floor:         Math.max(0, num(formData.object[`floor-${def.tier}`],     def.floor)),
        dc:            Math.max(0, num(formData.object[`dc-${def.tier}`],        def.dc)),
        degradeDays:   Math.max(0, num(formData.object[`degrade-${def.tier}`],   def.degradeDays)),
        cooldownHours: Math.max(0, num(formData.object[`cooldown-${def.tier}`],  def.cooldownHours)),
      }));
      await game.settings.set("pf2e-blight-bar", "bolus-config", tiers);
      ui.notifications.info(game.i18n.localize("BLIGHTBAR.BolusConfig.Saved"));
    });

    el.querySelector("#restore-bolus-defaults")?.addEventListener("click", async () => {
      await game.settings.set("pf2e-blight-bar", "bolus-config", DEFAULT_BOLUS_CONFIG);
      ui.notifications.info(game.i18n.localize("BLIGHTBAR.BolusConfig.Reset"));
      this.render({ force: true });
    });
  }
}

import { blightLevelTable } from "../constants.js";
import { bbLog } from "../utils.js";

const MOD = "pf2e-blight-bar";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const { FormDataExtended } = foundry.applications.ux;

export class SecondaryBlightConfig extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    window: { title: "BLIGHTBAR.SecondaryConfig.Title", resizable: false },
    position: { width: 480 },
  };

  static PARTS = {
    config: { template: "modules/pf2e-blight-bar/templates/secondary-blight-config.html" }
  };

  constructor(actor, options = {}) {
    super({ id: `secondary-blight-config-${actor.id}`, ...options });
    this._actor = actor;
  }

  async _prepareContext(_options) {
    const secConfig = game.settings.get("pf2e-blight-bar", "secondary-blight-config") ?? {};
    const saved     = secConfig[this._actor.id] ?? { label: "", levels: [] };
    return {
      charName: this._actor.name,
      label:    saved.label ?? "",
      levels:   Array.from({ length: 20 }, (_, i) => ({
        level: i + 1,
        value: saved.levels[i] ?? blightLevelTable[i]
      }))
    };
  }

  _onRender(_context, _options) {
    const el = this.element;

    el.querySelector("#save-secondary")?.addEventListener("click", async () => {
      const formData = new FormDataExtended(el.querySelector("form"));
      const label    = String(formData.object["label"] || "Secondary Bar");
      const levels   = Array.from({ length: 20 }, (_, i) => {
        const val = Number(formData.object[`level-${i + 1}`]);
        return isNaN(val) || val <= 0 ? blightLevelTable[i] : val;
      });

      bbLog(`SecondaryBlightConfig: saving config for ${this._actor.name} — label="${label}"`);
      const secConfig = game.settings.get(MOD, "secondary-blight-config") ?? {};
      secConfig[this._actor.id] = { label, levels };
      await game.settings.set(MOD, "secondary-blight-config", secConfig);

      if (foundry.utils.getProperty(this._actor.system, "attributes.blightSecondary") === undefined) {
        await this._actor.update({ "system.attributes.blightSecondary": 0 });
        bbLog(`SecondaryBlightConfig: initialised blightSecondary=0 on ${this._actor.name}`);
      }

      ui.notifications.info(game.i18n.format("BLIGHTBAR.SecondaryConfig.Saved", { name: this._actor.name }));
      this.render({ force: true });
    });

    el.querySelector("#remove-secondary")?.addEventListener("click", async () => {
      bbLog(`SecondaryBlightConfig: removing config for ${this._actor.name}`);
      const secConfig = game.settings.get(MOD, "secondary-blight-config") ?? {};
      delete secConfig[this._actor.id];
      await game.settings.set(MOD, "secondary-blight-config", secConfig);
      ui.notifications.info(game.i18n.format("BLIGHTBAR.SecondaryConfig.Removed", { name: this._actor.name }));
      this.close();
    });
  }
}

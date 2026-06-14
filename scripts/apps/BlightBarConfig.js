import { blightLevelTable } from "../constants.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const { FormDataExtended } = foundry.applications.ux;

export class BlightBarConfig extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "blight-bar-options",
    window: { title: "BLIGHTBAR.LevelsConfig.Title", resizable: false },
    position: { width: 480 },
  };

  static PARTS = {
    config: { template: "modules/pf2e-blight-bar/templates/blight-bar-options.html" }
  };

  async _prepareContext(_options) {
    const saved = JSON.parse(game.settings.get("pf2e-blight-bar", "blight-bar-overrides") || "[]");
    return {
      levels: Array.from({ length: 20 }, (_, i) => ({
        level: i + 1,
        value: saved[i] ?? blightLevelTable[i]
      }))
    };
  }

  _onRender(_context, _options) {
    const el = this.element;

    el.querySelector("#save-config")?.addEventListener("click", async () => {
      const formData  = new FormDataExtended(el.querySelector("form"));
      const overrides = [];
      for (let i = 1; i <= 20; i++) {
        const val = Number(formData.object[`level-${i}`]);
        overrides.push(isNaN(val) || val <= 0 ? 0 : val);
      }
      await game.settings.set("pf2e-blight-bar", "blight-bar-overrides", JSON.stringify(overrides));
      ui.notifications.info(game.i18n.localize("BLIGHTBAR.LevelsConfig.Saved"));
    });

    el.querySelector("#restore-defaults")?.addEventListener("click", async () => {
      await game.settings.set("pf2e-blight-bar", "blight-bar-overrides", JSON.stringify([]));
      ui.notifications.info(game.i18n.localize("BLIGHTBAR.LevelsConfig.Reset"));
      this.render({ force: true });
    });
  }
}

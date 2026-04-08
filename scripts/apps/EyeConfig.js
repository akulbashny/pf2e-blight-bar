import { DEFAULT_EYE_CONFIG } from "../constants.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class EyeConfig extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "eye-config",
    window: { title: "Configure Eyes", resizable: true },
    position: { width: 580, height: "auto" },
  };

  static PARTS = {
    config: { template: "modules/pf2e-blight-bar/templates/eye-config.html" }
  };

  async _prepareContext(_options) {
    const saved = game.settings.get("pf2e-blight-bar", "blight-bar-eye-config") ?? DEFAULT_EYE_CONFIG;
    return { eyes: saved.map((e, i) => ({ ...e, idx: i })) };
  }

  _onRender(_context, _options) {
    const el = this.element;

    el.querySelector("#add-eye")?.addEventListener("click", async () => {
      const current = game.settings.get("pf2e-blight-bar", "blight-bar-eye-config") ?? DEFAULT_EYE_CONFIG;
      const newEye  = { l: 0, t: 30, dur: 10.0, delay: 0.0, threshold: 50 };
      await game.settings.set("pf2e-blight-bar", "blight-bar-eye-config", [...current, newEye]);
      this.render({ force: true });
    });

    el.querySelectorAll(".btn-remove-eye").forEach(btn => {
      btn.addEventListener("click", async () => {
        const idx     = Number(btn.dataset.idx);
        const current = game.settings.get("pf2e-blight-bar", "blight-bar-eye-config") ?? DEFAULT_EYE_CONFIG;
        const updated = current.filter((_, i) => i !== idx);
        await game.settings.set("pf2e-blight-bar", "blight-bar-eye-config", updated);
        this.render({ force: true });
      });
    });

    el.querySelector("#save-eye-config")?.addEventListener("click", async () => {
      const formData = new FormDataExtended(el.querySelector("form"));
      const obj      = formData.object;

      const current = game.settings.get("pf2e-blight-bar", "blight-bar-eye-config") ?? DEFAULT_EYE_CONFIG;
      const updated = current.map((_, i) => ({
        l:         Math.max(0,   Number(obj[`l-${i}`])         || 0),
        t:         Math.max(0,   Number(obj[`t-${i}`])         || 0),
        dur:       Math.max(0.1, Number(obj[`dur-${i}`])       || 10),
        delay:     Math.max(0,   Number(obj[`delay-${i}`])     || 0),
        threshold: Math.min(100, Math.max(0, Number(obj[`threshold-${i}`]) || 0)),
      }));

      await game.settings.set("pf2e-blight-bar", "blight-bar-eye-config", updated);
      ui.notifications.info("Eye configuration saved. Re-rendering blight bars.");
      window.blightBar?.bar?.render({ force: true });
    });

    el.querySelector("#restore-eye-defaults")?.addEventListener("click", async () => {
      await game.settings.set("pf2e-blight-bar", "blight-bar-eye-config", DEFAULT_EYE_CONFIG);
      ui.notifications.info("Eye configuration reset to defaults.");
      this.render({ force: true });
      window.blightBar?.bar?.render({ force: true });
    });
  }
}

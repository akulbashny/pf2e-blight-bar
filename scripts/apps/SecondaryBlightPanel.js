import { SecondaryBlightConfig } from "./SecondaryBlightConfig.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class SecondaryBlightPanel extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "secondary-blight-panel",
    window: { title: "BLIGHTBAR.SecondaryPanel.Title", resizable: false },
    position: { width: 380 },
  };

  static PARTS = {
    panel: { template: "modules/pf2e-blight-bar/templates/secondary-blight-panel.html" }
  };

  async _prepareContext(_options) {
    const secConfig = game.settings.get("pf2e-blight-bar", "secondary-blight-config") ?? {};
    const players   = game.users
      .filter(u => !u.isGM && u.character)
      .map(u => ({
        actorId:      u.character.id,
        charName:     u.character.name,
        playerName:   u.name,
        hasSecondary: !!secConfig[u.character.id],
        secLabel:     secConfig[u.character.id]?.label ?? "",
      }));
    return { players };
  }

  _onRender(_context, _options) {
    const el = this.element;

    const openConfig = (actorId) => {
      const actor = game.actors.get(actorId);
      if (!actor) return;
      new SecondaryBlightConfig(actor).render({ force: true });
      const hook = Hooks.on("updateSetting", (setting) => {
        if (setting.key === "pf2e-blight-bar.secondary-blight-config") {
          Hooks.off("updateSetting", hook);
          this.render({ force: true });
        }
      });
    };

    el.querySelectorAll(".btn-secondary-add").forEach(btn => {
      btn.addEventListener("click", () => {
        openConfig(btn.closest("[data-actor-id]")?.dataset.actorId);
      });
    });

    el.querySelectorAll(".btn-secondary-config").forEach(btn => {
      btn.addEventListener("click", () => {
        openConfig(btn.closest("[data-actor-id]")?.dataset.actorId);
      });
    });
  }
}

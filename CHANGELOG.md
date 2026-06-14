# Changelog

All notable changes to this module are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2026-06-14

### Added

- Scrolling blight number over the token when blight damage is applied or reversed, shown on all connected clients. Two new GM-only world settings: **Blight Damage Popup** (on by default) and **Blight Color** (default purple), the latter also coloring the blight total on damage chat cards; also respects Foundry's core scrolling-status-text setting.
- Localization support: all user-facing text (settings, dialogs, notifications, chat annotations, bar labels and tooltips) now goes through Foundry's i18n system. Ships with English and German translations (`lang/en.json`, `lang/de.json`).

### Changed

- GM configuration changes (eye layout, blight level caps, secondary blight bars) now apply live on all connected clients, and per-player settings (Disable Eye Blinking, Disable Eyes) apply live for that player — no Foundry reload required. Assigning or removing a secondary blight bar no longer prompts for a reload.

- Compendium packs converted from legacy NEDB (`.db` files) to native LevelDB. This removes the on-first-load migration that could produce duplicate compendium entries, and future-proofs the packs against NEDB support being dropped from Foundry. The human-readable pack sources now live in `packs/src/`.
- Replaced APIs deprecated in Foundry v13 with their namespaced equivalents (`renderChatMessageHTML` hook, `foundry.applications.handlebars.loadTemplates`, `foundry.applications.ux.FormDataExtended`), removing console deprecation warnings and preparing for their removal in later Foundry versions.

### Fixed

- Intermittent "foundry is not defined" error on reload: the settings and app modules read the `foundry` global at load time and were imported eagerly, so they could occasionally evaluate before Foundry's core finished initializing. They are now imported during the init/ready hooks, after `foundry` is guaranteed to exist.
- Blight damage that never resulted in an HP write (fully absorbed by resistances, target not on the active scene, or an error during application) left a stale pending entry that could convert part of a later, unrelated hit into blight. Unconsumed entries are now discarded after each application.
- When a roll containing both normal and blight damage would reduce a character below 0 HP, the blight portion could incorrectly shield the character from the lethal normal damage. The normal portion now applies to HP first in this case.
- The animated eyes kept looking at the bar's old position after it was dragged; they now track the cursor correctly during and after a drag.
- Chat messages containing multiple damage rolls now annotate the correct roll's total, and no longer stop processing at the first roll without blight.
- Undo records are now stored on the damage-taken chat message itself instead of in memory, so the "undo damage" button reverses blight correctly even after a page reload.
- Bolus degradation (and time-rewind restoration) now applies to every actor's inventory — party stashes, loot actors, and NPCs — instead of only player characters.
- A bolus degrading to a lower tier now uses the lower tier's configured degrade duration for its new timer, instead of carrying over the old tier's duration.
- Rewinding world time can no longer leave a bolus with more remaining time than a freshly created one of its tier (e.g. 8 days on a 7-day Tier I bolus).
- Rewinding world time past the moment a bolus spoiled now restores it to Tier I, consistent with how other tiers restore (applies to boluses spoiled from this version on — previously spoiled items carry no history and stay spoiled).
- Bolus countdown badges on open character sheets now refresh whenever world time changes, instead of only on the next sheet render.
- Chat-card breakdown annotations and undo records are routed through the GM's client over the module socket when a player without message ownership applies damage, instead of silently failing with a permission error. Requires a logged-in GM at the moment of application.
- Clearing a field in Configure Boluses and saving now keeps that tier's default value instead of silently saving 0 (which for Degrade Days meant accidentally disabling degradation).
- Undoing a mixed blight + normal damage card restored the blight portion to HP as well, so undoing one of several such cards appeared to revert everyone's HP. PF2E's recorded HP undo amount is now corrected to the HP actually taken, so undo reverses only that card's real HP (and its blight). Pure-HP cards were never affected.
- The undo damage popup over the token showed the combined blight + normal total as if it were all HP; it now shows only the HP actually restored (the blight portion appears as its own purple popup).
- The HP/blight split now runs inside `Actor#_preUpdate` (before the `preUpdateActor` hook chain) instead of as a hook listener, so other modules that read the proposed HP change — including popup modules like RPG Damage Numbers — always see the corrected HP value regardless of module load order. Together with the corrected `damageTaken` value, the damage popup over a token now shows only the HP portion of a mixed blight/normal hit (previously listed as a known issue).

## [1.0.0] - 2026-04-08

### Added

- Initial release: animated blight bar HUD with mouse-tracking eyes, GM party panel, `blight` / `blight-healing` damage interception with undo support, bolus consumables with cooldown, overuse saves, and time-based degradation, secondary blight bars, and a JavaScript API (`window.blightBar`).

[1.1.0]: https://github.com/sylicilat/pf2e-blight-bar/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/sylicilat/pf2e-blight-bar/releases/tag/v1.0.0

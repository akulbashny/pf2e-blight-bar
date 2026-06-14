# PF2E Blight Bar

> **Vibe-coded with AI assistance, reviewed and maintained by a developer.** The logic has been read through and tested, but this module carries the usual caveats of AI-assisted code. If you find a bug, please open an issue. 

A FoundryVTT module for the **Pathfinder 2e** system that tracks blight corruption for every player character. Blight accumulates from dedicated damage types, is reduced by consumable boluses, and is displayed through an animated HUD overlay — with a separate GM panel giving the Game Master a live view of the whole party.

**Requires:** Foundry VTT v13+, PF2E system v6+, [libWrapper](https://foundryvtt.com/packages/lib-wrapper) v1.12+

**Languages:** English, Deutsch. Translations live in [lang/](lang/) — contributions welcome.

See the [Changelog](CHANGELOG.md) for release history.

## Installation

In Foundry VTT, go to **Add-on Modules → Install Module** and paste this manifest URL:

```
https://github.com/sylicilat/pf2e-blight-bar/releases/latest/download/module.json
```

Then enable **PF2E Blight Bar** in your world's module settings. Make sure [libWrapper](https://foundryvtt.com/packages/lib-wrapper) is also installed and active.

---

## Table of Contents

1. [The Blight Bar](#1-the-blight-bar)
2. [The GM Panel](#2-the-gm-panel)
3. [Damage Interception](#3-damage-interception)
4. [Bolus Consumables](#4-bolus-consumables)
5. [Macros](#5-macros)
6. [Configuration](#6-configuration)
7. [JavaScript API](#7-javascript-api)
8. [Troubleshooting](#8-troubleshooting)

---

## 1. The Blight Bar

Each player with an assigned character sees a frameless overlay bar fixed to their screen. It shows the character's current blight as a percentage of their level-scaled maximum, updates instantly when blight changes, and can be dragged to any position.

![The blight bar at ~85% fill with animated eyes visible](docs/screenshots/blight-bar-eyes.png)

### Fill shade

The bar fill darkens as blight increases. This is a subtle greyscale shift — the dramatic colour-coded fills (amber, orange stripes, flicker) appear only in the **GM panel**, not the player bar.

| Range | Bar fill |
|-------|----------|
| 0 – 49 % | Medium grey |
| 50 – 74 % | Darker grey |
| 75 – 89 % | Dark grey |
| 90 – 100 % | Near-black |

### Animated eyes

Eyes are painted onto the bar and activate progressively as blight rises. By default there are four eyes with the following thresholds:

| Eye | Default threshold |
|-----|-----------------|
| Eye 1 | 50 % |
| Eye 2 | 70 % |
| Eye 3 | 85 % |
| Eye 4 | 90 % |

The number of eyes, their positions, blink timing, and activation thresholds are all configurable by the GM (see [Configure Eyes](#configure-eyes)).

Each active eye independently tracks the mouse cursor — the iris and pupil rotate to face the pointer in real time. Every eye blinks on its own timer with a unique duration and offset so they never synchronise. Blinking and eye visibility are individually toggleable per player (see [Blight Bar player settings](#blight-bar-player-settings)).

### Tooltip

Hovering the bar shows the exact blight value: **current / maximum**.

### Secondary bar

When the GM assigns a secondary blight bar to a character (see [Secondary Blight Bars](#secondary-blight-bars)), a second, labelled bar appears directly below the primary one. It uses its own per-level maximums and a separate `blightSecondary` attribute, and shows the same colour-coded fills as the GM panel.

### Position

The bar position is saved per user in a client-side setting. Dragging the bar saves the new position automatically. Position can be reset to the default (lower-left) from the [Blight Bar player settings](#blight-bar-player-settings).

---

## 2. The GM Panel

When the GM loads the world, a separate frameless panel appears showing every player character's blight alongside their player name. It is also draggable and saves its position alongside the player bars.

![GM panel showing several characters](docs/screenshots/gm-panel.png)

Each row contains:
- Character name and player name
- A compact bar with colour-coded fills that change visually with severity:

| Range | Fill style |
|-------|-----------|
| 0 – 49 % | Dark gradient |
| 50 – 74 % | Warm amber gradient |
| 75 – 89 % | Diagonal stripe pattern with shimmer animation |
| 90 – 100 % | Dark red stripes with shimmer and flicker animations |

- Percentage label (hovering shows exact current / maximum values)
- A secondary blight row beneath it, if one is configured for that character, with the same colour-coded fills

The panel updates in real time via targeted DOM patches — only the affected character's row redraws when their blight changes.

---

## 3. Damage Interception

The module registers two custom PF2E damage types:

- **`blight`** — positive values add to the character's blight score instead of reducing HP.
- **`blight-healing`** — reduces blight. Both types are intercepted before the actor write, so HP is adjusted atomically in the same transaction.

### Registering the damage types

Run the **Register Blight Damage Types** macro (auto-created from the compendium on the GM's first login) once per world. This adds `blight` and `blight-healing` to PF2E's recognised damage type list so they appear in strike and spell builder dropdowns.

### How the split works

When a damage roll containing a `blight` instance is applied to a token:

1. The `blight` portion is stripped out of the HP change.
2. The remaining damage types reduce HP as normal.
3. The character's `blight` attribute is increased by the intercepted amount.
4. The damage-taken chat card is annotated with a breakdown line showing how many HP were taken versus how much blight was applied, and which source caused it.

If a roll contains both regular damage and blight damage, the chat card shows:

![Chat card showing HP damage and Blight split with purple annotation](docs/screenshots/damage-chat-split.png)

### Undo support

PF2E's standard "undo damage" button on damage-taken chat cards fully reverses blight changes alongside HP. Blight records are stored on their originating messages, so out-of-order undos (undoing an earlier application before a later one) work correctly — even after a page reload. The chat card gains a second annotation line: `↳ Reversed: X Blight restored`.

---

## 4. Bolus Consumables

The module ships a compendium pack (**Blight Bar Items**) containing eleven items: ten tiers of Bolus and one Spoiled Bolus. Items can be dragged onto character sheets directly from the compendium browser or from the **Items** tab in the sidebar.

### Tiers

| Tier | Item Level | Blight − | Floor | Overuse DC | Default Degrade | Default Cooldown |
|------|-----------|----------|-------|------------|----------------|-----------------|
| I    | 1         | 10       | 35    | 25         | 7 days         | 8 h             |
| II   | 3         | 15       | 30    | 25         | 7 days         | 8 h             |
| III  | 5         | 20       | 25    | 27         | 10 days        | 8 h             |
| IV   | 7         | 25       | 25    | 28         | 10 days        | 8 h             |
| V    | 9         | 35       | 20    | 30         | 14 days        | 8 h             |
| VI   | 11        | 45       | 20    | 32         | 14 days        | 8 h             |
| VII  | 13        | 55       | 15    | 34         | 21 days        | 8 h             |
| VIII | 15        | 65       | 10    | 36         | 21 days        | 8 h             |
| IX   | 17        | 80       | 10    | 38         | 30 days        | 8 h             |
| X    | 19        | 100      | 5     | 40         | 30 days        | 8 h             |

All values are configurable by the GM in **Configure Boluses** (see [Configure Boluses](#configure-boluses)). The table above shows the defaults.

### Consuming a bolus

When a character uses a Bolus from their inventory, the module intercepts the consumption and:

1. Reduces the character's blight by the tier's configured **Blight −** value, but never below the **Floor** (e.g. a Tier I bolus cannot reduce blight below 35).
2. Creates a **Bolus Cooldown** effect on the character lasting for the tier's configured **Cooldown** duration.
3. Lets PF2E decrement the item's uses and destroy it.

### Overuse

If the character already has an active cooldown effect when a bolus is consumed:

1. A chat message announces that the character consumed a bolus too soon and must attempt a **Fortitude save**.
2. The save dialog opens at the configured DC for that tier.
3. On a **failure**, blight increases by 10.
4. On a **critical failure**, blight increases by 10 and an additional warning message is posted to chat.
5. On a **success or critical success**, there is no penalty.
6. The item is always consumed regardless of the save result.

### Degradation

Every bolus in an actor's inventory has an internal timer tracking when it will degrade to the next lower tier. This applies to every inventory — character sheets, the party stash, loot actors, and NPCs alike; parking a bolus elsewhere does not pause spoilage.

![Inventory view showing the degradation countdown badge next to a bolus name](docs/screenshots/bolus-timer-badge.png)

- When a bolus is added to a character sheet (from the compendium or the sidebar Items tab), the timer starts immediately from the current world time.
- The countdown is displayed as a small badge next to the item name in the inventory (e.g. `⌛ 6d 14h`). When the deadline has passed but time has not yet been advanced, the badge shows `⌛ Spoiling…`.
- When the GM advances world time past a bolus's deadline, it is automatically replaced with the next lower tier. A Tier I bolus degrades into a **Spoiled Bolus**.
- The new item continues degrading at the same rate.
- A **Spoiled Bolus** cannot be consumed — attempting to use it shows a warning and cancels the action.

#### Disabling degradation

Setting a tier's **Degrade Days** to `0` in the bolus configuration disables degradation entirely for that tier. Items of that tier receive no timer and will never downgrade.

### Time-rewind restoration

If the GM rewinds world time (e.g. to correct an accidental advance), boluses restore to the tier they held at the rewound point:

- One tier is restored per rewind event.
- Restoration never raises a bolus above the tier it had when it first entered inventory, preventing time-rewind from inadvertently upgrading a bolus beyond what was earned.
- The restored item's timer is capped at the configured `Degrade Days` for that tier — a restored bolus can never have more time on it than a freshly created one.

---

## 5. Macros

Three macros are imported automatically from the private **Blight Bar Macros** compendium when the GM first loads the world. **Change Blight** re-syncs its command from the compendium on every GM login; the other two are created once and left alone.

### Register Blight Damage Types

Adds `blight` and `blight-healing` to PF2E's internal damage type registry. Run this once after installing the module. Without it, the two types will not appear in damage builder interfaces.

### Change Blight

A GM tool for manually modifying any player character's blight. Opens a dialog to select a character and enter a new value or delta.

### Transfer Blight

Moves a specified amount of blight between a character's primary bar and their secondary bar (in either direction). Validates that neither bar would go below 0 or exceed its configured maximum before applying the transfer.

---

## 6. Configuration

All configuration is accessed through **Game Settings → Module Settings → PF2E Blight Bar**.

### Debug Logging

Enables verbose diagnostic output to the browser console. Useful when troubleshooting unexpected blight changes, degradation timing, or sheet integration issues.

### Configure Blight Levels

A table with one row per character level (1–20) showing the maximum blight a character of that level can accumulate. Edit any value and save to override the default. Click **Restore Defaults** to revert all levels to the built-in table.

Default blight caps by level:

| Levels | Max Blight |
|--------|-----------|
| 1–3    | 100        |
| 4–6    | 150        |
| 7–9    | 225        |
| 10–12  | 300        |
| 13–15  | 375        |
| 16–18  | 450        |
| 19     | 525        |
| 20     | 600        |

### Secondary Blight Bars

Lists all players with assigned characters. For each character, the GM can assign or configure a secondary blight bar:

- **Label** — the name shown above the secondary bar (e.g. "Radiance Corruption").
- **Maximum per level** — custom blight cap for each of the 20 character levels (defaults to the same table as the primary bar).

Changes apply live on all connected clients — no reload required.

### Configure Boluses

A scrollable table with one row per bolus tier. Changes take effect immediately on the next bolus use. Item descriptions in the compendium are **not** updated automatically — update them manually in the compendium browser if the stat changes need to be reflected in the item text.

| Column | What it controls |
|--------|-----------------|
| **Blight −** | Amount of blight removed on consumption |
| **Floor** | Minimum blight after reduction |
| **Overuse DC** | Fortitude save DC when consuming during an active cooldown |
| **Degrade (days)** | In-game days before the bolus degrades one tier; `0` disables degradation |
| **Cooldown (h)** | Hours of in-game time before the character can consume another bolus without penalty |

### Configure Eyes

A table with one row per eye. The eye count and all properties are freely editable. Changes apply globally — all players see the updated eye layout on their next bar re-render.

| Column | What it controls |
|--------|-----------------|
| **Left (px)** | Horizontal position within the 300 px wide bar container |
| **Top (px)** | Vertical position within the 90 px tall bar container (bar fill sits at 25–65 px) |
| **Blink (s)** | Duration of one full blink animation cycle in seconds |
| **Delay (s)** | How many seconds after page load before this eye's blink cycle starts |
| **Threshold (%)** | The blight percentage at which this eye fades in |

Use **Add Eye** to append a new eye row with default values, and the × button to remove an eye. **Restore Defaults** resets to the four-eye layout.

### Blight Bar Settings

Each player can open this from the settings menu.

| Option | Effect |
|--------|--------|
| **Disable Eye Blinking** | Eyes appear but stop blinking |
| **Disable Eyes** | Hides all eyes regardless of blight level |
| **Reset Position** | Returns the bar to the default lower-left position |
| **Show Bar** | Re-renders the bar if it has been dismissed or lost |

---

## 7. JavaScript API

A global `window.blightBar` object is available in the browser console and from macros for programmatic blight management. All actor references accept a character name (string), actor ID, or actor object.

### Primary blight

```javascript
// Read current blight
window.blightBar.getBlight(actorRef)

// Set blight to an exact value (floored at 0)
await window.blightBar.setBlight(value, actorRef)

// Add to current blight
await window.blightBar.increaseBlight(amount, actorRef)

// Subtract from current blight (floored at 0)
await window.blightBar.reduceBlight(amount, actorRef)
```

### Secondary blight

```javascript
window.blightBar.getBlightSecondary(actorRef)
await window.blightBar.setBlightSecondary(value, actorRef)
await window.blightBar.increaseBlightSecondary(amount, actorRef)
await window.blightBar.reduceBlightSecondary(amount, actorRef)
```

### Transfer between bars

```javascript
// Move `amount` from primary → secondary (toSecondary = true, the default)
await window.blightBar.transferBlight(amount, true, actorRef)

// Move `amount` from secondary → primary
await window.blightBar.transferBlight(amount, false, actorRef)
```

Transfer validates against configured maximums before writing. If the operation would overflow either bar, a warning notification is shown and nothing is written.

---

## 8. Troubleshooting

**The blight bar does not appear for a player.**  
The player must have an assigned character in their user settings. If they do have one, open **Blight Bar** from module settings and click **Show Bar**.

**The Register Blight Damage Types macro is missing.**  
Log in as GM — the macro is imported from the compendium on the first GM login. If still missing, check that the **Blight Bar Macros** compendium is present under the module's pack list.

**Bolus degradation timers are not showing in the inventory.**  
Timers are lazy-initialised the first time the character sheet is opened after the bolus enters inventory. Open the sheet to trigger initialisation. If the timer still does not appear, enable **Debug Logging** and reopen the sheet; look for `bolusTimeDisplay` lines in the console.

**A bolus degraded but the countdown badge still shows the old time.**  
Close and reopen the character sheet. The badge is injected into the DOM on each render; after a degradation swap the sheet re-renders automatically.

**Blight damage is being applied to HP instead of the blight bar.**  
The **Register Blight Damage Types** macro has not been run, or the roll does not use the exact type name `blight`. Run the macro, then verify the damage instance type in the roll editor.

**libWrapper is not installed.**  
Damage interception and bolus overuse both depend on libWrapper. Install it from the FoundryVTT package installer. The module will load without it but those features will be silently disabled.

**Chat annotations are missing when a player applies damage.**  
Players usually don't own the damage-taken chat message, so the breakdown line and undo record are routed through the GM's client over the module socket. A GM must be logged in at the time the player applies the damage; otherwise the annotation and undo tracking for that hit are lost.

**Compendium entries show duplicate items (installs older than 1.1.0).**  
Versions before 1.1.0 shipped legacy NEDB `.db` packs, which Foundry v13 auto-migrated to LevelDB directories on first load — if both existed simultaneously, entries appeared twice. Since 1.1.0 the module ships native LevelDB packs and this cannot happen. If you upgraded from an older version and still see duplicates, delete any leftover `packs/*.db` files from the module folder on the server, then reload.

## 9. Known Issues

None currently. If the damage popup over a token shows the combined blight + normal total again, please open an issue — and note whether the RPG Damage Numbers module is active, since it restyles the same popup.
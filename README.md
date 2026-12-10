# Weakness Discovery

**Learn enemy defenses the way a party would... by hitting them.**

Weakness Discovery tracks what your party has *actually* learned about a creature during combat. Damage types and condition immunities stay hidden until someone tests them. Hover a token to review what the party has uncovered so far.

---

## How it works

### Combat-scoped knowledge

At the start of a combat, every creature’s discovered traits are empty. As the fight goes on:

- **Damage** — When a creature takes (or fully shrugs off) a typed damage, that type is classified for the party as **Immunity**, **Resistance**, **Normal**, or **Vulnerability**.
<img width="1645" height="1006" alt="Foundry_Virtual_Tabletop_BjuNZSrJbI" src="https://github.com/user-attachments/assets/227c2aa6-2c5c-49ef-96e1-6e494eb5de4b" />

- **Conditions** — When something tries to apply a condition and the target is immune, that **condition immunity** is revealed.
<img width="1574" height="998" alt="Foundry_Virtual_Tabletop_nddPxnu0WW" src="https://github.com/user-attachments/assets/44266a41-8536-44de-8e71-edf1baba6989" />

Everything is shared with every player in the combat. When the combat ends, the data is cleared so nothing carries over into the next fight.

### Hover to inspect

Hover a token during combat and a panel appears beside it with the traits discovered so far:

Empty categories are hidden. Hover an icon to see its name and who first discovered it (e.g. `Fire | by Alyndra`).

Move onto the panel itself and it stays open; leave both the token and the panel and it closes. If the Token HUD is open (right-click), the panel is dismissed so it doesn’t cover the controls.

### First-time discovery flashes

The first time a trait is learned, a short floating notice appears above the target — icon plus a clear label such as **Force Resistance** or **Poisoned Immunity** — so the whole table sees the reveal. Flashes play one after another with a smooth upward fade.

---

## Features

- **Discovery through play** — no stat-block spoilers until the party earns them
- **Shared combat knowledge** — all players see the same discoveries
- **Midi-QOL friendly** — hooks into Midi’s damage pipeline as well as stock dnd5e
- **Custom damage icons** — drop WebP files into the module’s `images/` folder (`fire.webp`, `acid.webp`, …)
- **Configurable** — turn off any category of discovery (immunity, resistance, normal, vulnerability, or condition immunities) from module settings
- **Built for modern Foundry** — Application-free overlay UI, Foundry v14+

---

## Settings

| Setting | Default | Description |
|--------|---------|-------------|
| Debug logging | Off | Client console diagnostics |
| Disable Damage Type Immunity Discovery | Off | Skip immunities |
| Disable Damage Type Resistance Discovery | Off | Skip resistances |
| Disable Damage Type Normal Discovery | Off | Skip normal damage types |
| Disable Damage Type Vulnerability Discovery | Off | Skip vulnerabilities |
| Disable Condition Immunity Discovery | Off | Skip condition immunities |

---

## Requirements

- **Foundry VTT** v14+
- **dnd5e** system
- Optional: **Midi-QOL** (recommended if you use it for damage application)

---

## Custom damage icons

Place icons in `modules/weakness-discovery/images/`:

`acid.webp` · `bludgeoning.webp` · `cold.webp` · `fire.webp` · `force.webp` · `lightning.webp` · `necrotic.webp` · `piercing.webp` · `poison.webp` · `psychic.webp` · `radiant.webp` · `slashing.webp` · `thunder.webp`

Suggested size: 24×24 or 32×32 with a transparent background.

---

## Notes

- Discoveries are stored on the active **Combat** document. A GM must be online for player-triggered discoveries to be saved.
- Condition icons use the dnd5e status SVGs (with core Foundry fallbacks).
- Only traits the table has *tested* appear on the hover panel — the rest stay unknown until someone finds out the hard way.

---

*Made for tables that prefer hard-earned intel over reading the stat block out loud.*

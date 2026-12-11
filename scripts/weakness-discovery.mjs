/**
 * Weakness Discovery
 * Discovers damage traits and condition immunities during combat and shows them on token hover.
 */

const MODULE_ID = "weakness-discovery";

/** Standard D&D 5e damage types (keys match CONFIG.DND5E.damageTypes) */
const DAMAGE_TYPES = [
  "acid", "bludgeoning", "cold", "fire", "force", "lightning",
  "necrotic", "piercing", "poison", "psychic", "radiant", "slashing", "thunder"
];

/** Default tint colors for damage-type SVG icons */
const DEFAULT_ICON_COLORS = {
  acid: "#57ff36",
  bludgeoning: "#8a8a8a",
  cold: "#36d0ff",
  fire: "#ff6536",
  lightning: "#ffe136",
  necrotic: "#454545",
  piercing: "#8a8a8a",
  poison: "#3018a8",
  psychic: "#d94390",
  force: "#2f28e0",
  radiant: "#f5e493",
  thunder: "#4c80d9",
  slashing: "#8a8a8a"
};

function damageIconPath(type) {
  // Root-relative path so CSS mask-image resolves reliably in Foundry
  return `/modules/${MODULE_ID}/images/${type}.svg`;
}

function getIconColors() {
  try {
    const stored = game.settings.get(MODULE_ID, "iconColors");
    return foundry.utils.mergeObject(foundry.utils.deepClone(DEFAULT_ICON_COLORS), stored ?? {}, { inplace: false });
  } catch (_) {
    return { ...DEFAULT_ICON_COLORS };
  }
}

function iconColorFor(type) {
  return getIconColors()[type] ?? DEFAULT_ICON_COLORS[type] ?? "#ffffff";
}

/** Conditions tracked for immunity discovery */
const TRACKED_CONDITIONS = [
  "blinded", "charmed", "deafened", "exhaustion", "frightened",
  "grappled", "incapacitated", "invisible", "paralyzed", "petrified",
  "poisoned", "prone", "restrained", "stunned", "unconscious"
];

/**
 * Map condition id -> icon path (prefer dnd5e system icons, fall back to core svg).
 */
const CONDITION_ICONS = {
  blinded:      "systems/dnd5e/icons/svg/statuses/blinded.svg",
  charmed:      "systems/dnd5e/icons/svg/statuses/charmed.svg",
  deafened:     "systems/dnd5e/icons/svg/statuses/deafened.svg",
  exhaustion:   "systems/dnd5e/icons/svg/statuses/exhaustion.svg",
  frightened:   "systems/dnd5e/icons/svg/statuses/frightened.svg",
  grappled:     "systems/dnd5e/icons/svg/statuses/grappled.svg",
  incapacitated:"systems/dnd5e/icons/svg/statuses/incapacitated.svg",
  invisible:    "systems/dnd5e/icons/svg/statuses/invisible.svg",
  paralyzed:    "systems/dnd5e/icons/svg/statuses/paralyzed.svg",
  petrified:    "systems/dnd5e/icons/svg/statuses/petrified.svg",
  poisoned:     "systems/dnd5e/icons/svg/statuses/poisoned.svg",
  prone:        "systems/dnd5e/icons/svg/statuses/prone.svg",
  restrained:   "systems/dnd5e/icons/svg/statuses/restrained.svg",
  stunned:      "systems/dnd5e/icons/svg/statuses/stunned.svg",
  unconscious:  "systems/dnd5e/icons/svg/statuses/unconscious.svg"
};

/** Fallback core icons if system icons are missing */
const CORE_CONDITION_FALLBACK = {
  blinded:      "icons/svg/blind.svg",
  charmed:      "icons/svg/angel.svg",
  deafened:     "icons/svg/deaf.svg",
  exhaustion:   "icons/svg/downgrade.svg",
  frightened:   "icons/svg/terror.svg",
  grappled:     "icons/svg/net.svg",
  incapacitated:"icons/svg/paralysis.svg",
  invisible:    "icons/svg/mystery-man.svg",
  paralyzed:    "icons/svg/paralysis.svg",
  petrified:    "icons/svg/statue.svg",
  poisoned:     "icons/svg/poison.svg",
  prone:        "icons/svg/falling.svg",
  restrained:   "icons/svg/net.svg",
  stunned:      "icons/svg/daze.svg",
  unconscious:  "icons/svg/unconscious.svg"
};

/* -------------------------------------------------------------------------- */
/* Overlay tooltip (plain HTML, same approach as Sephral's Token Tooltips)    */
/* -------------------------------------------------------------------------- */

const GAP = 10;
const MARGIN = 6;

/** Fixed layer above the canvas that holds the hover tooltip. */
let tooltipLayer = null;
/** Currently visible tooltip element. */
let tooltipEl = null;

function ensureLayer() {
  if (tooltipLayer?.isConnected) return tooltipLayer;
  tooltipLayer = document.createElement("div");
  tooltipLayer.id = "wd-layer";
  tooltipLayer.setAttribute("aria-hidden", "true");
  document.body.append(tooltipLayer);
  return tooltipLayer;
}

/**
 * Map a canvas point to screen pixels using the stage pivot/scale/position.
 * (Same method Sephral uses; reliable during pan/zoom.)
 */
function toScreen(point) {
  const stage = canvas.stage;
  return {
    x: ((point.x - stage.pivot.x) * stage.scale.x) + stage.position.x,
    y: ((point.y - stage.pivot.y) * stage.scale.y) + stage.position.y
  };
}

/** Token rectangle in screen pixels. */
function screenRect(token) {
  const b = token.bounds;
  const a = toScreen({ x: b.x, y: b.y });
  const c = toScreen({ x: b.x + b.width, y: b.y + b.height });
  return { left: a.x, top: a.y, width: c.x - a.x, height: c.y - a.y };
}

/**
 * Place the tooltip to the right of the token (flip left if needed), clamped
 * inside the free area between scene controls and the sidebar.
 */
function placeTooltip(tokenRect, size) {
  const viewport = { width: window.innerWidth, height: window.innerHeight };

  // Keep clear of left scene controls and right sidebar
  let areaLeft = MARGIN;
  let areaRight = viewport.width - MARGIN;
  const controls = document.getElementById("scene-controls")?.getBoundingClientRect();
  if (controls?.width && controls.right < viewport.width / 2) {
    areaLeft = Math.round(controls.right) + MARGIN;
  }
  const sidebar = document.getElementById("sidebar")?.getBoundingClientRect();
  if (sidebar?.width && sidebar.left > viewport.width / 2) {
    areaRight = Math.round(sidebar.left) - MARGIN;
  }

  const fitsRight = tokenRect.left + tokenRect.width + GAP + size.width <= areaRight;
  const fitsLeft = tokenRect.left - GAP - size.width >= areaLeft;
  const side = fitsRight || !fitsLeft ? "right" : "left";

  let left = side === "right"
    ? tokenRect.left + tokenRect.width + GAP
    : tokenRect.left - GAP - size.width;
  let top = tokenRect.top + ((tokenRect.height - size.height) / 2);

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  left = clamp(left, areaLeft, Math.max(areaLeft, areaRight - size.width));
  top = clamp(top, MARGIN, Math.max(MARGIN, viewport.height - size.height - MARGIN));

  return { left: Math.round(left), top: Math.round(top), side };
}

function escapeHtml(str) {
  return String(str ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"
  }[ch]));
}

/** Normalize a stored damage entry to { category, discoveredBy, discoveredByUuid }. */
function normalizeDamageEntry(value) {
  if (value && typeof value === "object" && value.category) {
    return {
      category: value.category,
      discoveredBy: value.discoveredBy || "",
      discoveredByUuid: value.discoveredByUuid || null
    };
  }
  if (typeof value === "string") return { category: value, discoveredBy: "", discoveredByUuid: null };
  return { category: "normal", discoveredBy: "", discoveredByUuid: null };
}

/** Normalize conditions store to { [id]: { discoveredBy, discoveredByUuid } }. */
function normalizeConditions(raw) {
  if (!raw) return {};
  if (Array.isArray(raw)) {
    const out = {};
    for (const id of raw) out[id] = { discoveredBy: "", discoveredByUuid: null };
    return out;
  }
  return raw;
}

/**
 * Resolve a discoverer name for the current viewer.
 * Integrates with Hide NPC Names (game.hnn.getReplacementInfo) when that module is active.
 */
function resolveDiscovererDisplayName(storedName, actorUuid) {
  const fallback = storedName || "";

  let actor = null;
  if (actorUuid) {
    try {
      if (typeof fromUuidSync === "function") {
        const doc = fromUuidSync(actorUuid);
        if (doc instanceof Actor) actor = doc;
        else if (doc?.actor instanceof Actor) actor = doc.actor;
      }
    } catch (_) { /* ignore */ }

    if (!actor && typeof actorUuid === "string") {
      if (actorUuid.startsWith("Actor.")) {
        actor = game.actors.get(actorUuid.slice(6)) ?? null;
      } else {
        const parts = actorUuid.split(".");
        const idx = parts.lastIndexOf("Actor");
        const actorId = idx >= 0 ? parts[idx + 1] : null;
        if (actorId) {
          actor = game.actors.get(actorId)
            ?? canvas?.tokens?.placeables?.find(t => t.actor?.id === actorId)?.actor
            ?? null;
        }
      }
    }
  }

  if (!actor && fallback) {
    actor = game.actors?.find(a => a.name === fallback)
      ?? canvas?.tokens?.placeables?.find(t =>
        t.name === fallback || t.document?.name === fallback || t.actor?.name === fallback
      )?.actor
      ?? null;
  }

  // Hide NPC Names integration (game.hnn.getReplacementInfo)
  if (actor && game.modules.get("hide-npc-names")?.active && game.hnn?.getReplacementInfo) {
    try {
      return game.hnn.getReplacementInfo(actor, fallback || actor.name).displayName || fallback;
    } catch (_) {
      return fallback;
    }
  }

  return fallback;
}

function damageLabel(type) {
  return CONFIG.DND5E?.damageTypes?.[type]?.label ?? String(type).capitalize();
}

function conditionLabel(id) {
  return CONFIG.DND5E?.conditionTypes?.[id]?.label
    ?? CONFIG.statusEffects?.find(s => s.id === id)?.name
    ?? String(id).capitalize();
}

function iconRow(entries, cssClass) {
  return entries.map(e => {
    const by = resolveDiscovererDisplayName(e.discoveredBy, e.discoveredByUuid);
    const tip = by
      ? `${e.label} | ${game.i18n.format("WEAKNESS-DISCOVERY.DiscoveredBy", { name: by })}`
      : e.label;
    // Damage icons: colored SVG via CSS mask; conditions: plain <img>
    if (cssClass === "condition") {
      return `<img class="wd-icon ${cssClass}" src="${escapeHtml(e.icon)}" alt="${escapeHtml(e.label)}" data-wd-tip="${escapeHtml(tip)}">`;
    }
    const color = iconColorFor(e.type);
    const src = escapeHtml(e.icon);
    // Put mask URL on the element directly — var(--url) is unreliable for mask-image
    return `<span class="wd-icon wd-icon-mask ${cssClass}" style="background-color:${escapeHtml(color)};-webkit-mask-image:url('${src}');mask-image:url('${src}');" role="img" aria-label="${escapeHtml(e.label)}" data-wd-tip="${escapeHtml(tip)}"></span>`;
  }).join("");
}

function sectionHtml(title, entries, cssClass) {
  if (!entries.length) return "";
  return `
    <div class="wd-section">
      <div class="wd-section-title">${escapeHtml(title)}</div>
      <div class="wd-icons">${iconRow(entries, cssClass)}</div>
    </div>`;
}

function buildTooltipHtml(discoveries) {
  const d = discoveries ?? { damage: {}, conditions: {} };
  const immunities = [];
  const resistances = [];
  const normals = [];
  const vulnerabilities = [];

  for (const [type, raw] of Object.entries(d.damage ?? {})) {
    const { category, discoveredBy, discoveredByUuid } = normalizeDamageEntry(raw);
    if (!isDamageCategoryEnabled(category)) continue;
    const entry = {
      type,
      label: damageLabel(type),
      icon: damageIconPath(type),
      discoveredBy: discoveredBy || "",
      discoveredByUuid: discoveredByUuid || null
    };
    switch (category) {
      case "immunity":      immunities.push(entry); break;
      case "resistance":    resistances.push(entry); break;
      case "vulnerability": vulnerabilities.push(entry); break;
      default:              normals.push(entry); break;
    }
  }

  const conditionImmunities = isConditionDiscoveryEnabled()
    ? Object.entries(normalizeConditions(d.conditions)).map(([id, meta]) => ({
        id,
        label: conditionLabel(id),
        icon: CONDITION_ICONS[id] ?? CORE_CONDITION_FALLBACK[id] ?? "icons/svg/aura.svg",
        discoveredBy: meta?.discoveredBy || "",
        discoveredByUuid: meta?.discoveredByUuid || null
      }))
    : [];

  const hasDamage = immunities.length + resistances.length + normals.length + vulnerabilities.length > 0;
  const hasConditions = conditionImmunities.length > 0;

  if (!hasDamage && !hasConditions) {
    return `<div class="wd-empty">${escapeHtml(game.i18n.localize("WEAKNESS-DISCOVERY.Empty"))}</div>`;
  }

  let html = "";
  if (isDamageCategoryEnabled("immunity")) {
    html += sectionHtml(game.i18n.localize("WEAKNESS-DISCOVERY.Damage.Immunity"), immunities, "immunity");
  }
  if (isDamageCategoryEnabled("resistance")) {
    html += sectionHtml(game.i18n.localize("WEAKNESS-DISCOVERY.Damage.Resistance"), resistances, "resistance");
  }
  if (isDamageCategoryEnabled("normal")) {
    html += sectionHtml(game.i18n.localize("WEAKNESS-DISCOVERY.Damage.Normal"), normals, "normal");
  }
  if (isDamageCategoryEnabled("vulnerability")) {
    html += sectionHtml(game.i18n.localize("WEAKNESS-DISCOVERY.Damage.Vulnerability"), vulnerabilities, "vulnerability");
  }
  if (isConditionDiscoveryEnabled()) {
    html += sectionHtml(game.i18n.localize("WEAKNESS-DISCOVERY.Conditions.Title"), conditionImmunities, "condition");
  }
  return html;
}

/* -------------------------------------------------------------------------- */
/* Discovery Store (Combat-scoped)                                            */
/* -------------------------------------------------------------------------- */

/**
 * Get the current combat's discovery data map.
 * Structure stored in combat flags:
 * {
 *   [actorUuid]: {
 *     damage: { [damageType]: "immunity"|"resistance"|"normal"|"vulnerability" },
 *     conditions: string[]   // immune condition ids that have been discovered
 *   }
 * }
 */
function getCombatDiscoveries() {
  const combat = game.combat;
  if (!combat) return {};
  return foundry.utils.duplicate(combat.getFlag(MODULE_ID, "discoveries") ?? {});
}

/**
 * Write discoveries to the Combat document. Only the active GM may update Combat;
 * players request the write over the module socket instead.
 */
async function setCombatDiscoveries(data) {
  const combat = game.combat;
  if (!combat) return;
  if (!game.user.isGM) return;
  await combat.setFlag(MODULE_ID, "discoveries", data);
}

/**
 * Flag-safe key for an actor.
 * Foundry expands dots in flag object keys into nested paths, so UUIDs like
 * "Scene.x.Token.y.Actor.z" must not be used raw — replace "." with "|".
 */
function toFlagKey(uuid) {
  return uuid ? String(uuid).replaceAll(".", "|") : null;
}

function getActorKey(actor) {
  return toFlagKey(actor?.uuid ?? null);
}

/**
 * Best-effort identity of the token/character that caused the discovery.
 * Returns { name, actorUuid } so Hide NPC Names can resolve the display name later.
 */
function currentDiscoverer(hintName, hintActor = null) {
  const controlled = canvas?.tokens?.controlled?.[0];
  const actor = hintActor
    ?? controlled?.actor
    ?? game.user?.character
    ?? null;
  const name = hintName
    || controlled?.name
    || actor?.name
    || game.user?.name
    || "";
  return {
    name,
    actorUuid: actor?.uuid ?? null
  };
}

/** @deprecated path helper — prefer currentDiscoverer */
function currentDiscovererName(hint) {
  return currentDiscoverer(hint).name;
}

/** Run discovery writes one at a time so concurrent hooks can't all think they're first. */
let discoveryChain = Promise.resolve();
function applyDiscovery(payload) {
  const run = discoveryChain.then(() => applyDiscoveryNow(payload));
  discoveryChain = run.catch(() => {});
  return run;
}

/**
 * Apply a discovery payload locally (GM only) or ask the GM via socket.
 * payload: {
 *   actorUuid,
 *   targetTokenId?,
 *   discoveredBy?,
 *   damage?: { type, category },
 *   condition?: string
 * }
 * Returns whether something new was written (GM path only).
 */
/**
 * Build the list of first-time discovery items this payload would add (read-only).
 */
function previewNewDiscoveries(payload) {
  if (!payload?.actorUuid) return [];
  const key = payload.actorUuid;
  const all = getCombatDiscoveries();
  const entry = all[key] ?? { damage: {}, conditions: {} };
  const conditions = normalizeConditions(entry.conditions);
  const isNew = [];

  if (payload.damage?.type) {
    const { type, category } = payload.damage;
    // Still preview for recording; flash visibility is filtered in showDiscoveryFlashes
    if (!entry.damage?.[type]) {
      isNew.push({
        kind: "damage",
        id: type,
        label: damageLabel(type),
        icon: damageIconPath(type),
        category
      });
    }
  }

  if (payload.condition && TRACKED_CONDITIONS.includes(payload.condition)) {
    const id = payload.condition;
    if (!conditions[id]) {
      isNew.push({
        kind: "condition",
        id,
        label: conditionLabel(id),
        category: "immunity",
        icon: CONDITION_ICONS[id] ?? CORE_CONDITION_FALLBACK[id] ?? "icons/svg/aura.svg"
      });
    }
  }
  return isNew;
}

async function applyDiscoveryNow(payload) {
  if (!game.combat || !payload?.actorUuid) {
    wdLog("applyDiscovery aborted", { hasCombat: !!game.combat, payload });
    return false;
  }

  // Non-GMs never touch the Combat document — forward to the GM
  if (!game.user.isGM) {
    const pending = previewNewDiscoveries(payload);
    wdLog("applyDiscovery: player emitting socket", payload, { pending });
    game.socket.emit(`module.${MODULE_ID}`, { action: "discover", payload });
    // Optimistic local flash so the acting player sees feedback immediately
    if (pending.length) {
      showDiscoveryFlashes({
        targetTokenId: payload.targetTokenId ?? null,
        actorUuid: payload.actorUuid,
        items: pending
      });
    }
    return false;
  }

  const key = payload.actorUuid;
  const all = getCombatDiscoveries();
  const entry = all[key] ?? { damage: {}, conditions: {} };
  // Migrate old array conditions if present
  if (Array.isArray(entry.conditions)) entry.conditions = normalizeConditions(entry.conditions);

  const discoveredBy = payload.discoveredBy || "";
  const discoveredByUuid = payload.discoveredByUuid || null;
  const isNew = [];
  let changed = false;

  if (payload.damage?.type) {
    const { type, category } = payload.damage;
    const prev = normalizeDamageEntry(entry.damage[type]);
    if (prev.category !== category || !entry.damage[type]) {
      const firstTime = !entry.damage[type];
      entry.damage[type] = {
        category,
        discoveredBy: firstTime ? discoveredBy : (prev.discoveredBy || discoveredBy),
        discoveredByUuid: firstTime ? discoveredByUuid : (prev.discoveredByUuid || discoveredByUuid)
      };
      changed = true;
      if (firstTime) {
        isNew.push({
          kind: "damage",
          id: type,
          label: damageLabel(type),
          icon: damageIconPath(type),
          category
        });
      }
    }
  }

  if (payload.condition && TRACKED_CONDITIONS.includes(payload.condition)) {
    const id = payload.condition;
    if (!entry.conditions[id]) {
      entry.conditions[id] = { discoveredBy, discoveredByUuid };
      changed = true;
      isNew.push({
        kind: "condition",
        id,
        label: conditionLabel(id),
        category: "immunity",
        icon: CONDITION_ICONS[id] ?? CORE_CONDITION_FALLBACK[id] ?? "icons/svg/aura.svg"
      });
    }
  }

  if (!changed) {
    wdLog("applyDiscovery: no change (already known)", payload);
    return false;
  }
  all[key] = entry;
  wdLog("applyDiscovery: writing combat flag", { key, entry, isNew });
  await setCombatDiscoveries(all);
  wdLog("applyDiscovery: write done", getCombatDiscoveries()[key]);

  // Broadcast first-time discovery flashes to every client
  if (isNew.length) {
    const flashPayload = {
      action: "flash",
      targetTokenId: payload.targetTokenId ?? null,
      actorUuid: payload.actorUuid,
      items: isNew,
      // Acting player already showed an optimistic flash; skip them on receive
      skipUserId: payload.requestingUserId ?? null
    };
    game.socket.emit(`module.${MODULE_ID}`, flashPayload);
    // Active GM also shows locally (unless they were the requesting player — they aren't)
    showDiscoveryFlashes(flashPayload);
  }
  return true;
}

/** In-flight discoveries so parallel hooks (midi + dnd5e) only act once. */
const pendingDiscoveries = new Set();

function beginPending(id) {
  if (pendingDiscoveries.has(id)) return false;
  pendingDiscoveries.add(id);
  return true;
}

function endPending(id, delayMs = 2500) {
  setTimeout(() => pendingDiscoveries.delete(id), delayMs);
}

/**
 * Record a discovered damage type category for an actor.
 */
async function discoverDamage(actor, damageType, category, context = {}) {
  if (!game.combat || !actor || !damageType) return;
  if (isFriendlyDiscoveryDisabled() && isFriendlyCreature(actor, context.token ?? null)) {
    wdLog("skip discoverDamage: friendly creature", actor.name);
    return;
  }
  const key = getActorKey(actor);
  if (!key) return;

  // Skip if this client already sees it as known (avoids socket spam)
  const existing = getCombatDiscoveries()[key]?.damage?.[damageType];
  const prev = existing ? normalizeDamageEntry(existing) : null;
  if (prev?.category === category) return;

  const pendId = `dmg:${key}:${damageType}`;
  if (!beginPending(pendId)) return;

  try {
    const who = currentDiscoverer(context.discoveredBy, context.discoveredByActor);
    await applyDiscovery({
      actorUuid: key,
      targetTokenId: context.targetTokenId ?? null,
      discoveredBy: who.name,
      discoveredByUuid: context.discoveredByUuid ?? who.actorUuid,
      requestingUserId: game.user.id,
      damage: { type: damageType, category }
    });
  } finally {
    endPending(pendId);
  }
}

/**
 * Record a discovered condition immunity for an actor.
 */
async function discoverConditionImmunity(actor, conditionId, context = {}) {
  if (!game.combat || !actor || !conditionId) return;
  if (isFriendlyDiscoveryDisabled() && isFriendlyCreature(actor, context.token ?? null)) {
    wdLog("skip discoverConditionImmunity: friendly creature", actor.name);
    return;
  }
  if (!TRACKED_CONDITIONS.includes(conditionId)) return;

  const key = getActorKey(actor);
  if (!key) return;

  const existing = normalizeConditions(getCombatDiscoveries()[key]?.conditions);
  if (existing[conditionId]) return;

  const pendId = `cond:${key}:${conditionId}`;
  if (!beginPending(pendId)) return;

  try {
    const who = currentDiscoverer(context.discoveredBy, context.discoveredByActor);
    await applyDiscovery({
      actorUuid: key,
      targetTokenId: context.targetTokenId ?? null,
      discoveredBy: who.name,
      discoveredByUuid: context.discoveredByUuid ?? who.actorUuid,
      requestingUserId: game.user.id,
      condition: conditionId
    });
  } finally {
    endPending(pendId);
  }
}

/**
 * Determine the damage category an actor has for a given type.
 */
function getDamageCategory(actor, type) {
  const traits = actor?.system?.traits;
  if (!traits) return "normal";

  const di = traits.di?.value;
  const dr = traits.dr?.value;
  const dv = traits.dv?.value;

  // value can be Set or Array depending on version
  const has = (collection, t) => {
    if (!collection) return false;
    if (collection instanceof Set) return collection.has(t);
    if (Array.isArray(collection)) return collection.includes(t);
    return false;
  };

  if (has(di, type) || has(di, "all")) return "immunity";
  if (has(dv, type) || has(dv, "all")) return "vulnerability";
  if (has(dr, type) || has(dr, "all")) return "resistance";
  return "normal";
}

/**
 * Does the actor have immunity to this condition?
 */
function hasConditionImmunity(actor, conditionId) {
  const ci = actor?.system?.traits?.ci?.value;
  if (!ci) return false;
  if (ci instanceof Set) return ci.has(conditionId);
  if (Array.isArray(ci)) return ci.includes(conditionId);
  return false;
}

/* -------------------------------------------------------------------------- */
/* Hover handling + discovery flashes                                         */
/* -------------------------------------------------------------------------- */

let hoverTimeout = null;
let leaveTimeout = null;
let hoveredToken = null;
let overTooltip = false;
let iconTipEl = null;

function hideIconTip() {
  if (iconTipEl) {
    iconTipEl.remove();
    iconTipEl = null;
  }
}

function clearHover() {
  if (hoverTimeout) {
    clearTimeout(hoverTimeout);
    hoverTimeout = null;
  }
  if (leaveTimeout) {
    clearTimeout(leaveTimeout);
    leaveTimeout = null;
  }
  hideIconTip();
  if (tooltipEl) {
    tooltipEl.remove();
    tooltipEl = null;
  }
  overTooltip = false;
  hoveredToken = null;
}

function scheduleClearHover() {
  if (leaveTimeout) clearTimeout(leaveTimeout);
  leaveTimeout = setTimeout(() => {
    if (!overTooltip) clearHover();
  }, 120);
}

function positionTooltipElement(token) {
  if (!tooltipEl || !token?.bounds || !canvas?.stage) return;
  const rect = screenRect(token);
  const size = {
    width: tooltipEl.offsetWidth || 180,
    height: tooltipEl.offsetHeight || 100
  };
  const { left, top } = placeTooltip(rect, size);
  tooltipEl.style.transform = `translate(${left}px, ${top}px)`;
}

function bindTooltipInteractions(el) {
  el.addEventListener("pointerenter", () => {
    overTooltip = true;
    if (leaveTimeout) {
      clearTimeout(leaveTimeout);
      leaveTimeout = null;
    }
  });
  el.addEventListener("pointerleave", () => {
    overTooltip = false;
    scheduleClearHover();
  });

  el.querySelectorAll(".wd-icon[data-wd-tip]").forEach(img => {
    img.addEventListener("pointerenter", (ev) => {
      hideIconTip();
      const tip = document.createElement("div");
      tip.className = "wd-icon-tip";
      tip.textContent = img.dataset.wdTip || "";
      ensureLayer().append(tip);
      iconTipEl = tip;
      const r = img.getBoundingClientRect();
      const tw = tip.offsetWidth || 120;
      const th = tip.offsetHeight || 24;
      let left = r.left + (r.width / 2) - (tw / 2);
      let top = r.top - th - 6;
      if (top < 4) top = r.bottom + 6;
      left = Math.max(4, Math.min(left, window.innerWidth - tw - 4));
      tip.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    });
    img.addEventListener("pointerleave", () => hideIconTip());
  });
}

function isTokenHudOpen() {
  return !!canvas.hud?.token?.rendered;
}

function isCombatant(token) {
  return !!game.combat?.combatants?.some(c => c.tokenId === token?.id);
}

function hasDiscoveries(d) {
  return Object.keys(d?.damage ?? {}).length > 0
    || Object.keys(normalizeConditions(d?.conditions)).length > 0;
}

function showTooltip(token) {
  if (!token?.actor || !game.combat) return;
  if (!isCombatant(token) || isTokenHudOpen()) return;

  const key = getActorKey(token.actor);
  const all = getCombatDiscoveries();
  const discoveries = all[key];
  if (!hasDiscoveries(discoveries)) return;

  wdLog("showTooltip", { token: token.name, key, discoveries });

  if (tooltipEl) {
    tooltipEl.remove();
    tooltipEl = null;
  }
  hideIconTip();

  const el = document.createElement("div");
  el.className = "wd-tooltip";
  el.innerHTML = buildTooltipHtml(discoveries);
  ensureLayer().append(el);
  tooltipEl = el;
  bindTooltipInteractions(el);

  positionTooltipElement(token);
  requestAnimationFrame(() => {
    if (tooltipEl && hoveredToken === token) positionTooltipElement(token);
  });
}

function onTokenHover(token, hovered) {
  if (!game.combat) {
    clearHover();
    return;
  }

    if (!hovered) {
    if (hoveredToken === token) scheduleClearHover();
    return;
  }

  // Only combatants get a tooltip
  if (!isCombatant(token)) {
    clearHover();
    return;
  }

  // Starting hover on a new token
  if (hoveredToken && hoveredToken !== token) clearHover();
  else {
    if (hoverTimeout) clearTimeout(hoverTimeout);
    if (leaveTimeout) {
      clearTimeout(leaveTimeout);
      leaveTimeout = null;
    }
  }
  hoveredToken = token;
  overTooltip = false;

  hoverTimeout = setTimeout(() => {
    if (hoveredToken === token) showTooltip(token);
  }, 500);
}

/* ----------------------------- Flash queue ------------------------------- */

const FLASH_DURATION = 2800; // ms
const FLASH_RISE = 40;       // px travelled upwards
const flashQueue = [];
let flashRunning = false;
/** Recently shown flashes on this client (prevents duplicates from multi-hooks / socket). */
const recentFlashKeys = new Set();

function flashDedupeKey(payload, item) {
  return `${payload?.actorUuid ?? ""}:${item?.kind ?? ""}:${item?.id ?? ""}`;
}

function markFlashShown(key) {
  recentFlashKeys.add(key);
  setTimeout(() => recentFlashKeys.delete(key), FLASH_DURATION + 500);
}

/** "Force Resistance", "Poisoned Immunity", ... (localized on each client) */
function flashLabel(item) {
  const cat = item.kind === "condition" ? "immunity" : (item.category || "normal");
  const catLabel = game.i18n.localize(`WEAKNESS-DISCOVERY.Damage.${cat.capitalize()}`);
  return `${item.label} ${catLabel}`;
}

function findFlashToken(payload) {
  let token = payload.targetTokenId ? canvas.tokens.get(payload.targetTokenId) : null;
  if (!token && payload.actorUuid) {
    const uuid = String(payload.actorUuid).replaceAll("|", ".");
    token = canvas.tokens.placeables.find(t => t.actor?.uuid === uuid);
  }
  return token ?? null;
}

async function playFlash(payload, item) {
  const token = findFlashToken(payload);
  if (!token || !canvas?.stage) return;

  const rect = screenRect(token);
  const el = document.createElement("div");
  el.className = "wd-flash";
  let iconHtml;
  if (item.kind === "condition") {
    iconHtml = `<img class="wd-flash-icon condition" src="${escapeHtml(item.icon)}" alt="">`;
  } else {
    const type = item.id;
    const color = iconColorFor(type);
    const src = escapeHtml(item.icon || damageIconPath(type));
    iconHtml = `<span class="wd-flash-icon wd-icon-mask ${escapeHtml(item.category || "")}" style="background-color:${escapeHtml(color)};-webkit-mask-image:url('${src}');mask-image:url('${src}');"></span>`;
  }
  el.innerHTML = `
    ${iconHtml}
    <span class="wd-flash-label">${escapeHtml(flashLabel(item))}</span>`;
  ensureLayer().append(el);

  const w = el.offsetWidth || 120;
  const left = Math.round(rect.left + (rect.width / 2) - (w / 2));
  const top = Math.round(rect.top - 28);

  const anim = el.animate([
    { transform: `translate(${left}px, ${top}px)`, opacity: 0, offset: 0 },
    { opacity: 1, offset: 0.15 },
    { opacity: 1, offset: 0.55 },
    { transform: `translate(${left}px, ${top - FLASH_RISE}px)`, opacity: 0, offset: 1 }
  ], { duration: FLASH_DURATION, easing: "ease-out", fill: "forwards" });

  try { await anim.finished; } catch (_) { /* cancelled */ }
  el.remove();
}

async function processFlashQueue() {
  if (flashRunning) return;
  flashRunning = true;
  try {
    while (flashQueue.length) {
      const { payload, item } = flashQueue.shift();
      await playFlash(payload, item);
    }
  } finally {
    flashRunning = false;
  }
}

/**
 * Queue discovery flashes; they play one at a time.
 * payload: { targetTokenId, actorUuid, items: [{ kind, id, label, icon, category? }] }
 */
function showDiscoveryFlashes(payload) {
  if (!payload?.items?.length || !canvas?.stage) return;
  for (const item of payload.items) {
    // Client visibility filters — discoveries still exist for others
    if (item.kind === "condition") {
      if (!isConditionVisible()) continue;
    } else if (item.category && !isDamageCategoryVisible(item.category)) {
      continue;
    }
    const key = flashDedupeKey(payload, item);
    if (recentFlashKeys.has(key)) continue;
    // Also skip if already waiting in the queue
    if (flashQueue.some(q => flashDedupeKey(q.payload, q.item) === key)) continue;
    markFlashShown(key);
    flashQueue.push({ payload, item });
  }
  processFlashQueue();
}

/* -------------------------------------------------------------------------- */
/* Hooks                                                                      */
/* -------------------------------------------------------------------------- */

Hooks.once("init", () => {
  console.log(`${MODULE_ID} | Initializing Weakness Discovery`);

  foundry.applications.handlebars.loadTemplates([
    `modules/${MODULE_ID}/templates/icon-colors.hbs`
  ]).catch(() => {});

  game.settings.register(MODULE_ID, "debug", {
    name: "Debug logging",
    hint: "Write discovery diagnostics to the browser console (F12).",
    scope: "world",
    config: true,
    restricted: true,
    type: Boolean,
    default: false
  });

  // Client-side visibility (each player chooses what they see; discoveries still happen for everyone)
  game.settings.register(MODULE_ID, "disableImmunity", {
    name: "Disable Damage Type Immunity Discovery",
    hint: "Hide immunity discoveries and flashes for you only. Other players are unaffected, and discoveries are still recorded.",
    scope: "client",
    config: true,
    type: Boolean,
    default: false
  });

  game.settings.register(MODULE_ID, "disableResistance", {
    name: "Disable Damage Type Resistance Discovery",
    hint: "Hide resistance discoveries and flashes for you only. Other players are unaffected, and discoveries are still recorded.",
    scope: "client",
    config: true,
    type: Boolean,
    default: false
  });

  game.settings.register(MODULE_ID, "disableNormal", {
    name: "Disable Damage Type Normal Discovery",
    hint: "Hide normal damage-type discoveries and flashes for you only. Other players are unaffected, and discoveries are still recorded.",
    scope: "client",
    config: true,
    type: Boolean,
    default: false
  });

  game.settings.register(MODULE_ID, "disableVulnerability", {
    name: "Disable Damage Type Vulnerability Discovery",
    hint: "Hide vulnerability discoveries and flashes for you only. Other players are unaffected, and discoveries are still recorded.",
    scope: "client",
    config: true,
    type: Boolean,
    default: false
  });

  game.settings.register(MODULE_ID, "disableConditionImmunity", {
    name: "Disable Condition Immunity Discovery",
    hint: "Hide condition-immunity discoveries and flashes for you only. Other players are unaffected, and discoveries are still recorded.",
    scope: "client",
    config: true,
    type: Boolean,
    default: false
  });

  // GM-only: skip recording discoveries on Friendly creatures
  game.settings.register(MODULE_ID, "disableFriendlyDiscoveries", {
    name: "Disable discoveries of Friendly creatures",
    hint: "When enabled, damaging or applying conditions to Friendly creatures does not record discoveries for anyone.",
    scope: "world",
    config: true,
    restricted: true,
    type: Boolean,
    default: false
  });

  game.settings.register(MODULE_ID, "iconColors", {
    name: "Icon Colors",
    hint: "Per-damage-type colors for discovery icons.",
    scope: "world",
    config: false,
    restricted: true,
    type: Object,
    default: DEFAULT_ICON_COLORS
  });

  game.settings.registerMenu(MODULE_ID, "iconColorsMenu", {
    name: "Icon Colors",
    label: "Icon Colors",
    hint: "Choose a color for each damage type icon.",
    icon: "fas fa-palette",
    restricted: true,
    type: IconColorsConfig
  });
});

/* -------------------------------------------------------------------------- */
/* Icon Colors config window (GM)                                             */
/* -------------------------------------------------------------------------- */

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

class IconColorsConfig extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = {
    id: "wd-icon-colors",
    tag: "form",
    window: {
      title: "Weakness Discovery — Icon Colors",
      icon: "fas fa-palette",
      contentClasses: ["standard-form", "wd-icon-colors-app"]
    },
    position: { width: 420 },
    form: {
      handler: IconColorsConfig.onSubmit,
      closeOnSubmit: true,
      submitOnChange: false
    },
    actions: {
      resetDefaults: IconColorsConfig.onReset
    }
  };

  static PARTS = {
    body: {
      template: `modules/${MODULE_ID}/templates/icon-colors.hbs`
    },
    footer: {
      template: "templates/generic/form-footer.hbs"
    }
  };

  async _prepareContext(options) {
    const colors = getIconColors();
    const types = DAMAGE_TYPES.map(type => {
      const color = colors[type] ?? DEFAULT_ICON_COLORS[type] ?? "#ffffff";
      const icon = damageIconPath(type);
      return {
        type,
        label: damageLabel(type),
        color,
        icon,
        style: `background-color:${color};-webkit-mask-image:url('${icon}');mask-image:url('${icon}');`
      };
    });
    return {
      types,
      buttons: [
        { type: "button", action: "resetDefaults", icon: "fas fa-undo", label: "Reset Defaults" },
        { type: "submit", icon: "fas fa-save", label: "Save Changes" }
      ]
    };
  }

  static async onSubmit(event, form, formData) {
    const data = foundry.utils.expandObject(formData.object);
    const colors = {};
    for (const type of DAMAGE_TYPES) {
      const v = data.colors?.[type];
      colors[type] = typeof v === "string" && v ? v : (DEFAULT_ICON_COLORS[type] ?? "#ffffff");
    }
    await game.settings.set(MODULE_ID, "iconColors", colors);
    ui.notifications.info("Weakness Discovery: icon colors saved.");
  }

  static async onReset(event, target) {
    const root = this.element ?? target?.closest?.(".app, .application");
    for (const type of DAMAGE_TYPES) {
      const input = (this.element ?? root)?.querySelector?.(`input[name="colors.${type}"]`);
      const color = DEFAULT_ICON_COLORS[type] ?? "#ffffff";
      if (input) input.value = color;
      const preview = (this.element ?? root)?.querySelector?.(`[data-preview="${type}"]`);
      if (preview) {
        preview.style.backgroundColor = color;
        const src = damageIconPath(type);
        preview.style.webkitMaskImage = `url('${src}')`;
        preview.style.maskImage = `url('${src}')`;
      }
    }
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    this.element.querySelectorAll('input[type="color"][name^="colors."]').forEach(input => {
      input.addEventListener("input", () => {
        const type = input.name.replace("colors.", "");
        const preview = this.element.querySelector(`[data-preview="${type}"]`);
        if (preview) preview.style.backgroundColor = input.value;
      });
    });
  }
}

/** Client preference: whether this user wants to see a damage category. */
function isDamageCategoryVisible(category) {
  const key = {
    immunity: "disableImmunity",
    resistance: "disableResistance",
    normal: "disableNormal",
    vulnerability: "disableVulnerability"
  }[category];
  if (!key) return true;
  try {
    return !game.settings.get(MODULE_ID, key);
  } catch (_) {
    return true;
  }
}

/** Client preference: whether this user wants to see condition immunities. */
function isConditionVisible() {
  try {
    return !game.settings.get(MODULE_ID, "disableConditionImmunity");
  } catch (_) {
    return true;
  }
}

/** World (GM) setting: skip recording discoveries on Friendly creatures. */
function isFriendlyDiscoveryDisabled() {
  try {
    return !!game.settings.get(MODULE_ID, "disableFriendlyDiscoveries");
  } catch (_) {
    return false;
  }
}

/** Token/actor disposition is Friendly. */
function isFriendlyCreature(actor, token = null) {
  if (!actor) return false;
  const disposition = token?.document?.disposition
    ?? token?.disposition
    ?? actor?.token?.disposition
    ?? actor?.prototypeToken?.disposition
    ?? CONST.TOKEN_DISPOSITIONS.HOSTILE;
  return disposition === CONST.TOKEN_DISPOSITIONS.FRIENDLY;
}

/** Back-compat aliases used in display paths */
function isDamageCategoryEnabled(category) {
  return isDamageCategoryVisible(category);
}
function isConditionDiscoveryEnabled() {
  return isConditionVisible();
}

Hooks.once("ready", () => {
  // Token hover via canvas
  Hooks.on("hoverToken", (token, hovered) => {
    onTokenHover(token, hovered);
  });

  // Keep the tooltip glued to the token while the view pans/zooms
  Hooks.on("canvasPan", () => {
    if (tooltipEl && hoveredToken) positionTooltipElement(hoveredToken);
  });

  // Clear tooltip when combat ends
  Hooks.on("deleteCombat", () => clearHover());

    // Right click opens the token HUD: hide the tooltip instead of showing it
  Hooks.on("renderTokenHUD", () => clearHover());

  // Socket: players request discovery writes; everyone receives first-discovery flashes
  game.socket.on(`module.${MODULE_ID}`, async (data) => {
    if (data?.action === "flash") {
      // Skip clients that already showed this flash (GM writer, or optimistic player)
      if (game.user.isGM) {
        const writer = game.users.activeGM
          ?? game.users.filter(u => u.isGM && u.active).sort((a, b) => a.id.localeCompare(b.id))[0];
        if (writer?.id === game.user.id) return;
      }
      if (data.skipUserId && data.skipUserId === game.user.id) return;
      showDiscoveryFlashes(data);
      return;
    }

    if (data?.action === "discover" && data.payload) {
      if (!game.user.isGM) return;
      // Only one GM writes (prefer activeGM; fall back to lowest-id GM)
      const writer = game.users.activeGM
        ?? game.users.filter(u => u.isGM && u.active).sort((a, b) => a.id.localeCompare(b.id))[0];
      if (!writer) {
        console.warn(`${MODULE_ID} | No active GM to store discovery`);
        return;
      }
      if (writer.id !== game.user.id) return;
      wdLog("socket discover received", data.payload);
      await applyDiscovery(data.payload);
    }
  });
});

function wdLog(...args) {
  try {
    if (game?.settings?.get(MODULE_ID, "debug")) console.log(`${MODULE_ID} |`, ...args);
  } catch (_) {
    // settings not registered yet
  }
}

/** Collect damage type strings from many possible shapes. */
function extractDamageTypes(...sources) {
  const types = new Set();
    const add = (t) => {
    if (!t || typeof t !== "string") return;
    const key = t.toLowerCase();
    const known = DAMAGE_TYPES.includes(key) || key in (CONFIG.DND5E?.damageTypes ?? {});
    if (!known || key === "healing" || key === "temphp") return;
    types.add(key);
  };
  const walk = (value, depth = 0) => {
    if (value == null || depth > 4) return;
    if (typeof value === "string") {
      add(value);
      return;
    }
    if (Array.isArray(value)) {
      for (const v of value) walk(v, depth + 1);
      return;
    }
    if (typeof value === "object") {
      if (value.type) add(value.type);
      if (value.damageType) add(value.damageType);
      if (value.types) walk(value.types, depth + 1);
      if (value.damageDetail) walk(value.damageDetail, depth + 1);
      if (value.damageList) walk(value.damageList, depth + 1);
      if (value.damages) walk(value.damages, depth + 1);
      // Midi sometimes nests under rawDamageDetail / oldDamageDetail
      if (value.rawDamageDetail) walk(value.rawDamageDetail, depth + 1);
    }
  };
  for (const s of sources) walk(s);
  return types;
}

function discoverTypesForActor(actor, types, sourceLabel, context = {}) {
  if (!game.combat) {
    wdLog(`skip discover (${sourceLabel}): no active combat`);
    return;
  }
  if (!actor) {
    wdLog(`skip discover (${sourceLabel}): no actor`);
    return;
  }
  if (!types?.size) {
    wdLog(`skip discover (${sourceLabel}): no damage types extracted`, { actor: actor.name });
    return;
  }
  wdLog(`discover (${sourceLabel}) for ${actor.name}:`, [...types]);
  for (const type of types) {
    const category = getDamageCategory(actor, type);
    wdLog(`  → ${type} = ${category}`);
    discoverDamage(actor, type, category, context);
  }
}

/**
 * Stock dnd5e: after damage is applied.
 * Signature varies by version: (actor, amount, options) or (actor, damages, options).
 */
function contextForActor(actor) {
  const token = actor?.getActiveTokens?.(true)?.[0]
    ?? canvas?.tokens?.placeables?.find(t => t.actor?.id === actor?.id);
  const who = currentDiscoverer();
  return {
    token,
    targetTokenId: token?.id ?? null,
    discoveredBy: who.name,
    discoveredByUuid: who.actorUuid
  };
}

Hooks.on("dnd5e.applyDamage", (actor, second, options) => {
  wdLog("hook dnd5e.applyDamage", {
    actor: actor?.name,
    secondType: Array.isArray(second) ? "array" : typeof second,
    second,
    options
  });
  const types = extractDamageTypes(
    second,
    options,
    options?.damages,
    options?.originatingMessage?.rolls
  );
  discoverTypesForActor(actor, types, "dnd5e.applyDamage", contextForActor(actor));
});

/**
 * Stock dnd5e: during damage calculation (still fires on full immunity / 0 damage).
 */
Hooks.on("dnd5e.calculateDamage", (actor, damages, options) => {
  wdLog("hook dnd5e.calculateDamage", {
    actor: actor?.name,
    damages,
    optionsKeys: options ? Object.keys(options) : null
  });
  const types = extractDamageTypes(damages, options);
  discoverTypesForActor(actor, types, "dnd5e.calculateDamage", contextForActor(actor));
});

/**
 * Midi-QOL: damage is about to be applied to a target.
 * Args: token, { item, workflow, damageItem }
 */
function midiContext(tokenOrDoc, extra) {
  const token = tokenOrDoc?.document ? tokenOrDoc : tokenOrDoc?.object ?? tokenOrDoc;
  const actor = token?.actor ?? tokenOrDoc?.actor;
  const sourceToken = extra?.workflow?.token
    ?? extra?.workflow?.tokenDocument?.object
    ?? extra?.item?.actor?.getActiveTokens?.()?.[0];
  const sourceActor = sourceToken?.actor ?? extra?.item?.actor ?? null;
  const who = currentDiscoverer(
    sourceToken?.name ?? sourceActor?.name,
    sourceActor
  );
  return {
    actor,
    token,
    context: {
      token,
      targetTokenId: token?.id ?? tokenOrDoc?.id ?? null,
      discoveredBy: who.name,
      discoveredByUuid: sourceActor?.uuid ?? who.actorUuid,
      discoveredByActor: sourceActor
    }
  };
}

Hooks.on("midi-qol.preTargetDamageApplication", (tokenOrDoc, extra) => {
  const { actor, context } = midiContext(tokenOrDoc, extra);
  wdLog("hook midi-qol.preTargetDamageApplication", {
    actor: actor?.name,
    extraKeys: extra ? Object.keys(extra) : null,
    damageItem: extra?.damageItem,
    ditem: extra?.ditem
  });
  const types = extractDamageTypes(extra?.damageItem, extra?.ditem, extra?.workflow?.damageList);
  discoverTypesForActor(actor, types, "midi-qol.preTargetDamageApplication", context);
});

/**
 * Midi-QOL: target was damaged.
 * Args: token, { item, workflow, damageItem, ditem }
 */
Hooks.on("midi-qol.isDamaged", (tokenOrDoc, extra) => {
  const { actor, context } = midiContext(tokenOrDoc, extra);
  wdLog("hook midi-qol.isDamaged", {
    actor: actor?.name,
    extraKeys: extra ? Object.keys(extra) : null,
    damageItem: extra?.damageItem,
    ditem: extra?.ditem
  });
  const types = extractDamageTypes(extra?.damageItem, extra?.ditem, extra?.workflow?.damageList);
  discoverTypesForActor(actor, types, "midi-qol.isDamaged", context);
});

/** Midi's own wrappers around the dnd5e calculate hooks */
Hooks.on("midi-qol.dnd5eCalculateDamage", (actor, damages, options) => {
  wdLog("hook midi-qol.dnd5eCalculateDamage", { actor: actor?.name, damages });
  const types = extractDamageTypes(damages, options);
  discoverTypesForActor(actor, types, "midi-qol.dnd5eCalculateDamage");
});

/**
 * Detect condition immunity when an effect/status would be applied but the
 * actor is immune. We hook preCreateActiveEffect and also status application.
 */
Hooks.on("preCreateActiveEffect", (effect, data, options, userId) => {
  if (!game.combat) return;
  const actor = effect.parent;
  if (!actor || actor.documentName !== "Actor") return;

  // Statuses carried by the effect
  const statuses = effect.statuses ?? data.statuses ?? [];
  const statusSet = statuses instanceof Set ? statuses : new Set(statuses);

  // Also check changes that might grant a status (older style)
  for (const statusId of statusSet) {
    if (TRACKED_CONDITIONS.includes(statusId) && hasConditionImmunity(actor, statusId)) {
      discoverConditionImmunity(actor, statusId);
    }
  }

  // Some effects use flags or name matching; also check the first status in system
  const statusFromSystem = data.system?.status ?? effect.system?.status;
  if (statusFromSystem && TRACKED_CONDITIONS.includes(statusFromSystem) && hasConditionImmunity(actor, statusFromSystem)) {
    discoverConditionImmunity(actor, statusFromSystem);
  }
});

/**
 * Core toggleStatus / applyStatusEffect path (Foundry v12+).
 * When a status is about to be applied and the actor is immune, discover it.
 */
Hooks.on("applyActiveEffect", (actor, change, current, delta, changes) => {
  // Not the ideal place for immunity detection; kept as secondary
});

/**
 * Intercept the common status application path used by token HUD and macros.
 * Foundry calls Actor#toggleStatusEffect. We wrap it once ready.
 */
Hooks.once("ready", () => {
  const original = Actor.prototype.toggleStatusEffect;
  if (typeof original !== "function") return;

  Actor.prototype.toggleStatusEffect = async function(statusId, options = {}) {
    // If the actor is immune and we are trying to apply (not remove), discover
    if (game.combat && TRACKED_CONDITIONS.includes(statusId) && hasConditionImmunity(this, statusId)) {
      // Only discover when attempting to add
      const active = this.statuses?.has?.(statusId) || this.effects?.some(e => e.statuses?.has?.(statusId));
      if (!active && options.active !== false) {
        await discoverConditionImmunity(this, statusId);
      }
    }
    return original.call(this, statusId, options);
  };
});

/**
 * Clear discoveries when a combat is deleted (ends).
 */
Hooks.on("deleteCombat", async (combat) => {
  flashQueue.length = 0;
  clearHover();
});

/**
 * When a new combat is created, ensure clean state (flags start empty).
 */
Hooks.on("createCombat", (combat) => {
  // discoveries flag will be undefined / empty by default
  clearHover();
});

console.log(`${MODULE_ID} | Module loaded`);

// ─── Radial inventory menu ───────────────────────────────────────────────────
// Opens with 'V' (or Escape to close). One ring is visible at a time; the player
// cycles five flat rings and picks an item within each:
//
//   Rings (cycle ▲ prev / ▼ next, empty rings skipped):
//     • swords     → base sword + each owned elemental sword
//     • arrows     → bow + plain & elemental arrows
//     • consumables→ Health Potions, Elixirs, Bomb (only while the hero has bombs)
//     • drops      → passive pickups (rubies, herbals, fangs, …)
//     • armor      → Armor (only when the player has some)
//
//   ◀ / ▶  → previous / next item within the current ring (wraps)
//   ▲ / ▼  → previous / next ring
//
// Navigating auto-equips the highlighted weapon — no Enter needed. Consumables
// (potion drink / bomb drop) are skipped by auto-equip and fired only on an
// explicit Enter / click, or via the C quick-use key.

let radialMenuOpen = false;
let radialMenuOpenTime = 0;
let radialRingIndex = 0;     // index into RADIAL_RINGS
let radialItemIndex = 0;     // selected item within the current ring
// Ring spin: the selected item is pinned to the top (12 o'clock) and the whole
// ring rotates to bring it there, instead of a highlight hopping between fixed
// slots. radialSpinAngle is the live rotation (radians), eased toward
// radialSpinTarget each frame in drawRadialMenu.
let radialSpinAngle = 0;
let radialSpinTarget = 0;
// The consumable bound to the C quick-use key + HUD [C] slot, stored by *type*
// so it survives the item going out of stock. Defaults to the Health Potion
// (hm, 2026-12-01); updated whenever the player highlights a consumable in any
// ring. While the stored type is out of stock, quickUseItem() falls back to a
// healing potion.
let inventorySelectionType = 'potion';
// Per-ring highlight memory, keyed by ring name and stored by item type so
// switching rings (or reopening the menu) restores the last item chosen there
// instead of snapping back to index 0.
const ringSelectionType = {};

const radialMouse = { x: 0, y: 0 };

// All rings share one radius so swapping rings doesn't visibly resize.
// 150 is the size on a roomy screen; radialRadius() below shrinks it to whatever
// actually fits, because this ring is the only route to potions, armor and the
// atlas and a clipped slot is an unreachable one.
const RADIAL_RADIUS = 150;
const RADIAL_SLOT_R = 28;      // slot circle radius at full ease (see radialSlots)

// The ring is centred on the hero, so the room it has is the hero's distance to
// the nearest screen edge. On a phone held landscape the canvas is ~330px tall —
// a fixed 150 ring plus its slots would run off the top and bottom — and the
// same applies whenever the camera is clamped at a map edge and the hero sits
// off-centre. Recomputed per draw: the menu pauses movement, so it can't resize
// under the player's thumb.
function radialRadius() {
  const pcx = (player.renderX - camC + 0.5) * TILE_PX;
  const pcy = (player.renderY - camR + 0.5) * TILE_PX;
  const room = Math.min(pcx, PW - pcx, pcy, PH - pcy) - RADIAL_SLOT_R - 12;
  return Math.max(60, Math.min(RADIAL_RADIUS, room));
}

// Passive drop items (rubies, herbals, monster trophies). They have no action —
// they're displayed for at-a-glance inventory tracking. Kept in one table so the
// drops ring stays a single source of truth for "everything off the ground."
const PASSIVE_DROPS = [
  { type: 'rubies',  icon: '💎', label: 'Rubies',  key: 'rubies'  },
  { type: 'herbals', icon: '🌿', label: 'Herbal',  key: 'herbals' },
  // Monster-trophy satchel rows — derived from the TROPHIES registry (config.js),
  // split around bonemeal to preserve the exact satchel order (the 6 forest-tier
  // trophies, then bonemeal, then the rest, all in registry order).
  ...TROPHIES.slice(0, 6).map(t => ({ type: t.id + 's', icon: t.icon, label: t.label, key: t.id + 's' })),
  { type: 'bonemeal',icon: '🧂', label: 'Bone Meal', key: 'bonemeal' },
  ...TROPHIES.slice(6).map(t => ({ type: t.id + 's', icon: t.icon, label: t.label, key: t.id + 's' })),
  { type: 'winterberries', icon: '🫐', label: 'Winter Berry', key: 'winterberries' },
  { type: 'frostpetals',   icon: '💮', label: 'Frost Petal',  key: 'frostpetals'   },
  { type: 'seashells',     icon: '🐚', label: 'Seashell',     key: 'seashells'     },
  { type: 'corals',        icon: '🪸', label: 'Coral',        key: 'corals'        },
  { type: 'sage',          icon: '🌿', label: 'Sage',         key: 'sage'          },
  { type: 'moss',          icon: '🌱', label: 'Moss',         key: 'moss'          },
  { type: 'crystals',      icon: '🔮', label: 'Crystal',      key: 'crystals'      },
  { type: 'skypetals',     icon: '🌸', label: 'Sky Petal',    key: 'skypetals'     },
  { type: 'windseeds',     icon: '🌾', label: 'Wind Seed',    key: 'windseeds'     },
  { type: 'thistledown',   icon: '💨', label: 'Thistle Down', key: 'thistledown'   },
  { type: 'voltpetals',    icon: '🌼', label: 'Volt Petal',   key: 'voltpetals'    },
  { type: 'sparkseeds',    icon: '🌾', label: 'Spark Seed',   key: 'sparkseeds'    },
  { type: 'fulgurites',    icon: '🔷', label: 'Fulgurite',    key: 'fulgurites'    },
  { type: 'witherwood',    icon: '🪵', label: 'Witherwood',   key: 'witherwood'    },
  { type: 'graveblooms',   icon: '🥀', label: 'Grave Bloom',  key: 'graveblooms'   },
  { type: 'manapetals',    icon: '🪻', label: 'Mana Petal',   key: 'manapetals'    },
  { type: 'heartfronds',   icon: '🍃', label: 'Heart Frond',  key: 'heartfronds'   },
  { type: 'glowcaps',      icon: '🍄', label: 'Glow Cap',     key: 'glowcaps'      },
  { type: 'fiddleheads',   icon: '🌿', label: 'Fiddlehead',   key: 'fiddleheads'   },
  { type: 'aloe',          icon: '🪴', label: 'Aloe',         key: 'aloe'          },
  { type: 'frostferns',    icon: '❄️', label: 'Frost Fern',   key: 'frostferns'    },
  { type: 'sunseeds',      icon: '🌟', label: 'Sun Seed',     key: 'sunseeds'      },
  { type: 'prisms',        icon: '🔆', label: 'Prism Shard',  key: 'prisms'        },
  { type: 'reedpith',      icon: '🌾', label: 'Reed Pith',    key: 'reedpith'      },
  { type: 'emberblooms',   icon: '🏵️', label: 'Emberbloom',   key: 'emberblooms'   },
  { type: 'sulfurmoss',    icon: '🍂', label: 'Sulfur Moss',   key: 'sulfurmoss'    },
  { type: 'duskcaps',      icon: '🍄', label: 'Duskcap',       key: 'duskcaps'      },
  { type: 'voidpetals',    icon: '🌌', label: 'Void Petal',    key: 'voidpetals'    },
  // Raw ores — rare 5% small-chest find, type set by region (see ORE_TYPES).
  { type: 'grimsilver',    icon: '🔘', label: 'Grimsilver',   key: 'grimsilver'    },
  { type: 'emberbrass',    icon: '🟠', label: 'Emberbrass',   key: 'emberbrass'    },
  { type: 'glimmerspar',   icon: '🔵', label: 'Glimmerspar',  key: 'glimmerspar'   },
  { type: 'wyrmgold',      icon: '🟡', label: 'Wyrmgold',     key: 'wyrmgold'      },
  { type: 'eclipsium',     icon: '🟣', label: 'Eclipsium',    key: 'eclipsium'     },
  { type: 'voidsteel',     icon: '⬛', label: 'Voidsteel',    key: 'voidsteel'     },
];

// Ledger grouping. The drops ledger (ledger.js) renders ~45 pickups under these
// buckets in this order instead of one flat list. DROP_CAT_OF maps a drop type to
// its bucket; anything unlisted falls through to 'material' (the elemental /
// crafting bits — embers, shards, cores, stones, sparks, pearls, motes, …).
const DROP_CATEGORIES = [
  { id: 'currency', label: 'Currency'       },
  { id: 'monster',  label: 'Monster Parts'  },
  { id: 'herbal',   label: 'Herbs & Plants' },
  { id: 'material', label: 'Materials'      },
  { id: 'ore',      label: 'Ores'           },
];
const DROP_CAT_OF = {
  rubies: 'currency',
  herbals: 'herbal', winterberries: 'herbal', frostpetals: 'herbal', sage: 'herbal',
  moss: 'herbal', skypetals: 'herbal', windseeds: 'herbal', thistledown: 'herbal',
  voltpetals: 'herbal', sparkseeds: 'herbal', manapetals: 'herbal', heartfronds: 'herbal',
  glowcaps: 'herbal', witherwood: 'herbal', graveblooms: 'herbal',
  fiddleheads: 'herbal', aloe: 'herbal', frostferns: 'herbal', sunseeds: 'herbal', reedpith: 'herbal',
  emberblooms: 'herbal', sulfurmoss: 'herbal', duskcaps: 'herbal', voidpetals: 'herbal',
  // Monster-parts bucket — biological trophies (TROPHIES registry entries flagged
  // `monster`). Mineral / elemental / crafted trophies omit the flag and fall
  // through to 'material' like the embers / shards / cores above.
  ...Object.fromEntries(TROPHIES.filter(t => t.monster).map(t => [t.id + 's', 'monster'])),
  // Raw ores (see ORE_TYPES) get their own satchel bucket.
  grimsilver: 'ore', emberbrass: 'ore', glimmerspar: 'ore', wyrmgold: 'ore', eclipsium: 'ore', voidsteel: 'ore',
};
function dropCatOf(type) { return DROP_CAT_OF[type] || 'material'; }

// Each ring is a function returning live items so values track player state
// without us having to rebuild on every change.
const RADIAL_RINGS = [
  // ── Swords: base sword + each owned elemental sword ──────────────────────────
  { name: 'swords', getItems: () => {
      // Empty until Grandmother's Sword is in hand, exactly like the arrows ring
      // below: a hero who has never seen a sword shouldn't find one listed in
      // their own menu. The ring auto-skips when it has no items (see the
      // getItems().length checks in radialOpen / radialCycleRing).
      if (!player.hasSword) return [];
      const lv = swordBaseDmg();
      const items = [
        { type: 'sword', icon: '⚔', label: 'Sword',
          val: () => 'Lv' + plainSwordUpgradeLevel(),
          dmg: () => `${lv}-${lv + 2}`,
          action: () => { player.weapon = 'sword'; player.activeSwordElement = null; },
          isActive: () => player.weapon === 'sword' && !player.activeSwordElement }
      ];
      for (const id of (player.swordElements || [])) {
        const elem = SWORD_ELEMENTS[id];
        if (!elem) continue;
        items.push({
          type: 'sword_' + id,
          icon: elem.icon,
          iconImg: elem.iconImg, iconPrefix: '',
          label: elem.label + ' Sword',
          // Show the base sword level plus this sword's elemental upgrade (⚔+N).
          val: () => {
            const b = elementalSwordBonus(id);
            return `Lv${player.swordLevel || 1} ⚔+${b}`;
          },
          dmg: () => {
            const b = elementalSwordBonus(id);
            return `${lv}-${lv + 2}+${elem.icon}${1 + b}-${4 + b}`;
          },
          action: () => { player.weapon = 'sword'; player.activeSwordElement = id; },
          isActive: () => player.weapon === 'sword' && player.activeSwordElement === id
        });
      }
      return items;
    }},
  // ── Arrows: a single Plain Arrow entry (the bow's default ammo) + one slot per
  // elemental arrow. There's no separate "Bow" slot — firing plain arrows IS the
  // bow, so the always-present Plain Arrow stands in for it; bow level shows in the
  // damage badge. Each elemental arrow uses just its element symbol as its icon
  // (matching the swords ring) rather than a busy bow + element pair. ────────────
  { name: 'arrows', getItems: () => {
      // Empty until the player owns a bow — the ring renders nothing rather than
      // advertising ammunition for a weapon they've never seen (see hasBow).
      if (!player.hasBow) return [];
      const bowDmg = (player.bowLevel || 1) * 2 + 1;
      const items = [
        { type: 'bow_plain', icon: '➳', label: 'Plain Arrow',
          val: () => 'x' + ((player.arrows && player.arrows.plain) || 0),
          dmg: () => String(bowDmg),
          action: () => { player.weapon = 'bow'; player.activeArrowElement = null; },
          isActive: () => player.weapon === 'bow' && !player.activeArrowElement }
      ];
      const arrows = player.arrows || {};
      for (const id of Object.keys(arrows)) {
        if (id === 'plain') continue;
        const count = arrows[id] || 0;
        if (count <= 0) continue;
        const elem = SWORD_ELEMENTS[id];
        if (!elem) continue;
        items.push({
          type: 'bow_' + id,
          icon: elem.icon,
          iconImg: elem.iconImg, iconPrefix: '',
          label: elem.label + ' Arrow',
          val: () => 'x' + (player.arrows[id] || 0),
          dmg: () => `${bowDmg}+${elem.icon}1-4`,
          action: () => { player.weapon = 'bow'; player.activeArrowElement = id; },
          isActive: () => player.weapon === 'bow' && player.activeArrowElement === id
        });
      }
      return items;
    }},
  // ── Consumables: every consumable except arrows ─────────────────────────────
  // Like the potions, the Bomb is listed only while the hero has some, so an
  // empty bag never offers it (hm, 2026-12-01). The ring opens on a healing
  // potion until the player picks something else (indexForSelectionName).
  { name: 'consumables', getItems: () => {
      const items = [];
      if ((player.bombs || 0) > 0) {
        items.push({ type: 'bomb', icon: '💣', label: 'Bomb',
          val: () => 'x' + (player.bombs || 0),
          dmg: () => String(7 + (player.swordLevel || 1)),
          consumable: true,
          action: () => { player.weapon = 'bomb'; placePlayerBomb(); },
          isActive: () => player.weapon === 'bomb' });
      }
      if ((player.potions || 0) > 0) {
        items.push({ type: 'potion', icon: '🧪', label: regionPotionName('forest'),
          val: () => 'x' + (player.potions || 0),
          consumable: true,
          action: () => usePotion() });
      }
      // Region-specific Health Potions brewed by each region's Herbalist (heal Nd4).
      const rp = player.regionPotions || {};
      for (const rid of Object.keys(rp)) {
        if ((rp[rid] || 0) <= 0) continue;
        const elem = SWORD_ELEMENTS[rid];
        const N = (typeof regionNumberOf === 'function') ? regionNumberOf(rid) : 1;
        items.push({ type: 'rpotion_' + rid, icon: '🧪' + (elem ? elem.icon : ''),
          label: `${regionPotionName(rid)} (${N}d4)`,
          val: () => 'x' + (player.regionPotions[rid] || 0),
          consumable: true,
          action: () => useRegionPotion(rid) });
      }
      // Region Elixirs — drink for timed full immunity to that region's element.
      const ex = player.elixirs || {};
      for (const eid of Object.keys(ex)) {
        if ((ex[eid] || 0) <= 0) continue;
        const elem = SWORD_ELEMENTS[eid];
        items.push({ type: 'elixir_' + eid, icon: '⚗️' + (elem ? elem.icon : ''),
          label: `${elem ? elem.label : eid} Elixir`,
          val: () => 'x' + (player.elixirs[eid] || 0),
          consumable: true,
          action: () => useElixir(eid) });
      }
      return items;
    }},
  // ── Armor: base armor pad + each owned elemental armor ──────────────────────
  // The base entry just summarizes flat armor; the elemental entries are
  // equippable — picking one halves incoming damage of that element.
  { name: 'armor', getItems: () => {
      const items = [];
      if (player.armor && player.armor > 0) {
        items.push({ type: 'armor', icon: '🛡', label: 'Armor',
          val: () => '+' + (player.armor || 0),
          action: () => { setActiveArmorElement(null); },
          isActive: () => !player.activeArmorElement });
      } else {
        // Always offer an "unequip" slot so the player can drop their
        // elemental armor even without any flat armor points.
        items.push({ type: 'armor', icon: '🛡', label: 'No Armor',
          val: () => '—',
          action: () => { setActiveArmorElement(null); },
          isActive: () => !player.activeArmorElement });
      }
      for (const id of (player.armorElements || [])) {
        const elem = SWORD_ELEMENTS[id];
        if (!elem) continue;
        items.push({
          type: 'armor_' + id,
          icon: '🛡' + elem.icon,
          iconImg: elem.iconImg, iconPrefix: '🛡',
          label: elem.label + ' Armor',
          // Show the worn armor's upgrade level / physical defense / block %.
          val: () => {
            const lv  = armorUpgradeLevel(id);
            const ph  = elementalArmorPhys(id);
            const pct = elementalArmorBlockPct(id);
            const power = typeof elementalArmorAbility === 'function' ? elementalArmorAbility(id) : null;
            return `Lv${lv} +${ph} −${pct}%${power ? ` · ${power.label}` : ''}`;
          },
          action: () => { setActiveArmorElement(id); },
          isActive: () => player.activeArmorElement === id
        });
      }
      return items;
    }},
  // ── Menu: non-actionable launchers. Unlike gear these don't equip — each opens
  // its own panel and fires on Enter/click ONLY (navigating past one must not
  // trigger it), so they're flagged `launcher` and skipped by radialAutoPick.
  // Drop a settings or character launcher in here later with no other changes. ──
  // ── Abilities ────────────────────────────────────────────────────────────────
  // One shrine reward is left (Mana's Arcane Sight) and it is passive: listed but
  // not selectable, because an entry that equips nothing has to say so rather
  // than looking broken. The [F] key's active is supplied by worn Air armor and
  // appears through the `supplied` branch below (abilities.js).
  { name: 'abilities', getItems: () => {
      const owned = player.abilities || {};
      // Worn Air armor holds [F] for as long as it is worn (armorActiveAbility,
      // abilities.js). No shrine grants an active any more, so in practice the
      // list below is passives and the ring's one live entry is the supplied
      // one — but the "chosen" vs "currently firing" distinction is kept, since
      // player.equippedAbility survives on older saves.
      const armorAbility = () =>
        (typeof armorActiveAbility === 'function') ? armorActiveAbility() : null;
      const items = SHRINE_REWARDS.filter(r => r.kind === 'ability' && owned[r.key]).map(r => {
        const active = (typeof abilityIsActive === 'function') && abilityIsActive(r.key);
        return {
          type: 'ability_' + r.key,
          icon: r.icon,
          label: r.label,
          val: () => {
            if (!active) return 'Passive';
            const chosen = player.equippedAbility === r.key;
            if (armorAbility()) return chosen ? 'Chosen · armor holds [F]' : 'Choose';
            return chosen ? 'Equipped [F]' : 'Equip';
          },
          action: active ? (() => setEquippedAbility(r.key)) : null,
          isActive: () => active && player.equippedAbility === r.key,
        };
      });
      // Armor can supply an active the hero never earned from a shrine. Without
      // this the ring is empty while [F] visibly does something, which reads as
      // a broken button rather than as armor doing its job. Not selectable:
      // taking the armor off is what dismisses it (action null also keeps
      // radialAutoPick from firing on it while navigating past).
      const supplied = armorAbility();
      if (supplied && !owned[supplied]) {
        const icons = (typeof ABILITY_ICONS  !== 'undefined') ? ABILITY_ICONS  : {};
        const names = (typeof ABILITY_LABELS !== 'undefined') ? ABILITY_LABELS : {};
        items.unshift({
          type: 'ability_' + supplied,
          icon: icons[supplied] || '✦',
          label: names[supplied] || 'Armor Ability',
          val: () => 'From armor [F]',
          action: null,
          isActive: () => true,
        });
      }
      return items;
    }},
  { name: 'menu', getItems: () => {
      const kinds = PASSIVE_DROPS.reduce(
        (n, d) => n + ((player[d.key] || 0) > 0 ? 1 : 0), 0);
      return [
        // Character sheet — opens the stats page (3-D hero model + full readout).
        { type: 'stats', icon: '🧍', label: 'Character', launcher: true,
          val: () => 'Lv' + (player.level || 1),
          action: () => { if (typeof openStatsPage === 'function') openStatsPage(); } },
        { type: 'drops', icon: '🎒', label: 'Drops', launcher: true,
          val: () => kinds ? 'x' + kinds : '—',
          action: () => { if (typeof openDropLedger === 'function') openDropLedger(); } },
        // World map — zoomable atlas of how the overworld maps connect.
        { type: 'worldmap', icon: '🗺️', label: 'World Map', launcher: true,
          val: () => (typeof mapsVisited !== 'undefined') ? 'x' + mapsVisited : '—',
          action: () => { if (typeof openWorldMap === 'function') openWorldMap(); } },
        // ── Game menu ─────────────────────────────────────────────────────────
        // Save, Load, New Game and the admin God Mode grant all live behind this
        // one launcher now (see sysmenu.js) instead of taking four slots in the
        // ring. The bottom save row that used to duplicate them is gone on every
        // device, so this is the only in-game route to those commands.
        { type: 'sysmenu', icon: '💾', label: 'Game Menu', launcher: true,
          val: () => '—',
          action: () => { if (typeof openSysMenu === 'function') openSysMenu(); } },
        { type: 'fullscreen', icon: '⛶', label: 'Fullscreen', launcher: true,
          val: () => '—',
          action: () => {
            closeRadialMenu();   // the canvas resizes under it — don't leave the ring hanging
            if (typeof toggleFullscreen === 'function') toggleFullscreen();
          } },
        // The escape hatch if auto-detection picks the wrong scheme. Also on the
        // title screen; this is the only in-game route once the row is hidden.
        // Opens the Settings window (sysmenu.js): sound, display, and the
        // Controls section (scheme, handedness, key rebinding). It began as a
        // Controls window that replaced a pair of cycle-in-place buttons, and
        // grew to hold every per-device setting so there is one place to look.
        // Still shows the scheme, since this is where a wrong guess gets fixed.
        { type: 'settings', icon: '⚙️', label: 'Settings', launcher: true,
          val: () => (typeof uiModeLabel === 'function') ? uiModeLabel() : '—',
          action: () => {
            closeRadialMenu();
            if (typeof openSettingsWindow === 'function') openSettingsWindow();
          } },
      ];
    }},
];

// ─── Current ring helpers ──────────────────────────────────────────────────────
function radialCurrentRing()  { return RADIAL_RINGS[radialRingIndex]; }
function radialCurrentItems() { return radialCurrentRing().getItems(); }
function radialCurrentName()  { return radialCurrentRing().name; }

// ─── Selection memory ──────────────────────────────────────────────────────────
// Index into `items` of the ring's saved selection type. With nothing saved, or
// the saved item out of stock, the consumables ring falls back to its first
// healing potion and every other ring to index 0.
function indexForSelectionName(items, name) {
  const idx = items.findIndex(it => it.type === ringSelectionType[name]);
  if (idx >= 0) return idx;
  if (name === 'consumables') {
    const heal = items.findIndex(isHealingPotion);
    if (heal >= 0) return heal;
  }
  return 0;
}

// Healing potions are the default consumable everywhere one is picked for the
// player: the basic Health Potion and each Herbalist's regional potion.
function isHealingPotion(item) {
  return !!item && (item.type === 'potion' || item.type.startsWith('rpotion_'));
}

// The item the C key and the HUD [C] slot use: the player's last highlighted
// consumable while it is in stock, otherwise the first healing potion, otherwise
// whatever consumable is left. null when the bag holds no consumables at all.
function quickUseItem() {
  const chosen = radialFindItem(inventorySelectionType);
  if (chosen && chosen.consumable) return chosen;
  const ring = RADIAL_RINGS.find(r => r.name === 'consumables');
  const items = ring ? ring.getItems() : [];
  return items.find(isHealingPotion) || items[0] || null;
}
// Remember the highlighted item for its ring, and bind the C quick-use key when
// it's a consumable (so C keeps firing whatever consumable was last selected).
function rememberSelection(name, item) {
  if (!item) return;
  ringSelectionType[name] = item.type;
  if (item.consumable) inventorySelectionType = item.type;
}

// Find an item by type across all rings (used by the C key / HUD [C] slot).
function radialFindItem(type) {
  for (const ring of RADIAL_RINGS) {
    const it = ring.getItems().find(i => i.type === type);
    if (it) return it;
  }
  return null;
}

function toggleRadialMenu() {
  if (radialMenuOpen) { closeRadialMenu(); return; }
  radialMenuOpen = true;
  if (typeof sfx === 'function') sfx('uiOpen');
  radialMenuOpenTime = Date.now();
  // Reopen on the last-used ring; if it's since emptied, fall back to the first
  // ring that still has items so we never open on an empty ring.
  if (RADIAL_RINGS[radialRingIndex].getItems().length === 0) {
    for (let i = 0; i < RADIAL_RINGS.length; i++) {
      if (RADIAL_RINGS[i].getItems().length > 0) { radialRingIndex = i; break; }
    }
  }
  const items = RADIAL_RINGS[radialRingIndex].getItems();
  radialItemIndex = indexForSelectionName(items, RADIAL_RINGS[radialRingIndex].name);
  radialSpinToSelected(true);
  if (typeof clearAllKeys === 'function') clearAllKeys();
}

function closeRadialMenu() {
  if (!radialMenuOpen) return;
  radialMenuOpen = false;
  if (typeof sfx === 'function') sfx('uiClose');
  if (typeof clearAllKeys === 'function') clearAllKeys();
}

// ─── Keyboard navigation ──────────────────────────────────────────────────────
// Cycle to the next/previous non-empty ring (▲ = -1, ▼ = +1).
function radialNavRing(delta) {
  if (!radialMenuOpen) return;
  const N = RADIAL_RINGS.length;
  let idx = radialRingIndex;
  for (let i = 0; i < N; i++) {
    idx = ((idx + delta) % N + N) % N;
    if (RADIAL_RINGS[idx].getItems().length > 0) break;
  }
  radialRingIndex = idx;
  const items = RADIAL_RINGS[idx].getItems();
  radialItemIndex = indexForSelectionName(items, RADIAL_RINGS[idx].name);
  radialSpinToSelected(true);   // snap — switching rings shouldn't spin
  radialMenuOpenTime = Date.now();   // replay emerge animation for the new ring
  radialAutoPick();
}

function radialNavItem(delta) {
  if (!radialMenuOpen) return;
  const items = radialCurrentItems();
  const N = items.length;
  if (N === 0) return;
  radialItemIndex = ((radialItemIndex + delta) % N + N) % N;
  radialSpinToSelected(false);   // spin the new selection up to the top
  rememberSelection(radialCurrentName(), items[radialItemIndex]);
  radialAutoPick();
}

// Auto-equip the highlighted item so navigating it "picks" it without Enter.
// Consumables (potions) and world-affecting items (bombs) are excluded — they'd
// be used up just by scrolling past — so they stay merely selected and are fired
// only on an explicit Enter/click or the C key.
function radialAutoPick() {
  const item = radialCurrentItems()[radialItemIndex];
  if (item && item.action && !item.consumable && !item.launcher) {
    item.action();
    updateHUD();
  }
}

function radialActivateSelected() {
  if (!radialMenuOpen) return;
  const item = radialCurrentItems()[radialItemIndex];
  if (item && item.action) {
    item.action();
    updateHUD();
  }
}

// Called by the C key in the game loop. Returns ms of cooldown so the gameplay
// timer can throttle hold-to-spam (matches the old bomb behaviour).
function useSelectedInventoryItem() {
  // Resolve the C-bound consumable (see quickUseItem). With nothing to use, say
  // so instead of staying silent, throttled like a potion.
  const item = quickUseItem();
  if (!item) {
    if (typeof showMsg === 'function') showMsg('🎒 No potions or bombs to use.', 1200);
    return 600;
  }
  if (item.type === 'potion') {
    const before = player.potions;
    usePotion();
    return (before > player.potions) ? 600 : 0;
  }
  if (item.type === 'bomb') {
    player.weapon = 'bomb';
    placePlayerBomb();
    return 1200;
  }
  // Generic consumables (region potions / elixirs): fire the action and throttle
  // hold-to-spam like the basic potion does.
  if (item.consumable && item.action) {
    item.action();
    return 600;
  }
  return 0;
}

// Smooth emerge: 0 → 1 over 250 ms with a cubic ease-out.
function radialEase() {
  const t = Math.min(1, (Date.now() - radialMenuOpenTime) / 250);
  return 1 - Math.pow(1 - t, 3);
}

// Aim the spin so the currently-selected item rotates up to the top. Picks the
// rotation nearest the current angle so the ring always takes the short way
// round (and wraps smoothly from the last item back to the first). `snap` jumps
// there instantly — used on open / ring change so only item nav actually spins.
function radialSpinToSelected(snap) {
  const N = Math.max(1, radialCurrentItems().length);
  const step = (2 * Math.PI) / N;
  let target = -radialItemIndex * step;
  target += Math.round((radialSpinAngle - target) / (2 * Math.PI)) * (2 * Math.PI);
  radialSpinTarget = target;
  if (snap) radialSpinAngle = target;
}

// Compute slot positions for the active ring only.
function radialSlots() {
  if (!radialMenuOpen) return [];
  const ease = radialEase();
  const pcx = (player.renderX - camC + 0.5) * TILE_PX;
  const pcy = (player.renderY - camR + 0.5) * TILE_PX;
  const ring = radialCurrentRing();
  const items = ring.getItems();
  const r = radialRadius() * ease;
  const N = items.length;
  const slots = [];
  for (let i = 0; i < N; i++) {
    const angle = -Math.PI / 2 + (i / N) * Math.PI * 2 + radialSpinAngle;
    slots.push({
      x: pcx + Math.cos(angle) * r,
      y: pcy + Math.sin(angle) * r,
      radius: RADIAL_SLOT_R * ease,
      item: items[i],
      ring: ring.name,
      index: i,
      selected: i === radialItemIndex
    });
  }
  return slots;
}

function radialHoveredSlot() {
  if (!radialMenuOpen) return null;
  for (const slot of radialSlots()) {
    const dx = radialMouse.x - slot.x, dy = radialMouse.y - slot.y;
    if (dx * dx + dy * dy <= slot.radius * slot.radius) return slot;
  }
  return null;
}

// ─── Ghost clicks ───────────────────────────────────────────────────────────
// A touchscreen fires a compatibility mousemove/click a beat after a quick tap.
// That tap has already been dealt with — either by radialTouchAt, or by the
// canvas tap that opened this menu in the first place — so the click is a
// duplicate, and it lands wherever the finger was: empty ring space, which
// radialOnClick reads as "close". That's why a *quick* tap on the hero looked
// like the menu flashed open and shut while a slow press worked: browsers only
// synthesise the click for a quick tap. Anything within GHOST_MS of real touch
// activity on the canvas is ignored.
let lastCanvasTouchMs = -1e9;
const GHOST_MS = 700;
const noteCanvasTouch = () => { lastCanvasTouchMs = Date.now(); };
canvas.addEventListener('touchstart', noteCanvasTouch, { passive: true });
canvas.addEventListener('touchend',   noteCanvasTouch, { passive: true });
function radialFromGhostTouch() { return Date.now() - lastCanvasTouchMs < GHOST_MS; }

// Mouse listeners — track position and resolve clicks to slot actions.
function radialOnMouseMove(e) {
  if (!radialMenuOpen || radialFromGhostTouch()) return;
  const rect = canvas.getBoundingClientRect();
  radialMouse.x = e.clientX - rect.left;
  radialMouse.y = e.clientY - rect.top;
}

function radialOnClick(e) {
  if (!radialMenuOpen || radialFromGhostTouch()) return;
  const rect = canvas.getBoundingClientRect();
  radialMouse.x = e.clientX - rect.left;
  radialMouse.y = e.clientY - rect.top;
  const slot = radialHoveredSlot();
  if (slot) {
    radialItemIndex = slot.index;   // sync keyboard selection to mouse
    radialSpinToSelected(false);    // spin the clicked item up to the selector
    rememberSelection(radialCurrentName(), slot.item);
    if (slot.item.action) { slot.item.action(); updateHUD(); }
  } else {
    closeRadialMenu();
  }
}

canvas.addEventListener('mousemove', radialOnMouseMove);
canvas.addEventListener('click',     radialOnClick);

// Touch resolution for the radial menu. The canvas movement handler (main.js)
// preventDefaults touchstart, which suppresses the synthetic click, so touch is
// routed here directly. Tap a slot to select+use it; tap the ▲/▼ zone above/below
// the centre to change rings; tap well outside the ring to close.
function radialTouchAt(clientX, clientY) {
  if (!radialMenuOpen) return;
  const rect = canvas.getBoundingClientRect();
  const x = clientX - rect.left, y = clientY - rect.top;
  radialMouse.x = x; radialMouse.y = y;
  const slot = radialHoveredSlot();
  if (slot) {
    radialItemIndex = slot.index;         // sync keyboard selection to the tap
    radialSpinToSelected(false);          // spin the tapped item up to the caret
    rememberSelection(radialCurrentName(), slot.item);
    if (slot.item.action) { slot.item.action(); updateHUD(); }
    return;
  }
  const pcx = (player.renderX - camC + 0.5) * TILE_PX;
  const pcy = (player.renderY - camR + 0.5) * TILE_PX;
  // Centre chevron zones (match the ▲/▼ drawn at pcy∓~33) → prev / next ring.
  if (Math.abs(x - pcx) < 44) {
    if (y > pcy - 60 && y < pcy - 12) { radialNavRing(-1); return; }
    if (y > pcy + 12 && y < pcy + 60) { radialNavRing( 1); return; }
  }
  // Tap outside the ring closes; taps near the centre are ignored so you don't
  // dismiss the menu by fumbling between the chevrons.
  if (Math.hypot(x - pcx, y - pcy) > radialRadius() + 50) {
    closeRadialMenu();
  }
}

// ─── Inline-image chip text ─────────────────────────────────────────────────
// Stat chips (the val / dmg badges under each slot) embed an element's symbol,
// e.g. "⚔1-3+🪨1-4" or "Lv3 +6 −70%". For Earth that symbol is a custom image, so
// these helpers substitute the rock image for the 🪨 emoji. Elements without an
// iconImg fall back to plain centred text. ctx.font / fillStyle / textBaseline
// are assumed already set by the caller.
function radialChipUsesImg(text, img) {
  return !!(img && img.complete && img.naturalWidth > 0 && text.indexOf('🪨') >= 0);
}
function radialChipFontPx(ctx) {
  const m = /(\d+)px/.exec(ctx.font);
  return m ? +m[1] : 12;
}
function radialChipWidth(ctx, text, img) {
  if (!radialChipUsesImg(text, img)) return ctx.measureText(text).width;
  const parts = text.split('🪨');
  let w = (parts.length - 1) * radialChipFontPx(ctx);   // one image per 🪨
  for (const p of parts) w += ctx.measureText(p).width;
  return w;
}
function radialDrawChip(ctx, text, cx, cy, img) {
  if (!radialChipUsesImg(text, img)) { ctx.fillText(text, cx, cy); return; }
  const fontPx = radialChipFontPx(ctx);
  const parts = text.split('🪨');
  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  let x = cx - radialChipWidth(ctx, text, img) / 2;
  for (let i = 0; i < parts.length; i++) {
    if (parts[i]) { ctx.fillText(parts[i], x, cy); x += ctx.measureText(parts[i]).width; }
    if (i < parts.length - 1) { ctx.drawImage(img, x, cy - fontPx / 2, fontPx, fontPx); x += fontPx; }
  }
  ctx.textAlign = prevAlign;
}

// ─── Renderer ─────────────────────────────────────────────────────────────────
function drawRadialMenu() {
  if (!radialMenuOpen) return;
  const ease = radialEase();
  const pcx = (player.renderX - camC + 0.5) * TILE_PX;
  const pcy = (player.renderY - camR + 0.5) * TILE_PX;
  const ring = radialCurrentRing();

  // Ease the live rotation toward its target so the ring visibly spins the
  // selected item up to the top rather than the highlight jumping between slots.
  radialSpinAngle += (radialSpinTarget - radialSpinAngle) * 0.25;
  if (Math.abs(radialSpinTarget - radialSpinAngle) < 0.0005) radialSpinAngle = radialSpinTarget;

  ctx.save();

  // Dim the world
  ctx.fillStyle = `rgba(0, 0, 0, ${0.45 * ease})`;
  ctx.fillRect(0, 0, PW, PH);

  // Single dashed guide for the active ring
  ctx.strokeStyle = `rgba(255, 220, 120, ${0.35 * ease})`;
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.arc(pcx, pcy, radialRadius() * ease, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  const hovered = radialHoveredSlot();
  const slots = radialSlots();

  for (const slot of slots) {
    const isHover    = hovered === slot;
    const isSelected = slot.selected;
    // Each weapon item declares its own "active" predicate so we can distinguish
    // base-sword vs Fire-sword, bow vs arrow type, equipped bomb, etc.
    const activeWeapon = typeof slot.item.isActive === 'function'
      ? slot.item.isActive()
      : false;

    // Selection / hover glow
    if (isSelected || isHover) {
      const g = ctx.createRadialGradient(slot.x, slot.y, 0, slot.x, slot.y, slot.radius * 2.4);
      g.addColorStop(0, 'rgba(255, 220, 120, 0.65)');
      g.addColorStop(1, 'rgba(255, 220, 120, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(slot.x - slot.radius * 2.4, slot.y - slot.radius * 2.4,
                   slot.radius * 4.8, slot.radius * 4.8);
    }

    // Slot disk
    ctx.fillStyle = activeWeapon ? '#3a5a2a'
                   : isSelected   ? '#2a4a2a'
                   : isHover      ? '#1c321c'
                                  : '#0e1a0e';
    ctx.beginPath();
    ctx.arc(slot.x, slot.y, slot.radius, 0, Math.PI * 2);
    ctx.fill();
    // Border
    ctx.strokeStyle = activeWeapon ? '#a0ff66'
                     : isSelected   ? '#ffd070'
                     : isHover      ? '#cca050'
                                    : '#4a6a4a';
    ctx.lineWidth = (isSelected || activeWeapon) ? 3 : 2;
    ctx.stroke();

    // Icon
    ctx.fillStyle = '#fff';
    const iconSz = Math.round(slot.radius * 1.05);
    ctx.font = `${iconSz}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const img = slot.item.iconImg;
    if (img && img.complete && img.naturalWidth > 0) {
      // Custom image symbol (Earth's stone). Optional emoji prefix (🏹/🛡) sits
      // to the left, with the image to its right; otherwise the image is centred.
      const prefix = slot.item.iconPrefix || '';
      if (prefix) {
        ctx.fillText(prefix, slot.x - iconSz * 0.34, slot.y);
        const s = iconSz * 0.9;
        ctx.drawImage(img, slot.x + iconSz * 0.04, slot.y - s / 2, s, s);
      } else {
        ctx.drawImage(img, slot.x - iconSz / 2, slot.y - iconSz / 2, iconSz, iconSz);
      }
    } else {
      ctx.fillText(slot.item.icon, slot.x, slot.y);
    }

    // Value + damage sub-text show only for the selected (top) item, so the
    // rest of the ring stays uncluttered icons.
    const v = isSelected ? slot.item.val() : null;
    if (v) {
      ctx.font = 'bold 12px monospace';
      const w = Math.ceil(radialChipWidth(ctx, v, slot.item.iconImg)) + 10;
      const bx = slot.x, by = slot.y + slot.radius + 12;
      ctx.fillStyle = '#0a1a0a';
      ctx.fillRect(bx - w / 2, by - 8, w, 16);
      ctx.strokeStyle = '#4a6a4a';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx - w / 2, by - 8, w, 16);
      ctx.fillStyle = '#ffcc44';
      radialDrawChip(ctx, v, bx, by, slot.item.iconImg);
    }
    // Damage badge (only for the selected item, and only if it deals damage)
    if (isSelected && typeof slot.item.dmg === 'function') {
      const d = slot.item.dmg();
      if (d) {
        ctx.font = 'bold 11px monospace';
        const label = '⚔' + d;
        const w = Math.ceil(radialChipWidth(ctx, label, slot.item.iconImg)) + 10;
        const bx = slot.x, by = slot.y + slot.radius + 30;
        ctx.fillStyle = '#2a0a0a';
        ctx.fillRect(bx - w / 2, by - 8, w, 16);
        ctx.strokeStyle = '#6a2a2a';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx - w / 2, by - 8, w, 16);
        ctx.fillStyle = '#ff7a7a';
        radialDrawChip(ctx, label, bx, by, slot.item.iconImg);
      }
    }
  }

  // Fixed selector caret — a small marker pinned at the top that the ring spins
  // its selected item up into, signalling where the "selection" actually sits.
  if (ease > 0.2) {
    const tipY = pcy - radialRadius() * ease - RADIAL_SLOT_R * ease - 4;
    ctx.fillStyle = `rgba(255, 220, 120, ${0.9 * ease})`;
    ctx.beginPath();
    ctx.moveTo(pcx, tipY + 9);
    ctx.lineTo(pcx - 7, tipY);
    ctx.lineTo(pcx + 7, tipY);
    ctx.closePath();
    ctx.fill();
  }

  // ── Center: ring name + chevrons + selected-item label ────────────────────
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Up chevron
  ctx.font = 'bold 14px monospace';
  ctx.fillStyle = 'rgba(255,220,120,0.85)';
  ctx.fillText('▲', pcx, pcy - 32);

  // Ring name (e.g. "SWORDS")
  ctx.font = 'bold 13px monospace';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#000';
  ctx.strokeText(ring.name.toUpperCase(), pcx, pcy - 14);
  ctx.fillStyle = '#ffd070';
  ctx.fillText(ring.name.toUpperCase(), pcx, pcy - 14);

  // Ring index (1/5)
  ctx.font = '10px monospace';
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillText(`${radialRingIndex + 1}/${RADIAL_RINGS.length}`, pcx, pcy);

  // Selected item label
  const selItem = radialCurrentItems()[radialItemIndex];
  if (selItem) {
    ctx.font = 'bold 12px monospace';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 3;
    ctx.strokeText(selItem.label, pcx, pcy + 16);
    ctx.fillStyle = '#fff';
    ctx.fillText(selItem.label, pcx, pcy + 16);
  }

  // Down chevron
  ctx.font = 'bold 14px monospace';
  ctx.fillStyle = 'rgba(255,220,120,0.85)';
  ctx.fillText('▼', pcx, pcy + 34);

  // Bottom-of-screen hint
  ctx.font = '11px monospace';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.textAlign = 'center';
  ctx.fillText('▲▼/tap ring   ◀▶ item   tap/Enter use   outside/V closes', PW / 2, PH - 24);

  ctx.restore();
}

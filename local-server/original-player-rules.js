// Generated from frozen c63ca7736e3fef0f9b57ab8ec9ba9d021acc17ed. Run tools/as3-native-port/export-player-rules.mjs; do not edit.

// vendor/backyard-monsters-refitted/server/src/services/base/updateResources.ts
var RESOURCE_KEYS = ["r1", "r2", "r3", "r4"];

// vendor/backyard-monsters-refitted/server/src/controllers/base/save/handlers/defenderLootHandler.ts
var MAX_LOOT_PER_RESOURCE = 1e7;
var defenderLootHandler = (reported, save, resourceType = "resources" /* RESOURCES */) => {
  const resources = save[resourceType] ?? {};
  for (const key of RESOURCE_KEYS) {
    const delta = Number(reported[key]);
    if (!Number.isFinite(delta) || delta >= 0) continue;
    const loss = Math.min(-delta, MAX_LOOT_PER_RESOURCE);
    const rawStored = Number(resources[key]);
    const stored = Number.isFinite(rawStored) ? rawStored : 0;
    resources[key] = Math.max(0, stored - loss);
  }
  save[resourceType] = resources;
};

// vendor/backyard-monsters-refitted/server/src/controllers/base/save/handlers/buildingDataHandler.ts
var buildingDataHandler = (buildingData, save) => {
  if (!buildingData) return;
  const savedBuildingData = save.buildingdata || {};
  const result = {};
  for (const [key, building] of Object.entries(savedBuildingData)) {
    const submitted = buildingData[key];
    switch (building.t) {
      case 24 /* TRAP */:
      case 117 /* HEAVY_TRAP */:
        if (submitted) result[key] = building;
        break;
      case 22 /* MONSTER_BUNKER */:
        result[key] = submitted ? updateBunkerMonsters(building, submitted.m) : building;
        break;
      default:
        result[key] = building;
    }
  }
  save["buildingdata" /* BUILDINGDATA */] = result;
};
var updateBunkerMonsters = (bunker, survivors = {}) => {
  const m = {};
  for (const [creature, count] of Object.entries(bunker.m ?? {})) {
    const remaining = Math.min(count, survivors[creature] ?? 0);
    if (remaining > 0) m[creature] = remaining;
  }
  return { ...bunker, m };
};

// vendor/backyard-monsters-refitted/server/src/controllers/base/save/handlers/championHandler.ts
var championHandler = (reported, save) => {
  const { champion } = save;
  const champions = champion.map((champion2) => {
    const match = reported.find(({ t }) => t === champion2.t);
    if (!match) return champion2;
    return { ...champion2, hp: Math.min(champion2.hp, match.hp) };
  });
  save.champion = champions;
};

// vendor/backyard-monsters-refitted/server/src/services/base/advanceBuildingTimers.ts
var MAX_ELAPSED_SECONDS = 60 * 60 * 24 * 30;
var advanceBuildingTimers = (buildingData, healthData, elapsed) => {
  const seconds = Math.min(Math.max(Math.floor(elapsed), 0), MAX_ELAPSED_SECONDS);
  const result = {};
  for (const [key, stored] of Object.entries(buildingData)) {
    const building = { ...stored };
    result[key] = building;
    if (seconds === 0 || isCountdownPaused(building, healthData)) continue;
    if (building.cU) {
      building.cU -= seconds;
      if (building.cU <= 0) {
        delete building.cU;
        building.l = (building.l || 1) + 1;
      }
    } else if (building.cB) {
      building.cB -= seconds;
      if (building.cB <= 0) {
        delete building.cB;
        if (building.prefab) building.l = building.prefab;
        delete building.prefab;
      }
    } else if (building.cF) {
      building.cF -= seconds;
      if (building.cF <= 0) {
        delete building.cF;
        building.fort = (building.fort ?? 0) + 1;
      }
    }
  }
  return result;
};
var isCountdownPaused = (building, healthData) => Boolean(building.rE) || building.hp != null || healthData != null && String(building.id) in healthData;

// local-player:local-player-clock
var now = 0;
var setPlayerRuleTime = (value) => {
  now = value;
};
var getCurrentDateTime = () => now;

// vendor/backyard-monsters-refitted/server/src/services/base/isAttackActive.ts
var ATTACK_TIMEOUT = 7 * 60;
var isAttackActive = (save) => {
  if (save.attackid === 0) return false;
  const lastAttack = save.attacks.at(-1);
  if (!lastAttack) return false;
  return getCurrentDateTime() - lastAttack.starttime < ATTACK_TIMEOUT;
};

// local-player:local-player-persistence
var postgres = { em: { persist() {
} } };

// vendor/backyard-monsters-refitted/server/src/services/maproom/v2/damageProtection.ts
var damageProtection = async (save, mode) => {
  let { type, damage, attacks } = save;
  let protection = save.protected;
  const currentTime = getCurrentDateTime();
  const thirtySixHours = 36 * 60 * 60;
  const eightHours = 8 * 60 * 60;
  const oneHour = 3600;
  const thirtySixHoursAgo = currentTime - thirtySixHours;
  const eightHoursAgo = currentTime - eightHours;
  const oneHourAgo = currentTime - oneHour;
  let persist = false;
  const setProtection = (duration) => {
    protection = currentTime + duration;
    persist = true;
  };
  if (mode === "attack" /* ATTACK */ || mode === "iattack" /* IATTACK */ || mode === "wmattack" /* WMATTACK */ || mode === "iwmattack" /* IWMATTACK */) {
    protection = 0;
    persist = true;
  } else {
    switch (type) {
      case "main" /* MAIN */:
        const attacksInLastHour = attacks.filter(
          (attack) => attack.starttime > oneHourAgo
        );
        const attacksInLast36Hours = attacks.filter(
          (attack) => attack.starttime > thirtySixHoursAgo
        );
        const isProtected = protection > 0 && protection > currentTime;
        if (!isProtected) {
          if (protection > 0 && protection <= currentTime) {
            protection = 0;
            persist = true;
          }
          if (attacksInLastHour.length >= 4) setProtection(oneHour);
          if (damage >= 50 && attacksInLast36Hours.length !== 0) {
            setProtection(thirtySixHours);
          }
        }
        break;
      case "outpost" /* OUTPOST */:
        const attacksInLast8Hours = attacks.filter(
          (attack) => attack.starttime > eightHoursAgo
        );
        const isOutpostProtected = protection > 0 && protection > currentTime;
        if (!isOutpostProtected) {
          if (protection > 0 && protection <= currentTime) {
            protection = 0;
            persist = true;
          }
          if (damage >= 25 && attacksInLast8Hours.length !== 0) {
            setProtection(eightHours);
          }
        }
        break;
      case "inferno" /* INFERNO */:
        const infernoAttacksInLastHour = attacks.filter(
          (attack) => attack.starttime > oneHourAgo
        );
        const infernoAttacksInLast36Hours = attacks.filter(
          (attack) => attack.starttime > thirtySixHoursAgo
        );
        const isInfernoProtected = protection > 0 && protection > currentTime;
        if (!isInfernoProtected) {
          if (protection > 0 && protection <= currentTime) {
            protection = 0;
            persist = true;
          }
          if (infernoAttacksInLastHour.length >= 4) setProtection(oneHour);
          if (damage >= 50 && infernoAttacksInLast36Hours.length !== 0) {
            setProtection(thirtySixHours);
          }
        }
        break;
      default:
        throw new Error(`Unknown base type for damage protection: ${type}`);
    }
  }
  if (persist) {
    save.protected = protection;
    postgres.em.persist(save);
  }
  return persist;
};

// vendor/backyard-monsters-refitted/server/src/enums/MapRoom.ts
var AttackPermission = /* @__PURE__ */ ((AttackPermission2) => {
  AttackPermission2[AttackPermission2["ATTACKABLE"] = 1] = "ATTACKABLE";
  AttackPermission2[AttackPermission2["HIGHER_LEVEL"] = 2] = "HIGHER_LEVEL";
  AttackPermission2[AttackPermission2["LEVEL_RESTRICTION"] = 3] = "LEVEL_RESTRICTION";
  AttackPermission2[AttackPermission2["VENGEANCE_MODE"] = 4] = "VENGEANCE_MODE";
  AttackPermission2[AttackPermission2["DAMAGE_PROTECTION"] = 5] = "DAMAGE_PROTECTION";
  AttackPermission2[AttackPermission2["SPECIAL_PROTECTION"] = 6] = "SPECIAL_PROTECTION";
  AttackPermission2[AttackPermission2["UNDER_ATTACK"] = 7] = "UNDER_ATTACK";
  AttackPermission2[AttackPermission2["TRUCE_ACTIVE"] = 9] = "TRUCE_ACTIVE";
  return AttackPermission2;
})(AttackPermission || {});

// vendor/backyard-monsters-refitted/server/src/config/NeighbourConfig.ts
var NEIGHBOUR_LEVEL_RANGE = 10;
var NEIGHBOUR_DROP_LEVEL_RANGE = NEIGHBOUR_LEVEL_RANGE + 3;
var ATTACK_LEVEL_GAP = 7;
var WORLD_ATTACK_LEVEL_GAP = 11;
var ATTACK_LEVEL_EXEMPT_FROM = 40;
var DAILY_ATTACK_LIMIT = 10;
var ATTACK_LIMIT_EXCLUSION_DAYS = 14;

// vendor/backyard-monsters-refitted/server/src/services/maproom/attackPermission.ts
var levelGapFor = (mapversion) => {
  const isWorldMap = mapversion === 2 /* V2 */ || mapversion === 3 /* V3 */;
  return isWorldMap ? WORLD_ATTACK_LEVEL_GAP : ATTACK_LEVEL_GAP;
};
var levelPermission = ({ attackerLevel, defenderLevel, retaliations, levelGap = ATTACK_LEVEL_GAP }) => {
  const bothExempt = attackerLevel >= ATTACK_LEVEL_EXEMPT_FROM && defenderLevel >= ATTACK_LEVEL_EXEMPT_FROM;
  if (bothExempt) return 1 /* ATTACKABLE */;
  const isDefenderTooLow = attackerLevel - defenderLevel > levelGap;
  const isDefenderFarAbove = defenderLevel - attackerLevel > levelGap;
  if (isDefenderTooLow) {
    return retaliations > 0 ? 4 /* VENGEANCE_MODE */ : 3 /* LEVEL_RESTRICTION */;
  }
  if (isDefenderFarAbove) return 2 /* HIGHER_LEVEL */;
  return 1 /* ATTACKABLE */;
};
export {
  ATTACK_LIMIT_EXCLUSION_DAYS,
  ATTACK_TIMEOUT,
  AttackPermission,
  DAILY_ATTACK_LIMIT,
  NEIGHBOUR_DROP_LEVEL_RANGE,
  advanceBuildingTimers,
  buildingDataHandler,
  championHandler,
  damageProtection,
  defenderLootHandler,
  isAttackActive,
  levelGapFor,
  levelPermission,
  setPlayerRuleTime
};

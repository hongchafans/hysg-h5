import {ARCHER_EFFECT_ARROW,ARCHER_EFFECT_IMPACTS} from '../render/archer-effect-data';
import {CATAPULT_ASSEMBLY,CATAPULT_IMPACT_ART} from '../render/catapult-effect-art';
import {ROCKET_FLAME_ART,ROCKET_GROUND_FLAME_ART} from '../render/rocket-flame';
import {BUILDING_DESTRUCTION_ART} from '../render/building-destruction-effects';
import {DAMAGE_SMOKE_ART} from '../render/building-damage-smoke';

export const ARCHER_IMAGES = [
  ARCHER_EFFECT_ARROW.url, ARCHER_EFFECT_IMPACTS.first.url, ARCHER_EFFECT_IMPACTS.second.url
] as const;
export const CATAPULT_IMAGES = [CATAPULT_ASSEMBLY.ball, CATAPULT_IMPACT_ART.url] as const;
export const FLAME_IMAGES = [
  ROCKET_FLAME_ART.url, ROCKET_GROUND_FLAME_ART.url, ROCKET_GROUND_FLAME_ART.trailArt.url
] as const;
export const DAMAGE_IMAGES = [BUILDING_DESTRUCTION_ART.url, DAMAGE_SMOKE_ART.url] as const;

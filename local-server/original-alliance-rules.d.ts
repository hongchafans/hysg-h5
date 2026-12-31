import type {calculateBaseLevel,calculateEmpirePoints} from '../src/core/experience';
export function createOriginalAllianceRules(deps:Record<string,unknown>&{
  calculateBaseLevel:typeof calculateBaseLevel;
  calculateEmpirePoints:typeof calculateEmpirePoints;
}): {
  models:Record<string,any>;controllers:Record<string,(ctx:any)=>Promise<void>>;
  UniqueConstraintViolationException:any;[key:string]:any;
};

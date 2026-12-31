import {retireCoreTowers, mergeCoreTraps} from './content-profile';
import {mergeGovernorOffice} from './governor-save';
import {removeUnapprovedBuildings} from './buildings';

// Only mutate an isolated draft. Translate obsolete identities before filtering.
export function migrateCityContent(home:Record<string,any>) {
  const retired = retireCoreTowers(home);
  const traps = mergeCoreTraps(home);
  const offices = mergeGovernorOffice(home);
  const unapproved = removeUnapprovedBuildings(home);
  // First-level buildings in the original save omit l. Resource fields kept
  // their uncollected stock on the building itself. Never re-import it on sync.
  const defaults:string[]=[];
  for(const [key,b] of Object.entries<Record<string,any>>(home.buildingdata??{})){
    if(b.l===undefined){b.l=1;defaults.push(key);}
    if(b.t>=1&&b.t<=4&&Number.isSafeInteger(b.st)&&b.st>=0&&Number.isFinite(home.savetime)&&!home.production?.[key]){
      home.production??={};
      home.production[key]={time:home.savetime,count:b.st};
      defaults.push(key);
    }
  }
  return {retired, traps, offices, unapproved, defaults};
}

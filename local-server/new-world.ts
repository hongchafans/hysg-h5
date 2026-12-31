import {BUILDING as B, RESOURCE_IDS, troopId} from '../src/core/ids';
import {PLAYER_VERSION} from '../src/core/save';
type OfflineData={modelDefaults:Record<string,unknown>;defaultSave:Record<string,unknown>};

/** Initial layout for a new local city. Existing worlds load their stored state. */
export function initialHome(data:OfflineData,now:number) {
  const buildings: Record<string, unknown> = {};
  const specification = [
    [0,B.headquarters,3,-95,-80],
    [1,B.lumber,3,185,-145], [2,B.quarry,3,185,-35], [3,B.iron,3,185,75], [4,B.grain,3,185,185],
    [5,B.warehouse,3,70,-170], [7,B.transport,1,-365,95], [8,B.barracks,2,-365,-160],
    [9,B.recruitment,2,-205,-180], [10,B.academy,2,-65,-245], [11,B.training,2,80,-295],
    [13,B.catapult,2,45,105], [14,B.archer,2,-95,145]
  ];
  specification.forEach(([id,t,l,X,Y])=>{ buildings[id]={id,t,l,X,Y}; });
  const resources=Object.fromEntries([
    ...RESOURCE_IDS.map(id=>[id,20000]),
    ...RESOURCE_IDS.map(id=>[id+'max',40000])
  ]);
  const light=troopId(1),shield=troopId(2);
  const save:Record<string,any> = {...structuredClone(data.modelDefaults), ...structuredClone(data.defaultSave),
    baseid:'0',homebaseid:0,id:0,basesaveid:0,type:'main',userid:1234567,saveuserid:1234567,
    name:'城主',basename:'城主',createtime:now,savetime:now,
    protected:0,baseseed:4520,tutorialstage:200,mapversion:1,worldid:'0',
    // Starting score and building value correspond to the prebuilt city.
    points:'10000',basevalue:'87656',buildingdata:buildings,
    resources,
    lockerdata:{[light]:{t:2},[shield]:{t:2}},academy:{[light]:{level:1},[shield]:{level:1}},monsters:{[light]:8,[shield]:3},
    storedata:{},inventory:{},quests:{},stats:{updateid:1048,other:{}},champion:[],siege:{},
  };
  return JSON.stringify({version:PLAYER_VERSION, revision:0, home:save, npcSaves:{}});
}

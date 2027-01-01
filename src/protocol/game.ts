import type {CityOrder} from './city-order';
import type {Selection} from '../battle/army';
import type {Point} from '../battle/contact';
import type {Wave} from '../battle/deploy';
import type {Scenario} from '../battle/raid';
import type {BattleRoster} from '../battle/roster';

type Id=number|string;
type Drop={army:Selection;point:Point};
export type Neighbour={baseid:Id;username:string;level:number;destroyed:number;blocked?:string};
type Settlement={expired:true}|{expired?:false;result:'victory'|'defeat'|'timeout'|'retreat';
  alive:number;steps:number;damage:number;loot:Record<string,number>};
type Report={attacker_username:string;defender_username:string;attackreport?:{damage:number};loot?:Record<string,number>};
type Friend={user_id?:Id;username?:string;pic_square?:string;level?:number;first_name?:string;last_name?:string;friend?:number};
export type Contacts={friends?:Friend[];targets?:Record<string,Friend>};
export type AllianceAction='createalliance'|'editalliance'|'requestjoin'|'inviteuser'|
  'changeinvitestatus'|'deletemessages'|'promotemember'|'kickmember'|'leavealliance';
export type AllianceOrder={action:AllianceAction}&Record<string,unknown>;
type Route<Body,Result>={body:Body;result:Result};
type API={
  'city/order':Route<CityOrder,{level:number;now:number}>;
  'city/scout':Route<{baseid:Id},{buildings:Scenario['buildings'];blocked?:string;roster?:BattleRoster}>;
  'city/march':Route<Drop&{baseid:Id;roster?:BattleRoster},{id:Id}>;
  'city/drop':Route<Drop&{id:Id;tick:number},{wave:Wave}>;
  'city/settle':Route<{id:Id;retreat?:number},Settlement>;
  'bm/neighbours/get':Route<void,{bases:Neighbour[]}>;
  'friends':Route<void,Contacts>;
  'attacklogs':Route<void,{attackLogs:Report[]}>;
  'alliance/roster':Route<void,Record<string,unknown>>;
  'alliance/manage':Route<AllianceOrder,Record<string,unknown>>;
};
export type Endpoint=keyof API;
export type Payload<K extends Endpoint>=API[K]['body'];
export type Result<K extends Endpoint>=API[K]['result'];
export type RequestArgs<K extends Endpoint>=Payload<K> extends void?[]:[body:Payload<K>];

// Also used by the local HTTP allowlist. Exhaustive by construction.
export const routes={
  'city/order':'write','city/scout':'read','city/march':'write','city/drop':'write','city/settle':'write',
  'bm/neighbours/get':'read','friends':'read','attacklogs':'read',
  'alliance/roster':'read','alliance/manage':'write',
} as const satisfies Record<Endpoint,'read'|'write'>;
export function isEndpoint(path:string):path is Endpoint {return Object.hasOwn(routes,path);}

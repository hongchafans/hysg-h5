import type {TrainingState} from './level-values';

export type Site={id?:number|string;t:number;l:number;X:number;Y:number;hp?:number|null};
export type Construction={site:string;start:number;end:number;type:number;level:number;X:number;Y:number};
export type CityLayout={
  buildingdata:Record<string,Site>;
  buildinghealthdata?:Record<string,number>;
  construction?:Construction[];
  layoutRevision?:number;
};
export type ArmyHome=CityLayout&TrainingState&{monsters:Record<string,number>};
export type CityHome=ArmyHome&{
  resources:Record<string,number>;
  name?:string;credits?:number;pic_square?:string;
  points?:number|string;basevalue?:number|string;
};

// Mark changes to the scene only. Stock, training and menu changes do not
// rebuild buildings or reset their animation clocks. Older cities start at 0.
export function markLayoutChanged(home:{layoutRevision?:number}){
  home.layoutRevision=(home.layoutRevision??0)+1;
}

function record(value:unknown):value is Record<string,unknown>{
  return !!value&&typeof value==='object'&&!Array.isArray(value);
}

export function assertCityLayout<T extends Record<string,unknown>>(home:T):asserts home is T&CityHome{
  if(!record(home.buildingdata)||!record(home.monsters)||!record(home.resources)||
    (home.buildinghealthdata!=null&&!record(home.buildinghealthdata))||
    (home.layoutRevision!=null&&(!Number.isSafeInteger(home.layoutRevision)||Number(home.layoutRevision)<0))||
    (home.construction!=null&&!Array.isArray(home.construction)))throw Error('城池布局数据无效');
  for(const b of Object.values(home.buildingdata)){
    if(!record(b)||(b.id!=null&&typeof b.id!=='string'&&!Number.isSafeInteger(b.id))||!Number.isFinite(b.X)||!Number.isFinite(b.Y)||
      !Number.isInteger(b.t)||!Number.isInteger(b.l))throw Error('建筑数据无效');
  }
  if(Array.isArray(home.construction))for(const job of home.construction){
    if(!record(job)||typeof job.site!=='string'||!Number.isInteger(job.type)||!Number.isInteger(job.level)||
        !Number.isFinite(job.X)||!Number.isFinite(job.Y)||!Number.isFinite(job.end))throw Error('建造队列数据无效');
  }
}

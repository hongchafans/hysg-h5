import {RESOURCE_IDS,type ResourceId} from './core/ids';

/** Names only. Keep original identifiers, values, image references and logic. */
export const SANGUO_BUILDING_NAMES:Readonly<Record<number,string>>={14:'主城',1:'伐木场',2:'采石场',3:'铁矿场',4:'粮草场',6:'仓库',7:'宝箱',15:'兵营',13:'招兵场',8:'兵法学院',26:'训练场',5:'运兵车',21:'弓箭塔',20:'抛石塔',25:'强弩楼',23:'火箭楼',22:'警卫营',17:'城墙',24:'陷阱',19:'演武场',51:'祭神台',119:'都督府'};
export const SANGUO_TROOP_NAMES:Readonly<Record<string,string>>={C1:'轻步兵',C2:'藤甲兵',C3:'近卫兵',C4:'长刀兵',C5:'攻城冲车',C6:'轻甲兵',C7:'重戟兵',C8:'剑兵',C9:'侍卫长',C10:'铁甲兵',C11:'死士',C12:'神兽',C13:'星官',C14:'战车兵'};

export const RESOURCE_LABELS={r1:'木材',r2:'石料',r3:'金属',r4:'粮草'} as const satisfies Record<ResourceId,string>;
export const RESOURCE_NAMES=RESOURCE_IDS.map(id=>RESOURCE_LABELS[id]);
// Keep the label on the stock meter aligned with the authored HUD.
export const HUD_RESOURCE_NAMES=RESOURCE_IDS.map(id=>id==='r4'?'粮食':RESOURCE_LABELS[id]);

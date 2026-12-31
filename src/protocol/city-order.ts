import {z} from 'zod';
import {TROOP_IDS} from '../core/ids';

// Clients import only the inferred type. The server parses untrusted data,
// then checks live prices, ownership, capacity and timing in the city rules.
const site=z.union([z.string(),z.number().int()]);
const unit=z.enum(TROOP_IDS);
const price=z.number();
const end=z.number();
const location={x:z.number(),y:z.number()};
const orders=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('sync')}),
  z.object({kind:z.literal('build'),type:z.number().int(),...location}),
  z.object({kind:z.literal('move'),site,...location}),
  z.object({kind:z.literal('repair'),site}),
  z.object({kind:z.literal('upgrade'),site}),
  z.object({kind:z.literal('collect'),site}),
  z.object({kind:z.literal('claimQuest'),id:z.string()}),
  z.object({kind:z.literal('buy'),item:z.string(),price,amount:z.number().optional()}),
  z.object({kind:z.literal('train'),site:site.optional(),unit,count:z.number().int()}),
  z.object({kind:z.literal('cancelRecruit'),site,id:z.number().int()}),
  z.object({kind:z.literal('finishRecruit'),site,ids:z.string(),price}),
  z.object({kind:z.literal('study'),site,unit}),
  z.object({kind:z.literal('instantStudy'),site,unit,level:z.number().int(),price}),
  z.object({kind:z.literal('cancelStudy'),site,unit,end}),
  z.discriminatedUnion('task',[
    z.object({kind:z.literal('speedUp'),task:z.literal('study'),site,unit,end,price}),
    z.object({kind:z.literal('speedUp'),task:z.literal('construction'),site,end,price}),
  ]),
]);
export type CityOrder=z.infer<typeof orders>;
export function parseCityOrder(input:unknown):CityOrder {
  const parsed=orders.safeParse(input);
  if(parsed.success)return parsed.data;
  if(input&&typeof input==='object'&&'kind' in input&&input.kind==='collect')
    throw Error('请选择一座可收取的资源场');
  throw Error('无效的城市操作');
}

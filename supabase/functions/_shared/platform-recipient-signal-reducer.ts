/**
 * Pure per-recipient weekly release reducer. The caller must enforce informed
 * opt-in, authorization, one contribution per parent group, fixed population
 * and feature definitions, a write-once release, independent external DP noise,
 * contribution limits across recipients and release accounting. This reducer
 * does not fetch contacts or issue eligibility to send.
 *
 * The exact admission/suppression gates are policy gates, not formal DP.
 * Their absence/presence can disclose threshold crossing; review that channel
 * and aggregate privacy composition before advertising end-to-end DP.
 */
export const TOPICS = [
  'pricing', 'timing', 'implementation', 'product-fit', 'procurement',
  'support', 'integration', 'trial', 'contract', 'renewal',
] as const;
export type Topic = typeof TOPICS[number];
type Frequency = 'rare'|'some'|'common';
type Bounce = 'uncommon'|'observed'|'elevated';
type Availability = 'sparse'|'some'|'frequent';
const K=24;
const EVENT_K=6;
const MAX_GROUPS=5000;
const MAX_NOISE=100;
const TOPIC_SET = new Set<string>(TOPICS);
export type Group = Readonly<{
  parentUnit: string;           // trusted opaque grouping key, not shown to callers
  opportunity: 1|2|3;          // weekly sender opportunities, clipped upstream
  replied: boolean;            // qualifying human reply observed
  hardBounce: boolean;         // confirmed hard bounce observation, not soft results
  available: boolean;          // approved neutral availability signal observed
  topic: Topic|null;           // controlled category, never free text
}>;
export type Noise = Readonly<{
  groupCount:number; reply:number; bounce:number;
  available:number; topics:Readonly<Record<Topic,number>>;
}>;
export type Signals = Readonly<{
  reply?:Frequency; hardBounce?:Bounce;
  availability?:Availability; topics?:readonly Topic[];
}>;
function validNoise(x:unknown): x is number {
  return typeof x==='number' && Number.isInteger(x) && Math.abs(x)<=MAX_NOISE;
}
function safelySupported(num:number,total:number,noisyNum:number,noisyTotal:number):boolean {
  return num>=EVENT_K && total-num>=EVENT_K && noisyNum>=EVENT_K
    && noisyTotal-noisyNum>=EVENT_K;
}
function rank<T>(n:number,d:number,lo:number,hi:number,a:T,b:T,c:T):T {
  return n/d<lo ? a : n/d<hi ? b : c;
}
/**
 * `bucket` is the release's fixed UTC ISO-week ID (caller pins it and counts
 * releases; not returned). `noise` must be seeded once by the authorized
 * release job for this bucket/recipient/metric, not selected by a viewer.
 */
export function reduceRecipientWeek(
  bucket:string, groups:readonly Group[], noise:Noise,
):Signals|null {
  if(typeof bucket!=='string'||!/^\d{4}-W(?:0[1-9]|[1-4][0-9]|5[0-3])$/.test(bucket))return null;
  if(!Array.isArray(groups)||groups.length<K||groups.length>MAX_GROUPS||!noise||!noise.topics)return null;
  if(!([noise.groupCount,noise.reply,noise.bounce,noise.available,...TOPICS.map(t=>noise.topics[t])].every(validNoise)))return null;
  if(Object.keys(noise.topics).length!==TOPICS.length)return null;
  const seen=new Set<string>();
  const topics = new Map<Topic,number>();
  let reply=0,bounce=0,available=0,trials=0,large=0;
  for(const g of groups) {
    if(!g||typeof g.parentUnit!=='string'||!g.parentUnit||g.parentUnit.length>128||seen.has(g.parentUnit))return null;
    if(g.opportunity!==1&&g.opportunity!==2&&g.opportunity!==3)return null;
    if(![g.replied,g.hardBounce,g.available].every(v=>typeof v==='boolean'))return null;
    if(g.topic!==null&&(!TOPIC_SET.has(g.topic)||!g.replied))return null;
    seen.add(g.parentUnit);
    trials+=g.opportunity;
    large=Math.max(large,g.opportunity);
    reply+=Number(g.replied);bounce+=Number(g.hardBounce);available+=Number(g.available);
    if(g.topic!==null)topics.set(g.topic,(topics.get(g.topic)??0)+1);
  }
  const n=groups.length, d=n+noise.groupCount;
  // Suppress a thin audience or disproportionate parent contribution.
  if(d<K||large/trials>0.10)return null;
  const result:{reply?:Frequency;hardBounce?:Bounce;availability?:Availability;topics?:readonly Topic[]}={};
  if(safelySupported(reply,n,reply+noise.reply,d))
    result.reply=rank(reply+noise.reply,d,.25,.55,'rare','some','common');
  if(safelySupported(bounce,n,bounce+noise.bounce,d))
    result.hardBounce=rank(bounce+noise.bounce,d,.15,.35,'uncommon','observed','elevated');
  if(safelySupported(available,n,available+noise.available,d))
    result.availability=rank(available+noise.available,d,.25,.55,'sparse','some','frequent');
  const released=TOPICS.filter(t=>{const c=topics.get(t)??0; return safelySupported(c,n,c+noise.topics[t],d);}).slice(0,3);
  if(released.length)result.topics=released;
  return Object.keys(result).length ? result : null;
}


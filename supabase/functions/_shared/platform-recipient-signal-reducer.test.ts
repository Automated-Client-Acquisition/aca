import {TOPICS, reduceRecipientWeek, type Group, type Noise, type Topic} from './platform-recipient-signal-reducer.ts';
function eq(a:unknown,b:unknown){if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({actual:a,expected:b}));}
const bucket='2026-W50';
const noise:Noise = {groupCount:0,reply:0,bounce:0,available:0,topics:Object.fromEntries(TOPICS.map(t=>[t,0])) as Record<Topic,number>};
const groups:Group[]=Array.from({length:40},(_,i)=>({parentUnit:`p${i}`,opportunity:1,replied:i<18,hardBounce:i<6,available:i<14,topic:i<10?'pricing':null}));
Deno.test('fixed inputs return same bands independent of parent order',()=>{
  const expected={reply:'some',hardBounce:'observed',availability:'some',topics:['pricing']};
  eq(reduceRecipientWeek(bucket,groups,noise),expected);
  eq(reduceRecipientWeek(bucket,[...groups].reverse(),noise),expected);
});
Deno.test('thin audiences and duplicate parent groups suppress',()=>{
  eq(reduceRecipientWeek(bucket,groups.slice(0,23),noise),null);
  eq(reduceRecipientWeek(bucket,[...groups,groups[0]],noise),null);
  eq(reduceRecipientWeek(bucket,groups,{...noise,groupCount:-17}),null);
});
Deno.test('limits topic taxonomy and suppresses weak evidence and missing noise',()=>{
  const changed=groups.map((g,i)=>({...g,topic:i<3?'pricing' as const:null}));
  eq(reduceRecipientWeek(bucket,changed,noise)?.topics,undefined);
  eq(reduceRecipientWeek(bucket,[...groups.slice(1),{...groups[0],topic:'Name of company' as Topic}],noise),null);
  eq(reduceRecipientWeek(bucket,groups,{...noise,topics:{} as Record<Topic,number>}),null);
});
Deno.test('one-sided or insufficient noisy support does not emit a band',()=>{
  eq(reduceRecipientWeek(bucket,groups,{...noise,bounce:-1})?.hardBounce,undefined);
  eq(reduceRecipientWeek(bucket,groups.map(g=>({...g,available:true})),noise)?.availability,undefined);
});
Deno.test('invalid weekly bucket, unbounded contribution, bad numbers fail closed',()=>{
  eq(reduceRecipientWeek('2026-12-11',groups,noise),null);
  eq(reduceRecipientWeek(bucket,[...groups.slice(1),{...groups[0],opportunity:99 as 1}],noise),null);
  eq(reduceRecipientWeek(bucket,groups,{...noise,reply:Number.NaN}),null);
});


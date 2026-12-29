import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { hasSameSenderFirstDegreeEvidence, verifiedConnectionRecipient, v2ProfileCooldownUntil, v2ProfileRetryAt } from './lead-magnet-linkedin-recovery.ts';
Deno.test('v2 profile evidence is exact, fresh, and not generic poll', () => {
  const now=Date.parse('2026-12-22T17:00:00Z'); const id='ACoExample';
  const lead={is_connected:true,sender_account_id:'sender',commenter_id:id,connection_source:'v2_profile',connection_checked_at:new Date(now-1).toISOString()};
  assertEquals(hasSameSenderFirstDegreeEvidence(lead,'sender',id,now),true);
  assertEquals(hasSameSenderFirstDegreeEvidence({...lead,connection_source:'poll'},'sender',id,now),false);
  assertEquals(hasSameSenderFirstDegreeEvidence(lead,'another',id,now),false);
  assertEquals(hasSameSenderFirstDegreeEvidence(lead,'sender','ACoOther',now),false);
  assertEquals(hasSameSenderFirstDegreeEvidence(lead,'sender',id,now+86400001),false);
  assertEquals(verifiedConnectionRecipient({id:'ACoOther',specifics:{network_distance:'DISTANCE_1'}},'',id),null);
  assertEquals(verifiedConnectionRecipient({id,specifics:{network_distance:'DISTANCE_2'}},'',id),null);
});
Deno.test('provider cooldown honors explicit 429 without applying other errors', () => {
  const now=Date.parse('2026-12-22T17:00:00Z');
  const until=v2ProfileRetryAt({status:429,retryAfterSeconds:65091},now);
  assertEquals(until,now+65093000);
  assertEquals(v2ProfileCooldownUntil({v2_profile_reads_paused_until:new Date(until!).toISOString()},now),until);
  assertEquals(v2ProfileCooldownUntil({v2_profile_reads_paused_until:new Date(now-1).toISOString()},now),0);
  assertEquals(v2ProfileCooldownUntil({v2_profile_reads_paused_until:'bad'},now),0);
  assertEquals(v2ProfileRetryAt({status:404,message:'not found'},now),null);
});

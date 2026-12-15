export const MAX_SAMPLE = 16;
export const MAX_CHARS = 600;
const safeWords = new Set(('pricing price cost budget quote discount rates fees contract terms cancellation renewal subscription payment billing invoice procurement approval timeline timing scheduling meeting demo onboarding implementation migration integration workflow automation setup product features functionality security privacy compliance support training documentation access trial availability capacity scale performance reporting analytics data custom configuration customization compatibility permissions account change issue problem question request return refund scope proposal decision stakeholder readiness follow up partnership referral availability delivery deadline requirements objection concern comparison alternatives switching fit management service maintenance feedback cancellation interest plan technical api export import sales usage team rollout update version outage reliability proof case study evidence examples next steps introduction testing evaluation month annual term handoff ownership alternative help resource').split(' '));
export function safeText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const src = raw.slice(0, MAX_CHARS * 4).split(/\n(?:On .+ wrote:|From:|--\s*$|Sent from my)/im)[0];
  return src.replace(/<[^>]*>/g, ' ')
    .replace(/^\s*>.*$/gm, '')
    .replace(/\bhttps?:\/\/[^\s]+/gi,'[link]')
    .replace(/\b[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+/g,'[contact]')
    .replace(/(?:\+?\d[\d ().-]{7,}\d)/g,'[number]')
    .replace(/[\x00-\x1f\x7f]+/g,' ').replace(/\s+/g,' ').trim().slice(0,MAX_CHARS);
}
export function parseTopics(raw: unknown, sampleSize: number): {label:string;evidenceCount:number}[] {
  if (typeof raw !== 'string' || raw.length > 8000 || !Number.isInteger(sampleSize) || sampleSize<1 || sampleSize>MAX_SAMPLE) throw new Error('Invalid topics');
  const doc = JSON.parse(raw);
  if (!doc || !Array.isArray(doc.topics) || doc.topics.length > 12) throw new Error('Invalid topics');
  const counts = new Map<string, Set<number>>();
  for (const topic of doc.topics) {
    if (typeof topic?.label !== 'string' || !Array.isArray(topic.evidence)) continue;
    const label = topic.label.trim().toLowerCase().replace(/\s+/g,' ');
    const words = label.split(' ');
    if (words.length>4 || label.length>46 || !words.every(w=>safeWords.has(w))) continue;
    const ids=counts.get(label) ?? new Set<number>();
    for (const i of topic.evidence) if (Number.isInteger(i) && i>=1 && i<=sampleSize) ids.add(i);
    if(ids.size)counts.set(label,ids);
  }
  return [...counts].map(([label,ids])=>({label,evidenceCount:ids.size}))
    .sort((a,b)=>b.evidenceCount-a.evidenceCount||a.label.localeCompare(b.label)).slice(0,6);
}


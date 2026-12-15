import { parseTopics, safeText } from './topics.ts';
function eq(a:unknown,b:unknown){if(JSON.stringify(a)!==JSON.stringify(b))throw new Error('Unexpected assertion result');}
Deno.test('invalid labels, repeated evidence and out of range indices do not leak',()=>{
  eq(parseTopics(JSON.stringify({topics:[{label:'Pricing Question',evidence:[1,1,3]},{label:'pricing question',evidence:[2]},{label:'Jane Doe',evidence:[1]},{label:'access jane@example.com',evidence:[1]}]}),2),[{label:'pricing question',evidenceCount:2}]);
});
Deno.test('sanitizes direct addresses and caps content',()=>{
  const text=safeText('Mail test@example.com, or https://example.com. Call 123 555 0199.');
  eq(text.includes('example.com'),false);eq(text.includes('0199'),false);eq(safeText('x'.repeat(999)).length,600);
});
Deno.test('malformed provider output fails closed',()=>{
  let failed=false;try{parseTopics('not json',1);}catch{failed=true;}eq(failed,true);
});


import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseCsv,validatePaper,statistics,escapeHtml,Outbox,clock} from '../public/core.js';
const paper={name:'Practice',count:1,minutes:30,plus:3,minus:1,bank:[{text:'A question?',opts:['A','B','C','D'],key:2}]};
test('Existing CSV sample and template remain compatible',()=>{
 assert.equal(parseCsv(readFileSync('public/sample.csv','utf8')).length,30);
 assert.ok(parseCsv(readFileSync('public/template.csv','utf8')).length>0);
 assert.equal(parseCsv('\uFEFFquestion,A,B,C,D,answer,explanation\r\n"Line one,\nline two",a,b,c,d,B,"An ""explanation"""')[0].explanation,'An "explanation"');
});
test('CSV rejects malformed input, duplicates, missing values, unsupported answers and oversize content',()=>{
 for(const csv of ['question,A,B,C,D,answer\nq,a,a,c,d,A','question,A,B,C,D,answer\nq,a,b,c,d,E','question,A,B,C,D,answer\nq,a,b,c,,A','question,A,B,C,D,answer\n"q,a,b,c,d,A','question,A,B,C,D,answer\nq,a,b,c,d,A\nQ,a,b,c,d,B','name,A,B,C,D,answer\nq,a,b,c,d,A'])assert.throws(()=>parseCsv(csv));
 assert.throws(()=>parseCsv('x'.repeat(1_000_001)));
 assert.equal(parseCsv('question,A,B,C,D,answer\n"q, with comma",a,b,c,d,A')[0].text,'q, with comma');
});
test('Paper settings validate number limits and strip ownership or unexpected fields',()=>{
 assert.deepEqual(validatePaper({...paper,user_id:'another-user'}),{...paper,subject:'',description:'',bank:[{...paper.bank[0],explanation:''}]});
 for(const values of [{count:2},{count:0},{minutes:0},{minutes:1.5},{minutes:1441},{plus:0},{minus:-1},{name:' '},{plus:Infinity}])assert.throws(()=>validatePaper({...paper,...values}));
});
test('Analytics contain real completed attempts only and handle negative marks',()=>{
 const data=[{status:'completed',total_score:2,maximum_score:4,accuracy:50,duration_seconds:30},{status:'completed',total_score:-1,maximum_score:4,accuracy:0,duration_seconds:10},{status:'in_progress',total_score:400,maximum_score:4}];
 assert.deepEqual(statistics(data,[{}]),{papers:1,attempts:2,average:12.5,accuracy:25,best:50,seconds:40});
 assert.deepEqual(statistics([]),{papers:0,attempts:0,average:0,accuracy:0,best:0,seconds:0});
});
test('User recovery queues are isolated, idempotent and removable at logout',()=>{
 const storage={getItem(k){return this[k]??null},setItem(k,v){this[k]=v},removeItem(k){delete this[k]}};
 const a=new Outbox(storage,'a'),b=new Outbox(storage,'b');a.put('exam',{revision:1});a.put('exam',{revision:2});b.put('exam',{revision:3});
 assert.equal(a.entries().length,1);assert.equal(a.get('exam').revision,2);assert.equal(b.get('exam').revision,3);a.clear();assert.equal(a.entries().length,0);assert.equal(b.entries().length,1);
});
test('Uploaded HTML is escaped as text and time formatting handles hours',()=>{
 assert.equal(escapeHtml('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
 assert.equal(clock(7200),'02:00:00');assert.equal(clock(-1),'00:00:00');
});

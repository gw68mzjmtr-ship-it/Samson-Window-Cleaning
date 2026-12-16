const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const Module=require('node:module');
const result=ts.transpileModule(fs.readFileSync('app/commercial-pricing.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}});
const m=new Module('pricing-model');m._compile(result.outputText,'pricing-model.js');
const {calculateCommercialQuote:q,storefrontPlans,schedules,interiorPanes}=m.exports;
assert.deepEqual(interiorPanes.map(pane=>[pane.name,pane.price]),[['Small',5],['Regular',10],['Large',15],['Very large',25]]);
for(let pane=0;pane<4;pane++){
 const quantities=[0,0,0,0];quantities[pane]=1;
 for(const cadence of ['once','every']){const quote=q(0,0,quantities,cadence,false);assert.equal(quote.interiorPerVisit,[5,10,15,25][pane]);assert.equal(quote.firstBill,39+[5,10,15,25][pane]);assert.equal(quote.oneTime,cadence==='once'?[5,10,15,25][pane]:0)}
}
for(let p=0;p<5;p++)for(let s=0;s<3;s++){
 const r=q(p,s,[0,0,0,0],'every',true);
 assert.equal(r.monthly,storefrontPlans[p].prices[s]);assert.equal(r.oneTime,0);assert.equal(r.ladderPerVisit,0);assert.equal(r.visits,schedules[s].visits);
}
// One flat ladder fee covers every pane and setup in the same cleaning visit.
for (const quantities of [[1,0,0,0],[2,0,0,0],[10,5,8,3]]) {
 const withLadder=q(0,0,quantities,'once',true);
 const withoutLadder=q(0,0,quantities,'once',false);
 assert.equal(withLadder.ladderPerVisit,10);
 assert.equal(withLadder.oneTime-withoutLadder.oneTime,10);
}
const firstBillExample=q(1,0,[2,0,0,0],'once',true);
assert.equal(firstBillExample.firstBill,69);assert.equal(firstBillExample.monthly,49);assert.equal(firstBillExample.oneTime,20);
assert.equal(q(1,0,[2,0,0,0],'every',true).firstBill,69);
assert.equal(q(1,0,[0,0,0,0],'once',true).firstBill,49);
let r=q(1,0,[2,0,2,0],'once',true);
assert.equal(r.monthly,49);assert.equal(r.interiorPerVisit,40);assert.equal(r.oneTime,50);
r=q(1,1,[2,0,2,0],'every',true);
assert.equal(r.monthly,220);assert.equal(r.oneTime,0);assert.equal(r.recurringInterior,100);
r=q(0,2,[1,0,0,0],'every',true);
assert.equal(r.monthly,240);assert.equal(r.recurringInterior,65);
r=q(1,2,[0,1,0,0],'every',true);
assert.equal(r.recurringInterior,86.67);assert.equal(r.monthly,346.67);
assert.throws(()=>q(0,0,[0,0,0,0,0],'once',false));
assert.throws(()=>q(0,0,[0,1,0,0,0],'once',false));
assert.throws(()=>q(0,0,[-1,0,0,0],'once',false));
assert.throws(()=>q(0,0,[1.2,0,0,0],'once',false));
assert.throws(()=>q(0,0,[101,0,0,0],'once',false));
assert.throws(()=>q(5,0,[0,0,0,0],'once',false));
console.log('PASS: 15 exterior rates, all schedules, one-time/recurring interiors, ladder once per visit, rounding and invalid inputs.');

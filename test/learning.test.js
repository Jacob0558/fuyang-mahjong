const test=require('node:test')
const A=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const {createLearner,baseline}=require('../server/learning')
const {phase,empty,recorder,sum}=require('../server/habits')
const {weights}=require('../miniprogram/strategy')
const out=tile=>({kind:'出牌',tile})

test('只按公开动作记机会，明杠和碰后杠不重复计，电脑与暗牌不进真人计数',()=>{
  A.deepEqual([51,50,15,14].map(phase),[0,1,1,2])
  const p=empty(),q=empty(),record=recorder([null,p,q,null])
  record(0,out(4),14,7)
  record(1,{kind:'碰',tile:4},14,7)
  record(1,{kind:'暗杠',get tile(){throw Error('不可读取暗牌')}},14,7)
  record(1,{kind:'补杠',tile:5},13,8)
  record(1,out(31),12,31)
  record(3,{kind:'碰',tile:31},12,31)
  record(3,out(19),51,30)
  record(2,{kind:'明杠',tile:19},51,30)
  A.equal(p[2].out[10],1)
  A.equal(p[2].offers[4],1)
  A.equal(p[2].calls[4],1)
  A.equal(p[2].kongs[4],1)
  A.equal(sum(q[2].offers),2)
  A.equal(sum(q[2].calls),0)
  A.equal(q[0].calls[1],1)
  A.equal(q[0].kongs[1],1)
  for(const r of baseline)A.ok(Math.abs(sum(r.out)-1)<1e-10)
})

test('局中固定策略，个人习惯换座保留，跨桌只有汇总，长期偏好改变后会回调',()=>{
  const a=createLearner(),t=a.table(),b=a.table(),p={},q={}
  const seats=[null,p,q,null]
  b.begin(seats)
  function train(tile,n){
    for(let j=0;j<n;j++){
      t.begin(seats)
      const frozen=JSON.stringify(t.policy(0,60))
      for(let i=0;i<12;i++){
        t.observe(1,out(tile),60,33)
        t.observe(0,out(5),60,33)
        if(i===0)t.observe(1,{kind:'碰',tile:5},60,33)
      }
      A.equal(JSON.stringify(t.policy(0,60)),frozen)
      t.finish()
      t.finish()
    }
  }
  train(0,20)
  A.equal(a.stats().rounds,20)
  A.equal(a.stats().samples,240)
  A.equal(b.policy(0,60),weights)
  t.begin(seats)
  const old=t.policy(0,60).style
  A.ok(old.pairs[0]>1&&old.pairs[8]<1)
  A.ok(old.danger[5]>0)
  A.ok(old.pairs.every(x=>x>=.7&&x<=1.3))
  A.equal(t.policy(0,12).style.pairs[0],1)
  t.begin([null,q,null,p])
  A.ok(t.policy(0,60).style.danger[5]>old.danger[5])
  b.begin([null,q,null,p])
  A.ok(b.policy(0,60).style.danger[5]<t.policy(0,60).style.danger[5])
  train(8,60)
  t.begin(seats)
  A.ok(t.policy(0,60).style.pairs[8]>old.pairs[8])
})

test('存档损坏时保护原件，保存失败也能继续在内存学习',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fy-profile-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const name=path.join(dir,'bad.json')
  fs.writeFileSync(name,'{"format":1')
  for(const file of [name,path.join(dir,'missing','x.json')]){
    const a=createLearner(file),desk=a.table()
    desk.begin([{},null,null,null])
    desk.observe(0,out(5),21,31)
    desk.finish()
    A.deepEqual(a.stats(),{rounds:1,samples:1,storage:'error'})
  }
  A.equal(fs.readFileSync(name,'utf8'),'{"format":1')
})

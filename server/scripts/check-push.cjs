// Optional isolated SQL test. Install @electric-sql/pglite outside production dependencies.
const {PGlite}=require('@electric-sql/pglite'),assert=require('node:assert/strict');
const {tick,valid}=require('../src/push');
(async()=>{
 const pg=new PGlite();
 try{
 await pg.exec(`create table users(id int primary key);
 create table emergency_cases(id bigint,status text,responding_hospital_id int);
 create table emergency_events(id bigint primary key,case_id bigint,created_at timestamptz);
 create table active_case_contacts(case_id bigint,hospital_id int,caregiver_id int,acknowledged_at timestamptz);
 create table hospital_members(user_id int,hospital_id int,active boolean);`);
 await pg.exec(require('fs').readFileSync(__dirname+'/../../database/migrations/012_push.sql','utf8'));
 await pg.exec(`insert into users values(1),(2),(3),(4);
 insert into emergency_cases values(1,'pending',null);
 insert into active_case_contacts values(1,11,null,null),(1,null,2,null),(1,12,null,null);
 insert into hospital_members values(1,11,true),(3,12,true),(4,11,false);
 insert into push_devices(user_id,role,endpoint,keys,enrolled)
 select id,case when id=2 then 'caregiver' else 'hospital_staff' end,id::text,'{}',now()-interval '1 minute' from users;
 insert into emergency_events values(1,1,now());`);
 const seen=[];
 const send=async(d,p)=>{seen.push(d.endpoint);assert.deepEqual(Object.keys(JSON.parse(p)),['id']);
 if(d.endpoint==='1' && seen.filter(x=>x==='1').length===1)throw {statusCode:503};
 if(d.endpoint==='3')throw {statusCode:410};};
 await tick(pg,send);assert.deepEqual([...seen].sort(),['1','2','3']);
 await pg.exec('update push_jobs set due=now() where state=\'waiting\'');
 await tick(pg,send);await tick(pg,send);assert.equal(seen.length,4);assert.equal(seen[3],'1');
 assert.equal((await pg.query('select * from push_devices')).rows.length,3);
 await pg.exec("update emergency_cases set status='resolved';insert into emergency_events values(2,1,now())");
 await tick(pg,send);assert.equal(seen.length,4);
 assert.equal(valid({endpoint:'https://localhost/',keys:{auth:'a'.repeat(22),p256dh:'a'.repeat(87)}}),false);
 console.log('Push SQL and simulated delivery checks passed');
 }finally{await pg.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

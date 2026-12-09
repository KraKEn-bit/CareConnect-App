const {PGlite}=require('@electric-sql/pglite'),assert=require('node:assert/strict'),fs=require('fs');
(async()=>{
 const pg=new PGlite(),files=fs.readdirSync('../database/migrations').sort();
 for(const f of files.slice(1))await pg.exec(fs.readFileSync('../database/migrations/'+f,'utf8'));
 await pg.close();
 const db=new PGlite();
 await db.exec("create table users(id int primary key,name text);create table emergency_cases(id bigint primary key,patient_id int,status text,responding_hospital_id int);create table active_case_contacts(case_id bigint,caregiver_id int,hospital_id int);create table hospital_members(user_id int,hospital_id int,active boolean);insert into users values(1,'Patient'),(2,'Contact'),(3,'Staff'),(4,'Other');insert into emergency_cases values(1,1,'pending',null);insert into active_case_contacts values(1,2,null),(1,null,8);insert into hospital_members values(3,8,true)");
 await db.exec(fs.readFileSync('../database/migrations/013_rooms.sql','utf8'));
 require('../src/emergency').transaction=fn=>db.transaction(fn);
 const routes=require('../src/routes/rooms').router.stack.filter(x=>x.route);
 function call(id,role,method='GET'){
  return new Promise(resolve=>routes[Number(method==='POST')].route.stack[0].handle({params:{id:'1'},method,user:{id,role},body:{body:'Help'}},{json:resolve},e=>resolve(e.status)));
 }
 assert.equal((await call(1,'patient','POST')).length,1);
 assert.equal((await call(2,'caregiver')).length,1);
 assert.equal(await call(4,'caregiver'),403);
 assert.equal(await call(3,'hospital_staff'),403);
 await db.exec("update emergency_cases set status='accepted',responding_hospital_id=8");
 assert.equal((await call(3,'hospital_staff','POST')).length,2);
 await db.exec("update emergency_cases set status='resolved'");
 assert.equal(await call(2,'caregiver','POST'),409);
 assert.equal((await call(1,'patient')).length,2);
 await db.close();console.log('Room checks passed');
})().catch(e=>{console.error(e.message);process.exitCode=1});

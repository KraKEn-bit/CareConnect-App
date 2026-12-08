const web=require('web-push');
const db=require('./db');
const {PUSH_PUBLIC:publicKey,PUSH_PRIVATE:privateKey,PUSH_SUBJECT:subject}=process.env;
let enabled=false;
if(publicKey && privateKey && subject){
  try{web.setVapidDetails(subject,publicKey,privateKey);enabled=true;}
  catch{console.warn('Invalid push configuration. Dashboard alerts remain available.');}
}
function valid(s){
  try{
    const u=new URL(s.endpoint);
    return u.href===s.endpoint && !u.hash && s.endpoint.length<2000 && u.protocol==='https:' && !u.port && !u.username && !u.password &&
      /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)+notify\.windows\.com)$/.test(u.hostname) &&
      /^[\w-]{87}$/.test(s.keys.p256dh) && /^[\w-]{22}$/.test(s.keys.auth);
  }catch{return false;}
}
const claim=`WITH selected AS (
 SELECT j.event_id,j.device_id FROM push_jobs j JOIN push_targets t USING(event_id,device_id)
 WHERE j.due<=now() AND j.attempts<4 ORDER BY j.due LIMIT 12 FOR UPDATE OF j SKIP LOCKED
), leased AS (
 UPDATE push_jobs j SET attempts=attempts+1,due=now()+interval '60 seconds',state='sending'
 FROM selected s WHERE j.event_id=s.event_id AND j.device_id=s.device_id RETURNING j.*
) SELECT l.*,d.endpoint,d.keys FROM leased l JOIN push_devices d ON d.id=l.device_id`;
async function tick(sql=db,send=web.sendNotification.bind(web)){
  await sql.query('INSERT INTO push_jobs(event_id,device_id) SELECT * FROM push_targets ON CONFLICT DO NOTHING');
  const {rows}=await sql.query(claim);
  await Promise.all(rows.map(async j=>{
    let state='accepted',delay=null;
    try{
      await send({endpoint:j.endpoint,keys:j.keys},JSON.stringify({id:String(j.event_id)}),
        {TTL:90,urgency:'high',timeout:10000});
    }catch(e){
      if([404,410].includes(e.statusCode)){
        await sql.query('DELETE FROM push_devices WHERE id=$1',[j.device_id]);return;
      }
      state='failed';
      if(j.attempts<4 && (!e.statusCode || e.statusCode===429 || e.statusCode>=500)){
        state='waiting';delay=Math.max(5*3**(j.attempts-1),Number(e.headers?.['retry-after'])||0);
      }
      console.warn('Push delivery',state,e.statusCode||'network');
    }
    await sql.query(`UPDATE push_jobs SET state=$3,due=now()+$4::int*interval '1 second'
      WHERE event_id=$1 AND device_id=$2`,[j.event_id,j.device_id,state,delay]);
  }));
}
function start(){
  if(!enabled){console.log('Background push disabled');return;}
  console.log('Background push enabled');
  let cleanup=0;
  async function loop(){
    try{
      if(Date.now()>cleanup){
        await db.query("DELETE FROM push_jobs WHERE event_id IN (SELECT id FROM emergency_events WHERE created_at<now()-interval '1 day')");
        cleanup=Date.now()+3600000;
      }
      await tick();
    }catch(e){console.warn('Push worker unavailable. Check migrations and database.',e.code);}
    setTimeout(loop,3000).unref();
  }
  loop();
}
module.exports={enabled,publicKey,valid,start,tick};

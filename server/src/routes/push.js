const router=require('express').Router(),db=require('../db'),push=require('../push');
const {requireAuth}=require('../middleware/auth');
router.use(requireAuth('patient','hospital_staff','caregiver'),(_,res,next)=>{res.set('Cache-Control','no-store');next();});
router.get('/',(_,res)=>res.json({key:push.enabled?push.publicKey:null}));
router.post('/:action',async(req,res)=>{
  const {id,role}=req.user,s=req.body||{};
  if(!push.valid(s))return res.status(400).json({error:'Unsupported push subscription or browser.'});
  try{
    const args=[id,role,s.endpoint];
    switch(req.params.action){
      case 'enable':
        if(!push.enabled)return res.status(503).json({error:'Push is disabled on this server.'});
        await db.query(`INSERT INTO push_devices(user_id,role,endpoint,keys) VALUES($1,$2,$3,$4)
          ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id,role=excluded.role,
          keys=excluded.keys,enrolled=clock_timestamp(),id=DEFAULT`,[...args,s.keys]);
        break;
      case 'disable':
        await db.query('DELETE FROM push_devices WHERE user_id=$1 AND role=$2 AND endpoint=$3',args);break;
      case 'status':
        return res.json({on:!!(await db.query('SELECT 1 FROM push_devices WHERE user_id=$1 AND role=$2 AND endpoint=$3',args)).rowCount});
      default:return res.sendStatus(404);
    }
    res.json({ok:true});
  }catch{res.status(503).json({error:'Push registration failed. Check database migrations.'});}
});
module.exports={path:'/push',router};

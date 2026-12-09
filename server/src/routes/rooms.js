const router=require('express').Router();
const {transaction}=require('../emergency');
const {requireAuth}=require('../middleware/auth');
const {asyncHandler}=require('../middleware/asyncHandler');
const {httpError}=require('../errors');
router.use(requireAuth('patient','caregiver','hospital_staff'),(_,res,next)=>{res.set('Cache-Control','no-store');next()});
const handle=asyncHandler(async(req,res)=>{
 const id=req.params.id, user=req.user, writing=req.method==='POST';
 if(!/^\d{1,18}$/.test(id))throw httpError(400,'Invalid room');
 const messages=await transaction(async db=>{
  // Serialize messages and resolution on the same row.
  await db.query('SELECT id FROM emergency_cases WHERE id=$1 FOR UPDATE',[id]);
  const {rows}=await db.query(`SELECT c.status,u.name FROM emergency_cases c JOIN users u ON u.id=$2
   WHERE c.id=$1 AND (($3='patient' AND c.patient_id=u.id) OR EXISTS(
    SELECT FROM active_case_contacts a WHERE a.case_id=c.id AND (
     ($3='caregiver' AND a.caregiver_id=u.id) OR
     ($3='hospital_staff' AND a.hospital_id=c.responding_hospital_id AND EXISTS(
       SELECT FROM hospital_members m WHERE m.active AND m.user_id=u.id AND m.hospital_id=a.hospital_id)))))`,[id,user.id,user.role]);
  if(!rows.length)throw httpError(403,'Room unavailable');
  if(writing){
   if(rows[0].status==='resolved')throw httpError(409,'Incident closed');
   const body=req.body?.body;
   if(typeof body!=='string'||!body.trim()||body.length>1000)throw httpError(400,'Enter up to 1000 characters');
   await db.query('INSERT INTO room_messages(case_id,author,display_name,role,body) VALUES($1,$2,$3,$4,$5)',[id,user.id,rows[0].name,user.role,body.trim()]);
  }
  return (await db.query('SELECT display_name,role,body,sent_at FROM room_messages WHERE case_id=$1 ORDER BY id',[id])).rows;
 });
 res.json(messages);
});
router.get('/:id',handle);
router.post('/:id',handle);
module.exports={path:'/rooms',router};

window.openRoom=function(initial,api,controls){
 const d=document.createElement('dialog');
 d.setAttribute('aria-label','Emergency room');
 d.innerHTML=`<style>
 .er{width:min(620px,96vw);padding:16px;background:white;color:#102038;overflow-wrap:anywhere}
 .er nav>*{flex:1 1 145px}.er nav{margin:8px 0}.er header{position:static;background:white;padding:0}.er header,.er form,.er nav{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
 .er header{justify-content:space-between}.er h2,.er p{margin:6px 0}
 .er button,.er textarea,.er summary,.er a{min-height:48px;font-size:16px}
 .er textarea{flex:1;min-width:150px;padding:10px;border:1px solid #64748b}
 .er section{padding:10px 0;border-top:1px solid #cbd5e1;font-variant-numeric:tabular-nums}
 .er article{box-shadow:none;border:0;border-bottom:1px solid #dae1ea;padding:9px 0;white-space:pre-wrap}
 .er small{color:#42546b}.er a{display:flex;align-items:center;font-weight:bold}
 .er summary{padding-top:12px;cursor:pointer}.er [hidden]{display:none!important}
 </style><header><b class="heading"></b><button class="secondary">Close</button></header>
 <h2></h2><p class="state"></p><nav></nav><section class="medical"></section>
 <details><summary>Incident timeline</summary><div></div></details>
 <section><strong>Messages</strong><div class="thread" role="log" style="max-height:32vh;overflow:auto"></div></section>
 <form hidden><textarea required maxlength="1000" aria-label="Room message" placeholder="Message the room"></textarea><button>Send</button></form>
 <small class="audience">Shared with room participants</small><p role="alert"></p>`;
 d.className='er';
 const q=s=>d.querySelector(s),text=(s,v)=>q(s).textContent=v;
 const add=(p,t,v)=>{const n=document.createElement(t);n.textContent=v;p.append(n);return n};
 const time=t=>new Date(t).toLocaleString();
 let last='',thread='',serial=0,sending=false;
 document.body.append(d);d.showModal();
 q('header button').onclick=()=>d.close();
 const path='rooms/'+initial.id;
 async function load(body){
  const n=++serial;
  try{
   const rows=await api('emergencies');
   const c=rows.find(x=>String(x.id)===String(initial.id)&&x.hospital_id===initial.hospital_id);
   if(!c)throw Error('Room unavailable');
   const messages=await api(path,body);
   if(n!==serial||!d.open)return;
   const closed=c.status==='resolved';
   q('form').hidden=closed;q('.audience').hidden=closed;
   if(JSON.stringify(c)!==last){
    last=JSON.stringify(c);
    text('.heading',closed?'Incident record · Read only':'Emergency room');
    text('h2',c.patient);
    q('.state').style.color=c.stalled?'#a30d26':'#16354a';text('.state',c.stalled?'Update overdue · '+c.owner:closed?'Resolved by '+c.owner:c.owner?'Accepted by '+c.owner:'Awaiting hospital acceptance');
    q('nav').replaceChildren();if(!closed&&controls)controls(q('nav'),c);
    const m=q('.medical');m.replaceChildren();
    if(c.spo2!=null){
     add(m,'strong',c.spo2+'% SpO₂ · '+(c.pulse??'—')+' bpm');
     add(m,'p',time(c.measured_at)+' · '+c.source);
    }else add(m,'p','No reading attached');
    if(c.location){
     const {lat,lng,at,accuracy}=c.location;
     const a=add(m,'a','Open last location in Google Maps');
     a.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(lat+','+lng);
     a.target='_blank';a.rel='noopener noreferrer';
     add(m,'small',time(at)+' · ±'+Math.ceil(accuracy)+' m');
    }
    const log=q('details div');log.replaceChildren();
    for(const e of c.timeline||[])add(log,'p',time(e.at)+' · '+e.detail);
    const latest=[...(c.timeline||[])].reverse().find(e=>/ · (Patient contacted|Assistance arranged|Team arrived)$/.test(e.detail));if(latest)add(m,'p',latest.detail+' · '+time(latest.at));
   }
   if(JSON.stringify(messages)!==thread){
    const t=q('.thread'),bottom=!thread||t.scrollHeight-t.scrollTop-t.clientHeight<40;
    thread=JSON.stringify(messages);t.replaceChildren();
    if(!messages.length)add(t,'p','No messages yet');
    for(const x of messages){
     const a=add(t,'article','');
     add(a,'small',x.display_name+' · '+({hospital_staff:'Hospital',caregiver:'Trusted contact',patient:'Patient'})[x.role]+' · '+time(x.sent_at));
     add(a,'p',x.body);
    }
    if(bottom)t.scrollTop=t.scrollHeight;
   }
   if(body)q('textarea').value='';
   if(!q('[role=alert]').dataset.failed||body){text('[role=alert]','');delete q('[role=alert]').dataset.failed;}
  }catch(e){
   if(n!==serial)return;
   last=thread='';q('form').hidden=true;
   for(const s of ['nav','.thread','.medical','details div','.state','h2'])q(s).replaceChildren();
   if(body)q('[role=alert]').dataset.failed='1';
   text('[role=alert]',body?'Send unconfirmed. Check messages before retrying.':e.message);
  }
 }
 q('form').onsubmit=async e=>{
  e.preventDefault();const body=q('textarea').value.trim();if(!body||sending)return;
  sending=true;q('form button').disabled=q('textarea').disabled=true;
  await load({body});sending=false;q('form button').disabled=q('textarea').disabled=false;
 };
 let polling=false;const timer=setInterval(async()=>{if(sending||polling)return;polling=true;try{await load()}finally{polling=false}},3000);
 d.onclose=()=>{clearInterval(timer);d.remove()};load();
};

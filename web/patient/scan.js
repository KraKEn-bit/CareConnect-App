let scanVersion = 0;
let previewUrl;

function showReadingFields(visible) {
  byId('fields').hidden = !visible;
  byId('save').hidden = byId('save').disabled = !visible;
}

function clearScan() {
  scanVersion++;
  byId('retry').hidden = byId('fallback').hidden = true;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = null;
  byId('preview').hidden = true;
  byId('preview').removeAttribute('src');
}
// Re-encode without EXIF. The second view is rotated to check orientation consistency.
function views(img){
 for(const side of [1600,1280,960,720]){
 const scale=Math.min(1,side/Math.max(img.naturalWidth,img.naturalHeight));
 const w=Math.round(img.naturalWidth*scale),h=Math.round(img.naturalHeight*scale);
 const images=[false,true].map(turn=>{
 const c=document.createElement('canvas');c.width=turn?h:w;c.height=turn?w:h;
 const ctx=c.getContext('2d');if(turn){ctx.translate(h,0);ctx.rotate(Math.PI/2)}
 ctx.drawImage(img,0,0,w,h);return c.toDataURL('image/jpeg',.9);
 });
 if(images.join('').length<950000)return images;
 }
 throw Error('Crop closer to the display and retry.');
}
async function scanPhoto(){
 clearScan();
 const version=scanVersion,file=byId('photo').files[0],preview=byId('preview'),progress=byId('progress');
 showReadingFields(false);
 byId('problem').textContent='';
 byId('spo2').value=byId('pulse').value='';
 if(!file)return;
 byId('photo').value='';
 preview.src=previewUrl=URL.createObjectURL(file);preview.hidden=false;
 byId('fallback').hidden=false;
 progress.textContent='Checking scanner…';
 try{
 await preview.decode();
 const config=await CC.api('GET','/scan');
 if(version!==scanVersion)return;
 if(!config.enabled)throw Error('Vision model not configured. Enter the reading manually.');
 if(!confirm('Send two views of this photo through CareConnect to '+config.provider+' for digit recognition? The photo may contain health information. Cancel to keep it on this device.')){progress.textContent='Photo not sent.';return}
 progress.textContent='Checking labels and digits…';
 const result=await CC.api('POST','/scan',{images:views(preview)});
 if(version!==scanVersion)return;
 if(!result.spo2&&!result.pulse)throw Error('Labels or digits unclear. Include both labels and the full display.');
 byId('spo2').value=result.spo2??'';
 byId('pulse').value=result.pulse??'';
 showReadingFields(true);
 byId('title').textContent='Verify the reading';
 progress.textContent='Compare both fields with the device. Fill missing values only if clearly readable. Otherwise retake.';
 }catch(e){if(version===scanVersion)progress.textContent=e.message||'Scan failed.'}
 finally{if(version===scanVersion)byId('retry').hidden=false}
}

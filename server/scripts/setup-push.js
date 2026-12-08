const fs=require('fs'),path=require('path');
const file=path.resolve(__dirname,'../../.env');
const env=require('dotenv').parse(fs.readFileSync(file));
const email=process.argv[2];
if(!/^[^\s@#]+@[^\s@#]+\.[^\s@#]+$/.test(email))throw Error('Supply your project contact email');
if(env.PUSH_PUBLIC||env.PUSH_PRIVATE||env.PUSH_SUBJECT)throw Error('Push settings already exist. Keep the original keys.');
const k=require('web-push').generateVAPIDKeys();
fs.appendFileSync(file,'\nPUSH_PUBLIC='+k.publicKey+'\nPUSH_PRIVATE='+k.privateKey+'\nPUSH_SUBJECT=mailto:'+email+'\n');
console.log('Push keys saved in the root .env. Keep this file private.');

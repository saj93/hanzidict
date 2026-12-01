// Start a local production server, then run:
// PREMIUM_TEST_ORIGIN=http://127.0.0.1:3503 node scripts/premium-ui.integration.cjs
// Account, checkout and billing APIs use fixtures; no real purchases occur.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const origin=process.env.PREMIUM_TEST_ORIGIN || 'http://127.0.0.1:3503';
const localHost=new URL(origin).hostname;
assert.ok(['127.0.0.1','localhost'].includes(localHost),'Use a local production server, never the live site.');
const authHost=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname;
const authKey='sb-'+authHost.split('.')[0]+'-auth-token';
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const id='00000000-0000-4000-8000-000000000001';
const expires=Math.floor(Date.now()/1000)+3600;
const user={id,aud:'authenticated',role:'authenticated',email:'fixture@example.invalid',user_metadata:{username:'Fixture'},app_metadata:{provider:'email'},created_at:'2026-01-01T00:00:00Z'};
const session={user,access_token:enc({alg:'HS256',typ:'JWT'})+'.'+enc({sub:id,aud:'authenticated',exp:expires,role:'authenticated'})+'.fixture',refresh_token:'fixture-only',token_type:'bearer',expires_in:3600,expires_at:expires};
(async()=>{const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox']});try{
async function setup({signedIn=false,paid=false,dark=false,width=1280}={}){
 const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
 if(signedIn)await context.addCookies([{name:authKey,value:'base64-'+enc(session),domain:localHost,path:'/',sameSite:'Lax'}]);
 await context.addInitScript(dark=>{localStorage.setItem('hanzidict-dark',String(dark));document.documentElement?.classList.toggle('dark',dark);},dark);
 const calls=[];const errors=[];
 await context.route('**/*',async r=>{const u=new URL(r.request().url());try{
  if(u.hostname===authHost)return await r.fulfill({json:[],headers:{'access-control-allow-origin':origin,'access-control-allow-headers':'authorization,apikey,x-client-info,content-type','access-control-allow-methods':'GET,HEAD,OPTIONS'}});
  if(u.hostname!==localHost)return await r.abort();
  if(u.pathname==='/api/subscription')return await r.fulfill({json:paid?{isPremium:true,status:'active',plan:'annual',premiumUntil:'2030-01-01T00:00:00Z'}:{isPremium:false}});
  if(u.pathname==='/api/stripe/checkout'){
   assert.ok(r.request().headers().authorization);calls.push({type:'checkout',body:JSON.parse(r.request().postData())});
   return await r.fulfill({json:{url:origin+'/pricing?mock-checkout=1'}});
  }
  if(u.pathname==='/api/stripe/portal'){calls.push({type:'portal'});return await r.fulfill({json:{url:origin+'/pricing?mock-billing=1'}});}
  if(u.pathname.startsWith('/api/'))return await r.fulfill({json:{results:[],stats:{totalLearned:0,streak:0,totalSessions:0,levels:[]}}});
  if(u.pathname==='/profile'&&r.request().isNavigationRequest()){
   const response=await context.request.get(r.request().url(),{headers:{cookie:''}});
   return await r.fulfill({response});
  }
  return await r.continue();
 }catch(e){errors.push(e.message);await r.abort().catch(()=>{});}});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 return{context,page,calls,errors};
}
for(const width of [1280,390])for(const dark of [false,true]){
 const t=await setup({width,dark});await t.page.goto(origin+'/pricing',{waitUntil:'domcontentloaded'});
 await t.page.getByRole('button',{name:'Get Premium — $39.99/year',exact:true}).waitFor();
 assert.equal(await t.page.locator('.pricing-card').count(),2);
 assert.equal(await t.page.locator('.mobile-premium-banner').count(),0);
 assert.equal(await t.page.evaluate(()=>document.documentElement.classList.contains('dark')),dark);
 assert.equal((await t.page.locator('.nav-logo').innerText()).replace(/\s/g,''),'汉HanziDict');
 assert.equal(await t.page.locator('.pricing-amount').last().innerText(),'$39.99');
 await t.page.getByRole('radio',{name:'Monthly',exact:true}).check();
 assert.equal(await t.page.locator('.pricing-amount').last().innerText(),'$4.99');
 await t.page.getByRole('radio',{name:'Annual Save 33%',exact:true}).check();
 assert.ok(await t.page.getByText('$3.33/month equivalent. Billed $39.99 each year.',{exact:true}).isVisible());
 assert.ok(await t.page.getByText('HSK 1–4 flashcards with spaced repetition',{exact:true}).isVisible());
 assert.ok(await t.page.getByText('Unlimited single-syllable tone practice',{exact:true}).isVisible());
 assert.ok(await t.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Horizontal overflow');
 await t.page.screenshot({path:'/tmp/premium-'+width+'-'+(dark?'dark':'light')+'.png',fullPage:true});
 await t.page.getByRole('button',{name:'Get Premium — $39.99/year',exact:true}).click();await t.page.waitForURL('**/login?next=/pricing');
 assert.equal(t.calls.length,0);assert.deepEqual(t.errors,[]);
 console.log('PASS '+width+' '+(dark?'dark':'light')+': approved logo, two cards, billing toggle, free access, no overflow, sign-in redirect.');await t.context.close();
}
for(const plan of ['monthly','annual']){
 const t=await setup({signedIn:true});await t.page.goto(origin+'/pricing');
 await t.page.getByRole('radio',{name:plan==='monthly'?'Monthly':'Annual Save 33%',exact:true}).check();
 await t.page.getByRole('button',{name:plan==='monthly'?'Get Premium — $4.99/month':'Get Premium — $39.99/year',exact:true}).click();
 await t.page.waitForURL('**/pricing?mock-checkout=1');
 assert.deepEqual(t.calls,[{type:'checkout',body:{plan}}]);assert.deepEqual(t.errors,[]);
 console.log('PASS free signed-in '+plan+': correct plan passed to mocked checkout.');await t.context.close();
}
const t=await setup({signedIn:true,paid:true});await t.page.goto(origin+'/pricing');
await t.page.getByRole('button',{name:'Manage subscription',exact:true}).waitFor();
await t.page.getByRole('radio',{name:'Monthly',exact:true}).check();
await t.page.getByRole('button',{name:'Manage subscription',exact:true}).click();await t.page.waitForURL('**/pricing?mock-billing=1');
assert.deepEqual(t.calls,[{type:'portal'}]);
await t.page.goto(origin+'/profile',{waitUntil:'domcontentloaded'});
await t.page.getByText('Annual plan',{exact:true}).waitFor();await t.page.getByText(/Premium access through/).waitFor();
assert.deepEqual(t.errors,[]);
console.log('PASS paid annual account: manages billing without a second checkout; profile shows Annual plan and access end date.');await t.context.close();

const recovery=await setup({signedIn:true});
await recovery.context.route('**/api/stripe/checkout',async r=>r.fulfill({status:409,json:{error:'You already have a subscription. Manage it from your account.',code:'SUBSCRIPTION_EXISTS'}}));
await recovery.page.goto(origin+'/pricing');await recovery.page.getByRole('button',{name:'Get Premium — $39.99/year',exact:true}).click();
await recovery.page.getByRole('button',{name:'Manage existing subscription',exact:true}).click();await recovery.page.waitForURL('**/pricing?mock-billing=1');
assert.deepEqual(recovery.calls,[{type:'portal'}]);assert.deepEqual(recovery.errors,[]);
console.log('PASS stale account status: a duplicate-checkout rejection provides billing recovery.');await recovery.context.close();
const inactive=await setup({signedIn:true});
await inactive.context.route('**/api/subscription',async r=>r.fulfill({json:{isPremium:false,plan:'annual',status:'past_due',premiumUntil:'2030-01-01T00:00:00Z'}}));
await inactive.page.goto(origin+'/profile',{waitUntil:'domcontentloaded'});
await inactive.page.getByRole('button',{name:'Manage billing →',exact:true}).click();await inactive.page.waitForURL('**/pricing?mock-billing=1');
assert.deepEqual(inactive.calls,[{type:'portal'}]);assert.deepEqual(inactive.errors,[]);
console.log('PASS inactive subscription: billing management remains accessible to fix payment details.');await inactive.context.close();
}finally{await browser.close()}})().catch(e=>{console.error(e.message);process.exitCode=1});

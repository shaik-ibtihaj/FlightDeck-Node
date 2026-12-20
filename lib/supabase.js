import {randomBytes,createHash} from 'node:crypto';

export const fault=(status,message)=>Object.assign(new Error(message),{status});
export const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export function configuration(env){
 const app=new URL(env.APP_URL||'http://localhost:3000');
 const origins=new Set([app.origin,...(env.ALLOWED_APP_ORIGINS||'').split(',').filter(Boolean).map(value=>new URL(value.trim()).origin)]);
 const url=env.SUPABASE_URL?.replace(/\/$/,'');
 if(url&&new URL(url).protocol!=='https:'&&env.NODE_ENV!=='test')throw fault(503,'Supabase requires an HTTPS project URL.');
 return {app,origins,url,key:env.SUPABASE_PUBLISHABLE_KEY,ready:Boolean(url&&env.SUPABASE_PUBLISHABLE_KEY&&!url.includes('your-project')&&!env.SUPABASE_PUBLISHABLE_KEY.includes('replace_me'))};
}
export function createSupabase(env,request=fetch){
 const config=configuration(env);
 const prefix=config.app.protocol==='https:'?'__Host-fd_':'fd_';
 const cookie=(res,name,value,age)=>{
  const entry=`${prefix}${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${config.app.protocol==='https:'?'; Secure':''}`;
  res.setHeader('Set-Cookie',[...(res.getHeader('Set-Cookie')||[]),entry]);
 };
 const cookies=req=>Object.fromEntries((req.headers.cookie||'').split(';').map(part=>{const i=part.indexOf('=');if(i<0)return [];try{return [part.slice(0,i).trim(),decodeURIComponent(part.slice(i+1))]}catch{return []}}).filter(part=>part.length===2));
 const clear=res=>{for(const name of ['access','refresh','verifier'])cookie(res,name,'',0)};
 async function call(path,{token,method='GET',body}={}){
  if(!config.ready)throw fault(503,'Google sign-in is not configured yet. Public browser practice is available.');
  let response;
  try{response=await request(config.url+path,{method,headers:{apikey:config.key,...(token?{Authorization:'Bearer '+token}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)})}
  catch{throw fault(503,'The cloud connection is unavailable. Your unsaved work is retained; please retry.')}
  let data;try{data=await response.json()}catch{data=null}
  if(!response.ok){
   const status=response.status===401?401:response.status===403||data?.code==='42501'?403:response.status===404?404:response.status===429||data?.message==='Too many requests. Wait before retrying.'?429:400;
   const message=data?.code==='P0001'&&typeof data.message==='string'?data.message:status===401?'Your session has expired. Please sign in again.':status===403?'You do not have access to this record.':status===429?'Too many requests. Please wait a moment.':'The cloud request failed. Check setup and retry.';
   throw fault(response.status>=500?503:status,message);
  }
  return data;
 }
 function saveSession(res,data){
  if(!data?.access_token||!data.refresh_token)throw fault(401,'Google sign-in did not return a valid session.');
  cookie(res,'access',data.access_token,Math.max(60,Math.min(Number(data.expires_in)||3600,86400)));
  cookie(res,'refresh',data.refresh_token,60*60*24*30);
 }
 function origin(req){
  const scheme=config.app.protocol==='https:'?'https:':'http:';
  const current=scheme+'//'+req.headers.host;
  if(!config.origins.has(current))throw fault(403,'This deployment origin has not been approved for sign-in.');
  return current;
 }
 function sameOrigin(req){if(req.headers.origin!==origin(req))throw fault(403,'Cross-site requests are not allowed.')}
 async function login(req,res){
  if(!config.ready)throw fault(503,'Google sign-in is not configured yet. Public browser practice is available.');
  const verifier=randomBytes(48).toString('base64url');
  cookie(res,'verifier',verifier,600);
  const url=new URL(config.url+'/auth/v1/authorize');
  for(const [key,value] of Object.entries({provider:'google',redirect_to:origin(req)+'/auth/callback',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'s256',scopes:'openid email profile',prompt:'select_account'}))url.searchParams.set(key,value);
  return {url:url.href};
 }
 async function callback(req,res,url){
  const verifier=cookies(req)[prefix+'verifier'];cookie(res,'verifier','',0);
  if(url.searchParams.has('error')||!url.searchParams.get('code')||!verifier||!/^[\w-]{64}$/.test(verifier))throw fault(401,'Google sign-in failed or expired. Please try again.');
  const session=await call('/auth/v1/token?grant_type=pkce',{method:'POST',body:{auth_code:url.searchParams.get('code'),code_verifier:verifier}});
  await call('/auth/v1/user',{token:session.access_token});saveSession(res,session);
 }
 const refreshes=new Map();
 async function authenticate(req,res){
  if(!config.ready)throw fault(503,'Google sign-in is not configured yet.');
  const values=cookies(req);let token=values[prefix+'access'];
  if(token){try{const user=await call('/auth/v1/user',{token});if(!uuid(user?.id))throw fault(401,'Invalid account.');return {user,token}}catch(error){if(error.status!==401)throw error}}
  const refresh=values[prefix+'refresh'];
  if(!refresh){clear(res);throw fault(401,'Please sign in with Google to access your private account.')}
  // Deduplicate concurrent refreshes in a warm instance; Supabase also handles its reuse interval.
  let pending=refreshes.get(refresh);
  if(!pending){pending=call('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:refresh}});refreshes.set(refresh,pending);pending.finally(()=>refreshes.delete(refresh)).catch(()=>{})}
  try{const session=await pending;const user=await call('/auth/v1/user',{token:session.access_token});if(!uuid(user?.id))throw fault(401,'Invalid account.');saveSession(res,session);return {user,token:session.access_token}}
  catch(error){if(error.status!==503){clear(res);throw fault(401,'Your session has expired. Please sign in again.')}throw error}
 }
 async function logout(req,res){
  const token=cookies(req)[prefix+'access'];clear(res);
  if(token&&config.ready)try{await call('/auth/v1/logout?scope=local',{token,method:'POST'})}catch{}
 }
 return {config,call,origin,sameOrigin,login,callback,authenticate,logout,clear};
}

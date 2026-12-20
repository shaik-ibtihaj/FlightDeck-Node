const schema='CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY,kind TEXT,created INTEGER,body TEXT)';
const listSql=`SELECT id,kind,created,body->>'$.name' name,body->>'$.count' count,body->>'$.minutes' minutes,body->>'$.score' score,body->>'$.plus' plus,body->>'$.seconds' seconds FROM records ORDER BY rowid DESC`;
const unavailable=message=>Object.assign(new Error(message),{statusCode:503});

// Turso's HTTPS API keeps the deployment free of native database dependencies.
export async function createRemoteStore(url,token,request=fetch){
 const endpoint=new URL('/v2/pipeline',url.replace(/^libsql:/,'https:'));
 if(endpoint.protocol!=='https:')throw unavailable('TURSO_DATABASE_URL must use libsql:// or https://.');
 const execute=async(sql,args=[])=>{
  const response=await request(endpoint,{
   method:'POST',
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
   signal:AbortSignal.timeout(15000),
   body:JSON.stringify({requests:[{type:'execute',stmt:{sql,args:args.map(value=>typeof value==='number'?{type:'integer',value:String(value)}:{type:'text',value}),want_rows:true}},{type:'close'}]})
  });
  if(!response.ok)throw unavailable('Database connection failed. Check the Turso URL and token in Vercel settings.');
  const data=await response.json(),result=data.results?.[0];
  if(result?.type!=='ok'||result.response?.type!=='execute')throw unavailable('Database request failed. Check the database configuration.');
  const {cols,rows}=result.response.result;
  return rows.map(row=>Object.fromEntries(cols.map((col,i)=>[col.name,row[i].type==='null'?null:row[i].type==='integer'?Number(row[i].value):row[i].value])));
 };
 await execute(schema);
 return {
  list:()=>execute(listSql),
  async get(id){const rows=await execute('SELECT body FROM records WHERE id=?',[id]);return rows[0]?JSON.parse(rows[0].body):undefined},
  save:(kind,record)=>execute('INSERT OR IGNORE INTO records VALUES(?,?,?,?)',[record.id,kind,Date.now(),JSON.stringify(record)])
 };
}

export async function createStore(env){
 if(env.TURSO_DATABASE_URL||env.TURSO_AUTH_TOKEN){
  if(!env.TURSO_DATABASE_URL||!env.TURSO_AUTH_TOKEN)throw unavailable('Set both TURSO_DATABASE_URL and TURSO_AUTH_TOKEN, then redeploy.');
  return createRemoteStore(env.TURSO_DATABASE_URL,env.TURSO_AUTH_TOKEN);
 }
 if(env.VERCEL)throw unavailable('Shared history needs a hosted database. Set TURSO_DATABASE_URL and TURSO_AUTH_TOKEN in Vercel, then redeploy.');
 const {DatabaseSync}=await import('node:sqlite');
 const {mkdirSync}=await import('node:fs');
 const {join}=await import('node:path');
 const dir=env.DATA_DIR||'./data';mkdirSync(dir,{recursive:true});
 const db=new DatabaseSync(join(dir,'flight.sqlite'));db.exec(schema);
 return {
  list:()=>db.prepare(listSql).all(),
  get(id){const row=db.prepare('SELECT body FROM records WHERE id=?').get(id);return row?JSON.parse(row.body):undefined},
  save:(kind,record)=>db.prepare('INSERT OR IGNORE INTO records VALUES(?,?,?,?)').run(record.id,kind,Date.now(),JSON.stringify(record))
 };
}

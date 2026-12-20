import {readdirSync,readFileSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import './vendor.mjs';
const walk=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(item=>item.isDirectory()?walk(dir+'/'+item.name):[dir+'/'+item.name]);
const sources=['app.js','server.js','storage.js',...['lib','public','api','scripts','tests'].flatMap(walk)].filter(path=>/\.(js|mjs)$/.test(path));
for(const file of sources){const result=spawnSync(process.execPath,['--check',file],{encoding:'utf8'});if(result.status!==0)throw Error(file+'\n'+result.stderr)}
const config=JSON.parse(readFileSync('vercel.json','utf8'));
assert.ok(config.functions['api/index.js'].includeFiles.includes('public'));
for(const file of ['public/index.html','public/practice.html','public/app.js','public/practice.js','public/core.js','public/site.css','public/logo.svg','supabase/migrations/001_schema.sql','supabase/migrations/002_operations.sql','.env.example'])assert.ok(existsSync(file),file);
const html=readFileSync('public/index.html','utf8');assert.ok(!/\bon\w+=/.test(html),'Account UI must not contain inline event handlers');
for(const match of html.matchAll(/(?:src|href)="\/([^"]*)"/g))if(match[1]&&!match[1].includes('#'))assert.ok(existsSync('public/'+(match[1]==='practice'?'practice.html':match[1])),match[1]);
for(const file of ['app.js','server.js','lib/handler.js'])assert.ok(!/APP_PASSWORD|WWW-Authenticate|node:sqlite|TURSO_AUTH_TOKEN/.test(readFileSync(file,'utf8')),file+' contains obsolete active integration');
console.log(`Production checks passed: ${sources.length} JavaScript modules, static assets, Vercel function, and migration files.`);

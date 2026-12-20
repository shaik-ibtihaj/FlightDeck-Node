// Optional offline migration utility. Never used by Vercel or an application route.
import {DatabaseSync} from 'node:sqlite';
import {existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const source=resolve(process.argv[2]||'data/flight.sqlite');
if(!existsSync(source))throw Error('No legacy SQLite database was found. Provide its path as the first argument.');
const db=new DatabaseSync(source,{readOnly:true});
const records=db.prepare('SELECT id,kind,created,body FROM records ORDER BY rowid').all().map(row=>({key:'flightdeck:v1:'+row.id,record:{...JSON.parse(row.body),id:row.id,kind:row.kind,created:row.created}}));
db.close();mkdirSync('.backups',{recursive:true});
const destination=resolve('.backups/legacy-browser-records.json');
writeFileSync(destination,JSON.stringify({format:'flight-deck-browser-v1',records},null,2));
console.log(`Exported ${records.length} records to ${destination}. Review the JSON before importing it into an account.`);

import {createServer} from 'node:http';
import handler from './app.js';

const host=process.env.HOST||'127.0.0.1';
if(host!=='127.0.0.1'&&!process.env.APP_PASSWORD)throw Error('Set APP_PASSWORD before network use');
const server=createServer(handler);
server.listen(Number(process.env.PORT||3000),host,()=>console.log('Flight Deck http://'+host+':'+server.address().port));

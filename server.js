import {createServer} from 'node:http';
import handler from './app.js';

const host=process.env.HOST||'127.0.0.1';
const server=createServer(handler);
server.on('error',error=>{console.error(error.code==='EADDRINUSE'?'Port is already in use. Set PORT to an available port.':error.message);process.exitCode=1});
server.listen(Number(process.env.PORT||3000),host,()=>console.log('Flight Deck http://'+host+':'+server.address().port));

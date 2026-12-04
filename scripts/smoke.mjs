import assert from 'node:assert/strict';
import {io} from 'socket.io-client';
import {randomUUID} from 'node:crypto';

const base=process.env.DRAWING_TEST_URL || 'http://127.0.0.1:3001';
assert.equal((await fetch(`${base}/healthz`)).status,200);
const response=await fetch(base);
assert.equal(response.status,200);
const html=await response.text();
const asset=html.match(/(?:src|href)="(\/assets\/[^"\s]+\.js)"/);
assert.ok(asset,'Production HTML must reference an asset under /assets/');
assert.equal((await fetch(new URL(asset[1],base))).status,200);
assert.equal((await fetch(`${base}/server.js`)).status,404);
const room=`deployment-smoke-${randomUUID()}`;
const sockets=[io(base,{transports:['websocket'],reconnection:false,autoConnect:false}),io(base,{transports:['websocket'],reconnection:false,autoConnect:false})];
const once=(socket,event)=>new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>{socket.off(event,onEvent);reject(new Error(`Timed out waiting for ${event}`));},15000);
 function onEvent(data){clearTimeout(timer);resolve(data);}
 socket.once(event,onEvent);
 socket.once('connect_error',error=>{clearTimeout(timer);reject(error);});
});
try{
 await Promise.all(sockets.map(socket=>{const connected=once(socket,'connect');socket.connect();return connected;}));
 for(const socket of sockets)socket.emit('join-room',room);
 // Joining is asynchronous across the two independent WebSocket connections.
 await new Promise(resolve=>setTimeout(resolve,250));
 const received=once(sockets[1],'draw');
 const pathId=randomUUID();
 sockets[0].emit('draw',{roomId:room,pathId,lastX:1,lastY:1,x:2,y:3,color:'#123456',lineWidth:2,tool:'pen'});
 assert.equal((await received).pathId,pathId);
 console.log('Verified static assets, health endpoint and real two-client WebSocket drawing synchronization');
} finally {for(const socket of sockets)socket.disconnect();}

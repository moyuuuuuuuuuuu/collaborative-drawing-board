import { Server } from 'socket.io';
import http from 'http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';

const staticDir = process.env.STATIC_DIR ? path.resolve(process.env.STATIC_DIR) : null;
const mimeTypes = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.woff': 'font/woff', '.woff2': 'font/woff2' };
const server = http.createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end('{"status":"ok"}');
      return;
    }
    if (!staticDir || !['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(404); res.end(); return;
    }
    const filename = path.resolve(staticDir, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!filename.startsWith(staticDir + path.sep)) {
      res.writeHead(403); res.end(); return;
    }
    const info = await stat(filename);
    if (!info.isFile()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, {
      'Content-Type': mimeTypes[path.extname(filename)] || 'application/octet-stream',
      'Content-Length': info.size,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = createReadStream(filename);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end();
  }
});
const io = new Server(server, {
  cors: {
    origin: process.env.PUBLIC_ORIGIN || '*',
    methods: ['GET', 'POST']
  }
});

// 存储每个房间的路径数据
const roomPaths = new Map();

io.on('connection', (socket) => {
  console.log('A user connected:', socket.id);

  socket.on('join-room', (roomId) => {
    socket.join(roomId);
    socket.data.roomId = roomId; // 存储房间 ID 到 socket 对象中
    console.log(`User ${socket.id} joined room: ${roomId}`);

    // 如果房间已有路径数据，发送给新加入的用户
    if (roomPaths.has(roomId)) {
      socket.emit('history-sync', { paths: roomPaths.get(roomId) });
    }
  });

  // 转发绘图数据并更新房间状态
  socket.on('draw', (data) => {
    const roomId = data.roomId || socket.data.roomId;
    if (roomId) {
      socket.to(roomId).emit('draw', { ...data, userId: socket.id });

      // 更新服务器端的路径缓存
      if (!roomPaths.has(roomId)) {
        roomPaths.set(roomId, []);
      }
      const paths = roomPaths.get(roomId);
      let path = paths.find(p => p.id === data.pathId);
      if (!path) {
        path = {
          id: data.pathId,
          userId: data.userId || socket.id,
          points: [{ x: data.lastX, y: data.lastY }],
          color: data.color,
          lineWidth: data.lineWidth,
          tool: data.tool
        };
        paths.push(path);
      }
      path.points.push({ x: data.x, y: data.y });
    }
  });

  // 转发鼠标移动
  socket.on('mouse-move', (data) => {
    const roomId = data.roomId || socket.data.roomId;
    if (roomId) {
      socket.to(roomId).emit('mouse-move', { ...data, userId: socket.id });
    }
  });

  // 转发清除画布
  socket.on('clear', (roomId) => {
    const targetRoom = roomId || socket.data.roomId;
    if (targetRoom) {
      socket.to(targetRoom).emit('clear');
      roomPaths.delete(targetRoom);
    }
  });

  // 转发撤销/重做（通常是完整的 paths 同步）
  socket.on('history-sync', (data) => {
    const roomId = data.roomId || socket.data.roomId;
    if (roomId) {
      socket.to(roomId).emit('history-sync', data);
      // 更新服务器端的完整状态
      if (data.paths) {
        roomPaths.set(roomId, data.paths);
      }
    }
  });

  // 转发绘图结束
  socket.on('draw-end', (data) => {
    const roomId = data.roomId || socket.data.roomId;
    if (roomId) {
      socket.to(roomId).emit('draw-end', { userId: socket.id });
    }
  });

  socket.on('disconnect', () => {
    console.log('User disconnected:', socket.id);
    const roomId = socket.data.roomId;
    if (roomId) {
      socket.to(roomId).emit('user-disconnected', socket.id);

      // 如果房间里没有人了，清理该房间的数据
      const room = io.sockets.adapter.rooms.get(roomId);
      if (!room || room.size === 0) {
        roomPaths.delete(roomId);
        console.log(`Room ${roomId} is empty, data cleared.`);
      }
    } else {
      io.emit('user-disconnected', socket.id);
    }
  });
});
const PORT = process.env.PORT || 3001;
server.listen(PORT, '0.0.0.0', () => {
  // 注意：云端部署后，这里打印 localhost 只是个日志，实际访问地址是云平台给你的 URL
  console.log(`Server is reacting on port: ${PORT}`);
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    io.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10000).unref();
  });
}

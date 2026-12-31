import app from './app.js';
import { env } from './config/env.js';
import { attachChatSocket } from './realtime/chatSocket.js';

const server = app.listen(env.port, () => {
  console.log(`Crema & Co. API running on http://localhost:${env.port}`);
});
// Live chat (SCRUM-123): Socket.IO on the same port, at /api/socket.io.
// SCRUM-169: the file upload route sends its message to the chat through app.get('io').
app.set('io', attachChatSocket(server));

// Sprint 5 (Ulukan, SCRUM-169): the live chat's files over HTTP (req 13, handbook 8.4). Messages
// themselves go over Socket.IO (realtime/chatSocket.js). Contract in docs/API.md "Chat".
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { identify, roomOf } from '../realtime/chatSocket.js';
import * as chatService from '../services/chat.service.js';
import { CHAT_FILE_MAX_MB, CHAT_FILES_DIR, detectFileType, safeFileName } from '../utils/chatFiles.js';
import { badRequest, HttpError, notFound, unauthorized } from '../utils/httpError.js';

// Sets req.viewer like the socket's handshake does: a customer or agent by their login token
// (Authorization), or a guest by the token of their chat (X-Guest-Token). Managers get 403.
export function chatViewer(req, res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  try {
    req.viewer = identify({ token: scheme === 'Bearer' ? token : undefined, guestToken: req.get('X-Guest-Token') });
    if (!req.viewer.user && !req.viewer.guestToken) throw unauthorized();
    next();
  } catch (err) {
    next(err);
  }
}

// Guests can send files without an account, so the disk is protected: 60 per 15 minutes per IP.
export const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  skip: () => env.nodeEnv === 'test',
  handler: (req, res, next) => next(new HttpError(429, 'Too many files sent. Please try again later.')),
});

// Before the upload is read: only someone who may write in this chat gets any further.
export async function checkSender(req, res, next) {
  try {
    await chatService.checkCanSend(req.validatedQuery.conversationId, req.viewer);
    next();
  } catch (err) {
    next(err);
  }
}

// ponytail: the file stays in memory until its type is checked, at most 20 MB each; stream it
// to the disk if the limit ever has to grow.
const readUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: CHAT_FILE_MAX_MB * 1024 * 1024, files: 1, fields: 1 },
  defParamCharset: 'utf8', // file names with ş, ğ, ı
}).single('file');

// Reads the multipart form: the file into req.file, the text into req.body.
export function receiveFile(req, res, next) {
  readUpload(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') {
      return next(new HttpError(413, `The file is too big. The limit is ${CHAT_FILE_MAX_MB} MB.`));
    }
    if (err) return next(badRequest('The file could not be read. Please try again.'));
    if (!req.file) return next(badRequest('Choose a file to send'));
    return next();
  });
}

// POST /chat/attachments?conversationId= : 201 { message }, and message:send to everyone in the chat.
export async function sendFile(req, res, next) {
  try {
    const { buffer, originalname } = req.file;
    const type = detectFileType(buffer);
    if (!type) throw badRequest('Only PDF files, images and videos can be sent');
    const { conversationId } = req.validatedQuery;
    const { conversation, message } = await chatService.sendFile(conversationId, req.viewer, req.body.body, {
      buffer,
      fileName: safeFileName(originalname, type),
      mimeType: type.mimeType,
    });
    req.app.get('io')?.to(roomOf(conversationId)).emit('message:send', { conversation, message });
    res.status(201).json({ message });
  } catch (err) {
    next(err);
  }
}

// Last in the upload route, for every error above. Answering while the upload is still coming in
// cuts the connection, and the browser then never sees the reason; so the rest is read first and
// thrown away.
export function finishUpload(err, req, res, next) {
  if (req.readableEnded) return next(err);
  req.on('end', () => next(err));
  return req.resume();
}

// GET /chat/attachments/:id : the file itself, for the people in the chat.
export async function openFile(req, res, next) {
  try {
    const file = await chatService.getFile(req.params.id, req.viewer);
    // Set only when the file is found, so an error stays a normal JSON answer.
    const headers = {
      'Content-Type': file.mimeType,
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      'Cache-Control': 'private, no-cache',
    };
    res.sendFile(file.storagePath, { root: CHAT_FILES_DIR, headers, cacheControl: false }, (err) => {
      if (!err || res.headersSent) return; // sent, or the client left halfway
      next(err.status === 404 ? notFound('File not found') : err);
    });
  } catch (err) {
    next(err);
  }
}

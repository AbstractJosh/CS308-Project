// Sprint 5 (Ulukan, SCRUM-169): the files of the live chat (req 13): which types are allowed,
// a safe name for them, and where they are kept.
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';

export const CHAT_FILE_MAX_MB = 20;
export const CHAT_FILES_DIR = path.join(env.uploadsDir, 'chat');

const startsWith = (text) => (buffer) => buffer.toString('latin1', 0, text.length) === text;
const textAt = (buffer, from, to) => buffer.toString('latin1', from, to);
// MP4 and MOV start with a "ftyp" box that names the format. M4A sounds and HEIC photos have one
// too, so only the names of video formats count.
const MP4_BRAND = /^(isom|iso[2-9]|mp4[12]|avc1|hvc1|M4V.|MSNV|dash)$/;

// The allowed types by their first bytes. No SVG: it can hold scripts.
const FILE_TYPES = [
  { mimeType: 'application/pdf', extensions: ['.pdf'], matches: startsWith('%PDF-') },
  { mimeType: 'image/jpeg', extensions: ['.jpg', '.jpeg', '.jfif'], matches: startsWith('\xff\xd8\xff') },
  { mimeType: 'image/png', extensions: ['.png'], matches: startsWith('\x89PNG\r\n\x1a\n') },
  { mimeType: 'image/gif', extensions: ['.gif'], matches: startsWith('GIF8') },
  {
    mimeType: 'image/webp',
    extensions: ['.webp'],
    matches: (buffer) => textAt(buffer, 0, 4) === 'RIFF' && textAt(buffer, 8, 12) === 'WEBP',
  },
  {
    mimeType: 'video/mp4',
    extensions: ['.mp4', '.m4v'],
    matches: (buffer) => textAt(buffer, 4, 8) === 'ftyp' && MP4_BRAND.test(textAt(buffer, 8, 12)),
  },
  { mimeType: 'video/quicktime', extensions: ['.mov'], matches: (buffer) => textAt(buffer, 4, 12) === 'ftypqt  ' },
  {
    // WebM and MKV share the first four bytes; the format's name follows in the header.
    mimeType: 'video/webm',
    extensions: ['.webm'],
    matches: (buffer) => startsWith('\x1a\x45\xdf\xa3')(buffer) && textAt(buffer, 4, 64).includes('webm'),
  },
];

// The type of a file from its content, or undefined when the chat does not take it.
export const detectFileType = (buffer) => FILE_TYPES.find((type) => type.matches(buffer));

// The sender's file name without folders or invisible characters, always ending in an
// extension of its real type, so a saved file opens as what it is.
export function safeFileName(name, type) {
  const { name: base, ext } = path.parse(String(name).replace(/\p{C}/gu, ''));
  const known = type.extensions.includes(ext.toLowerCase());
  return `${(known ? base : base + ext).slice(0, 200) || 'file'}${known ? ext : type.extensions[0]}`;
}

// Saves the file under a random name and returns that name (chat_attachments.storage_path).
export async function saveChatFile(buffer) {
  const storagePath = randomUUID();
  await mkdir(CHAT_FILES_DIR, { recursive: true });
  await writeFile(path.join(CHAT_FILES_DIR, storagePath), buffer);
  return storagePath;
}

export const deleteChatFile = (storagePath) => unlink(path.join(CHAT_FILES_DIR, storagePath));

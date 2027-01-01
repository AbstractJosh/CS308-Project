// SCRUM-169 (Ulukan): which files the chat takes. The type comes from the file's first bytes,
// never from its name or from what the browser says.
import { describe, it, expect } from 'vitest';
import { detectFileType, safeFileName } from '../../src/utils/chatFiles.js';

const bytes = (...parts) => Buffer.concat(parts.map((part) => Buffer.from(part)));
const mimeOf = (buffer) => detectFileType(buffer)?.mimeType;
const ftyp = (brand) => bytes([0, 0, 0, 0x18], `ftyp${brand}`, [0, 0, 0, 0]);

describe('detectFileType', () => {
  it.each([
    ['PDF', bytes('%PDF-1.7\n'), 'application/pdf'],
    ['JPEG', bytes([0xff, 0xd8, 0xff, 0xe0]), 'image/jpeg'],
    ['PNG', bytes([0x89], 'PNG\r\n', [0x1a], '\n'), 'image/png'],
    ['GIF', bytes('GIF89a'), 'image/gif'],
    ['WebP', bytes('RIFF', [1, 2, 3, 4], 'WEBPVP8 '), 'image/webp'],
    ['MP4', ftyp('isom'), 'video/mp4'],
    ['MP4 from a phone', ftyp('mp42'), 'video/mp4'],
    ['MOV', ftyp('qt  '), 'video/quicktime'],
    ['WebM', bytes([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x84], 'webm'), 'video/webm'],
  ])('knows a %s', (_, buffer, mimeType) => {
    expect(mimeOf(buffer)).toBe(mimeType);
  });

  it.each([
    ['plain text', bytes('hello')],
    ['an empty file', bytes('')],
    ['HTML', bytes('<!DOCTYPE html><script>alert(1)</script>')],
    ['SVG, which can hold scripts', bytes('<svg xmlns="http://www.w3.org/2000/svg">')],
    ['a Windows program', bytes('MZ', [0x90, 0])],
    ['a ZIP', bytes('PK', [3, 4])],
    ['a WAV sound', bytes('RIFF', [1, 2, 3, 4], 'WAVEfmt ')],
    ['an M4A sound', ftyp('M4A ')],
    ['a HEIC photo, which browsers cannot show', ftyp('heic')],
    ['an MKV', bytes([0x1a, 0x45, 0xdf, 0xa3, 0x42, 0x82, 0x88], 'matroska')],
    ['a PDF header that is not at the start', bytes('x%PDF-1.7')],
  ])('refuses %s', (_, buffer) => {
    expect(detectFileType(buffer)).toBeUndefined();
  });
});

describe('safeFileName', () => {
  const pdf = detectFileType(bytes('%PDF-1.7'));

  it('keeps a normal name, Turkish letters too', () => {
    expect(safeFileName('Fatura şubat.PDF', pdf)).toBe('Fatura şubat.PDF');
  });

  it('adds the real extension when the name says something else', () => {
    expect(safeFileName('invoice.html', pdf)).toBe('invoice.html.pdf');
    expect(safeFileName('invoice', pdf)).toBe('invoice.pdf');
  });

  it('drops folders and invisible characters, and fits the column', () => {
    expect(safeFileName('../../etc/in\u0000vo\u202eice.pdf', pdf)).toBe('invoice.pdf');
    expect(safeFileName('', pdf)).toBe('file.pdf');
    const long = safeFileName(`${'a'.repeat(400)}.pdf`, pdf);
    expect(long.length).toBeLessThanOrEqual(255);
    expect(long.endsWith('.pdf')).toBe(true);
  });
});

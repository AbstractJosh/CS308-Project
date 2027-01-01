// SCRUM-169 (Ulukan): one file in a chat message (docs/API.md "Files in the chat"): an image as a
// preview, a PDF or a video as a link. Both open the file in a new tab.
// Usage: <ChatFile file={message.attachment} guestToken={guestToken} />. guestToken is only for a
// guest's own chat; customers and support agents are known by their login.
import { useEffect, useState } from 'react';
import { FileText, Film } from 'lucide-react';
import { chatApi } from '../api/endpoints.js';
import './ChatFile.css';

const sizeText = (bytes) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export default function ChatFile({ file, guestToken }) {
  const isImage = file.mimeType.startsWith('image/');
  const [imageUrl, setImageUrl] = useState(null);
  const [error, setError] = useState('');

  // The file needs the login (or guest token) header, so <img src> cannot load it by itself.
  useEffect(() => {
    if (!isImage) return undefined;
    let url;
    let gone = false;
    chatApi.openFile(file.id, guestToken).then(
      (blob) => {
        if (gone) return;
        url = URL.createObjectURL(blob);
        setImageUrl(url);
      },
      (err) => !gone && setError(err.message),
    );
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file.id, isImage, guestToken]);

  async function open() {
    setError('');
    // Opened before the download: later the browser would block it as a pop-up.
    const tab = window.open('', '_blank');
    if (!tab) {
      setError('Allow pop-ups for this site to open files');
      return;
    }
    try {
      // Not revoked: a video keeps reading from it while it plays. It goes away with the page.
      tab.location.href = URL.createObjectURL(await chatApi.openFile(file.id, guestToken));
    } catch (err) {
      tab.close();
      setError(err.message);
    }
  }

  const Icon = file.mimeType.startsWith('video/') ? Film : FileText;
  return (
    <div className="chat-file">
      <button
        type="button"
        className={isImage ? 'chat-file-image' : 'chat-file-link'}
        aria-label={`Open ${file.fileName}`}
        onClick={open}
      >
        {isImage ? (
          imageUrl && <img src={imageUrl} alt={file.fileName} />
        ) : (
          <>
            <Icon size={18} strokeWidth={1.5} aria-hidden="true" />
            <span className="chat-file-name">{file.fileName}</span>
            <span className="chat-file-size">{sizeText(file.sizeBytes)}</span>
          </>
        )}
      </button>
      {error && <p className="chat-file-error">{error}</p>}
    </div>
  );
}

import { Download, FileText, FileArchive, FileSpreadsheet, FileAudio, FileVideo, Paperclip } from 'lucide-react';
import type { TicketAttachment } from './attachments';

export function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

function FileIcon({ type }: { type: string }) {
  if (/zip|rar|7z|tar|gzip/.test(type)) return <FileArchive size={16} />;
  if (/sheet|excel|csv/.test(type)) return <FileSpreadsheet size={16} />;
  if (type.startsWith('audio/')) return <FileAudio size={16} />;
  if (type.startsWith('video/')) return <FileVideo size={16} />;
  if (/pdf|text|word|document/.test(type)) return <FileText size={16} />;
  return <Paperclip size={16} />;
}

/** Miniaturas para imagens e cartões de download para os outros arquivos. */
export function AttachmentList({ items }: { items: TicketAttachment[] }) {
  if (!items.length) return null;
  const images = items.filter((a) => a.is_image && a.url);
  const files = items.filter((a) => !a.is_image || !a.url);
  return (
    <div className="ch-attachments">
      {images.length > 0 && (
        <div className="ch-att-images">
          {images.map((a) => (
            <a key={a.id} href={a.url} target="_blank" rel="noreferrer noopener" title={`${a.name} · ${fileSize(a.size_bytes)}`}>
              <img src={a.url} alt={a.name} loading="lazy" />
            </a>
          ))}
        </div>
      )}
      {files.map((a) => (
        <a key={a.id} className="ch-att-file" href={a.url || undefined} target="_blank" rel="noreferrer noopener" download={a.name}>
          <FileIcon type={a.content_type} />
          <span className="ch-att-name">{a.name}</span>
          <small>{fileSize(a.size_bytes)}</small>
          <Download size={14} />
        </a>
      ))}
    </div>
  );
}

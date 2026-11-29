type AttachmentForRichText = {
  id: number;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  type: string;
};

type AttachmentRichTextProps = {
  text: string;
  attachments: AttachmentForRichText[];
};

type ParsedAttachmentToken = {
  fullMatch: string;
  label: string;
  attachmentId: number;
  width?: number;
  isImageSyntax: boolean;
};

const attachmentRegex =
  /(!?)\[([^\]]*)\]\(attachment:(\d+)(?:\?w=(\d+))?\)/g;

function parseAttachmentToken(match: RegExpExecArray): ParsedAttachmentToken {
  return {
    fullMatch: match[0],
    isImageSyntax: match[1] === "!",
    label: match[2],
    attachmentId: Number(match[3]),
    width: match[4] ? Number(match[4]) : undefined,
  };
}

function renderTextChunk(text: string, key: string) {
  if (!text) return null;

  return (
    <pre key={key} className="whitespace-pre-wrap font-sans text-sm leading-6">
      {text}
    </pre>
  );
}

export function AttachmentRichText({
  text,
  attachments,
}: AttachmentRichTextProps) {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = attachmentRegex.exec(text)) !== null) {
    const token = parseAttachmentToken(match);

    if (match.index > lastIndex) {
      parts.push(
        renderTextChunk(text.slice(lastIndex, match.index), `text-${index}`)
      );
    }

    const attachment = attachments.find(
      (item) => item.id === token.attachmentId
    );

    if (!attachment) {
      parts.push(
        <div
          key={`missing-${index}`}
          className="my-3 rounded-md border border-dashed p-3 text-sm text-muted-foreground"
        >
          Missing attachment: #{token.attachmentId}
        </div>
      );

      lastIndex = match.index + token.fullMatch.length;
      index++;
      continue;
    }

    const fileUrl = `/api/files/${attachment.id}`;
    const widthStyle = token.width
      ? { maxWidth: `${token.width}px` }
      : undefined;

    if (attachment.mimeType.startsWith("image/")) {
      parts.push(
        <div key={`attachment-${index}`} className="my-4">
          <a href={fileUrl} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={fileUrl}
              alt={token.label || attachment.fileName}
              style={widthStyle}
              className="max-h-[640px] rounded-md border object-contain"
            />
          </a>
          <div className="mt-1 text-xs text-muted-foreground">
            {token.label || attachment.fileName}
          </div>
        </div>
      );
    } else if (attachment.mimeType.startsWith("video/")) {
      parts.push(
        <div key={`attachment-${index}`} className="my-4">
          <video
            src={fileUrl}
            controls
            style={widthStyle}
            className="max-h-[640px] w-full rounded-md border"
          />
          <div className="mt-1 text-xs text-muted-foreground">
            {token.label || attachment.fileName}
          </div>
        </div>
      );
    } else {
      parts.push(
        <div key={`attachment-${index}`} className="my-4 rounded-md border p-3">
          <div className="text-sm font-medium">
            {token.label || attachment.fileName}
          </div>
          <div className="mt-2">
            <a
              href={fileUrl}
              target="_blank"
              rel="noreferrer"
              className="text-sm underline"
            >
              Open file
            </a>
          </div>
        </div>
      );
    }

    lastIndex = match.index + token.fullMatch.length;
    index++;
  }

  if (lastIndex < text.length) {
    parts.push(renderTextChunk(text.slice(lastIndex), `text-${index}`));
  }

  return <div className="space-y-2">{parts}</div>;
}
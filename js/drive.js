// Google Drive links and shareable viewer links.

const ID = /^[A-Za-z0-9_-]{20,}$/;

/** Extracts a Drive file ID from a link or a bare ID. Returns null if there is none. */
export function parseDriveId(input) {
  const text = String(input || '').trim();
  if (ID.test(text)) return text;
  let url;
  try {
    url = new URL(/^https?:/i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (!/^(drive|docs)\.google\.com$|^drive\.usercontent\.google\.com$/.test(url.hostname)) return null;
  if (/\/folders\//.test(url.pathname)) return null;
  const fromPath = url.pathname.match(/\/d\/([A-Za-z0-9_-]+)/)?.[1];
  const id = fromPath || url.searchParams.get('id');
  return id && ID.test(id) ? id : null;
}

/** Starts a download. Google asks the visitor to sign in if they need to. */
export const downloadUrl = (id) => `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;

/** Drive's own page for the file, which offers "Request access". */
export const fileUrl = (id) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;

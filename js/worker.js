import { parseArchive, ArchiveError } from './archive.js';

self.onmessage = ({ data }) => {
  try {
    self.postMessage({ archive: parseArchive(new Uint8Array(data)) });
  } catch (err) {
    self.postMessage({ error: err instanceof ArchiveError ? err.message : 'This archive could not be read.' });
  }
};

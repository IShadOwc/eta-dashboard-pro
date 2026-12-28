import axios from 'axios';
import API_URL from '../config';

const DEFAULT_CHUNK_SIZE = 5 * 1024 * 1024; // 5 MB na fragment

/**
 * Formatuje liczbę bajtów do czytelnego formatu (np. 14.5 MB, 1.2 GB)
 */
export function formatBytes(bytes, decimals = 1) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

/**
 * Formatuje liczbę sekund do czytelnego czasu pozostałego
 */
export function formatSeconds(seconds) {
  if (!seconds || !isFinite(seconds) || seconds <= 0) return 'kilka sek.';
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const remSec = s % 60;
  return `${mins}m ${remSec}s`;
}

/**
 * Wysyła pojedynczy plik fragmentami (Chunked Upload) z obsługą auto-retry i kalkulacji postępu
 */
export async function uploadFileChunked(file, {
  chunkSize = DEFAULT_CHUNK_SIZE,
  endpoint = '/software/upload/chunk',
  onProgress,
  headers = {},
  signal
} = {}) {
  const token = localStorage.getItem('token');
  const authHeaders = {
    Authorization: token ? `Bearer ${token}` : '',
    ...headers
  };

  const totalSize = file.size;
  const totalChunks = Math.max(1, Math.ceil(totalSize / chunkSize));
  const uploadId = `${Date.now()}_${Math.random().toString(36).substring(2, 9)}_${Math.random().toString(36).substring(2, 9)}`;

  let uploadedBytesBeforeCurrentChunk = 0;
  const startTime = Date.now();
  let activeEndpoint = endpoint || '/software/upload/chunk';

  const fallbackSingleUpload = async () => {
    const singleForm = new FormData();
    singleForm.append('file', file, file.name);
    const querySuffix = endpoint && endpoint.includes('?') ? `?${endpoint.split('?')[1]}` : '';
    const res = await axios.post(`${API_URL}/upload${querySuffix}`, singleForm, {
      headers: {
        ...authHeaders,
        'Content-Type': 'multipart/form-data'
      },
      signal,
      onUploadProgress: (progressEvent) => {
        const currentTotalLoaded = Math.min(totalSize, progressEvent.loaded || 0);
        const elapsedSec = Math.max(0.1, (Date.now() - startTime) / 1000);
        const speed = currentTotalLoaded / elapsedSec;
        const remainingBytes = Math.max(0, totalSize - currentTotalLoaded);
        const eta = speed > 0 ? remainingBytes / speed : 0;
        const percent = totalSize > 0 ? Math.round((currentTotalLoaded / totalSize) * 100) : 0;

        if (onProgress) {
          onProgress({
            file,
            loadedBytes: currentTotalLoaded,
            totalBytes: totalSize,
            percent: Math.min(99, percent),
            speed,
            eta,
            currentChunk: 1,
            totalChunks: 1
          });
        }
      }
    });

    const elapsedSec = Math.max(0.1, (Date.now() - startTime) / 1000);
    const speed = totalSize / elapsedSec;
    if (onProgress) {
      onProgress({
        file,
        loadedBytes: totalSize,
        totalBytes: totalSize,
        percent: 100,
        speed,
        eta: 0,
        currentChunk: 1,
        totalChunks: 1
      });
    }

    const returnedPath = res.data?.filePath || res.data?.file?.file_path || '';
    return {
      original_name: file.name,
      file_path: returnedPath,
      size: totalSize
    };
  };

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
    if (signal && signal.aborted) {
      throw new Error('Przesyłanie zostało przerwane');
    }

    const start = chunkIndex * chunkSize;
    const end = Math.min(start + chunkSize, totalSize);
    const chunkBlob = file.slice(start, end);

    const formData = new FormData();
    formData.append('chunk', chunkBlob, file.name);
    formData.append('uploadId', uploadId);
    formData.append('chunkIndex', String(chunkIndex));
    formData.append('totalChunks', String(totalChunks));
    formData.append('fileName', file.name);

    // Auto-retry do 3 prób na fragment w przypadku problemu z siecią
    let attempt = 0;
    const maxAttempts = 3;
    let success = false;
    let lastError = null;
    let responseData = null;

    while (attempt < maxAttempts && !success) {
      attempt++;
      try {
        const res = await axios.post(`${API_URL}${activeEndpoint}`, formData, {
          headers: {
            ...authHeaders,
            'Content-Type': 'multipart/form-data'
          },
          signal,
          onUploadProgress: (progressEvent) => {
            const currentChunkLoaded = progressEvent.loaded || 0;
            const currentTotalLoaded = Math.min(totalSize, uploadedBytesBeforeCurrentChunk + currentChunkLoaded);
            const elapsedSec = Math.max(0.1, (Date.now() - startTime) / 1000);
            const speed = currentTotalLoaded / elapsedSec; // bajtów/sek
            const remainingBytes = Math.max(0, totalSize - currentTotalLoaded);
            const eta = speed > 0 ? remainingBytes / speed : 0;
            const percent = totalSize > 0 ? Math.round((currentTotalLoaded / totalSize) * 100) : 0;

            if (onProgress) {
              onProgress({
                file,
                loadedBytes: currentTotalLoaded,
                totalBytes: totalSize,
                percent: Math.min(99, percent),
                speed,
                eta,
                currentChunk: chunkIndex + 1,
                totalChunks
              });
            }
          }
        });

        responseData = res.data;
        success = true;
      } catch (err) {
        lastError = err;
        if (signal && signal.aborted) throw err;

        // Jeśli serwer nie ma jeszcze załadowanego nowego endpointu /upload/chunk (404),
        // przełącz automatycznie na działający /software/upload/chunk lub pojedynczy /upload
        if (err?.response?.status === 404 && chunkIndex === 0) {
          if (activeEndpoint !== '/software/upload/chunk') {
            activeEndpoint = '/software/upload/chunk';
            attempt--; // nie zużywaj próby na przełączenie endpointu
            continue;
          } else {
            return await fallbackSingleUpload();
          }
        }

        if (attempt < maxAttempts) {
          await new Promise(r => setTimeout(r, 1000 * attempt));
        }
      }
    }

    if (!success) {
      const errMsg = lastError?.response?.data?.message || lastError?.message || `Błąd podczas przesyłania fragmentu ${chunkIndex + 1}/${totalChunks}`;
      throw new Error(`Plik ${file.name}: ${errMsg}`);
    }

    uploadedBytesBeforeCurrentChunk = end;

    if (chunkIndex === totalChunks - 1 && responseData?.file) {
      if (onProgress) {
        const elapsedSec = Math.max(0.1, (Date.now() - startTime) / 1000);
        const speed = totalSize / elapsedSec;
        onProgress({
          file,
          loadedBytes: totalSize,
          totalBytes: totalSize,
          percent: 100,
          speed,
          eta: 0,
          currentChunk: totalChunks,
          totalChunks
        });
      }
      return responseData.file;
    }
  }

  throw new Error(`Nie udało się ukończyć scalania pliku ${file.name}`);
}


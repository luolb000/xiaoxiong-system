const fs = require('fs/promises');
const path = require('path');

function isHttpUrl(value) {
  return /^https?:\/\//i.test(String(value || ''));
}

function isDataUrl(value) {
  return /^data:/i.test(String(value || ''));
}

function guessMimeType(input) {
  const lower = String(input || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

function toDataUrl(buffer, mimeType) {
  return `data:${mimeType};base64,${buffer.toString('base64')}`;
}

async function loadLocalImageAsDataUrl(filePath) {
  const candidates = path.isAbsolute(filePath)
    ? [filePath]
    : [
        path.resolve(process.cwd(), filePath),
        path.resolve(__dirname, '..', '..', filePath),
        path.resolve(__dirname, '..', '..', '..', filePath)
      ];

  let lastError = null;
  for (const absolutePath of candidates) {
    try {
      const buffer = await fs.readFile(absolutePath);
      return toDataUrl(buffer, guessMimeType(absolutePath));
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error('local_read_failed');
}

async function downloadImageAsDataUrl(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`download failed: ${response.status}`);
  }

  const contentType = response.headers.get('content-type') || guessMimeType(url);
  const arrayBuffer = await response.arrayBuffer();
  return toDataUrl(Buffer.from(arrayBuffer), contentType.split(';')[0]);
}

async function resolveSingleImageInput(input) {
  if (!input) {
    return { ok: false, original: input, reason: 'empty_input' };
  }

  if (isDataUrl(input)) {
    return { ok: true, original: input, resolved: input, source: 'data_url' };
  }

  if (isHttpUrl(input)) {
    try {
      const resolved = await downloadImageAsDataUrl(input);
      return { ok: true, original: input, resolved, source: 'downloaded' };
    } catch (error) {
      return {
        ok: true,
        original: input,
        resolved: input,
        source: 'remote_fallback',
        warning: `download_failed:${error.message}`
      };
    }
  }

  try {
    const resolved = await loadLocalImageAsDataUrl(input);
    return { ok: true, original: input, resolved, source: 'local_file' };
  } catch (error) {
    return {
      ok: true,
      original: input,
      resolved: input,
      source: 'local_fallback',
      warning: `local_read_failed:${error.message}`
    };
  }
}

async function resolveImageInputs(inputs = []) {
  const results = [];
  for (const input of inputs) {
    results.push(await resolveSingleImageInput(input));
  }

  const resolvedInputs = results.filter(item => item.ok && item.resolved).map(item => item.resolved);
  const warnings = results.filter(item => item.warning).map(item => ({
    original: item.original,
    source: item.source,
    warning: item.warning
  }));

  return {
    resolvedInputs,
    warnings,
    details: results
  };
}

module.exports = {
  resolveImageInputs
};

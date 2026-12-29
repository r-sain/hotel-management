import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const host = '127.0.0.1';
const port = Number(process.env.LOCAL_PDF_PORT || 3123);
const pdfRoot = process.env.SHALIMAR_PDF_ROOT
  ? path.resolve(process.env.SHALIMAR_PDF_ROOT)
  : 'C:\\ShalimarGuestPDFs';

const allowedOrigins = new Set([
  'https://hotel-management-six-tau.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

function isAllowedOrigin(origin) {
  if (allowedOrigins.has(origin)) return true;
  try {
    const url = new URL(origin);
    return url.protocol === 'https:' && url.hostname.endsWith('.vercel.app');
  } catch {
    return false;
  }
}

fs.mkdirSync(pdfRoot, { recursive: true });

function setCors(req, res) {
  const origin = req.headers.origin;
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
  }
  if (req.headers['access-control-request-private-network'] === 'true') {
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
  }
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > 12 * 1024 * 1024) {
        reject(new Error('Request is too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function safeGuestId(value) {
  const guestId = String(value || '').trim();
  if (!/^\d+$/.test(guestId)) throw new Error('Guest ID must be numeric');
  return guestId;
}

function serveFile(req, res, relativePath) {
  const decoded = decodeURIComponent(relativePath).replace(/[/\\]+/g, path.sep);
  const filePath = path.resolve(pdfRoot, decoded);
  if (filePath !== pdfRoot && !filePath.startsWith(`${pdfRoot}${path.sep}`)) {
    sendJson(res, 403, { error: 'Invalid file path' });
    return;
  }
  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    sendJson(res, 404, { error: 'PDF not found' });
    return;
  }
  res.writeHead(200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': 'inline',
  });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  setCors(req, res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'GET' && url.pathname === '/health') {
    sendJson(res, 200, { status: 'ok', pdfRoot });
    return;
  }

  if (req.method === 'GET' && url.pathname.startsWith('/files/')) {
    serveFile(req, res, url.pathname.slice('/files/'.length));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/upload') {
    try {
      const body = await readJson(req);
      const guestId = safeGuestId(body.guestId);
      const kind = String(body.kind || 'face');
      if (!['face', 'id'].includes(kind)) {
        sendJson(res, 400, { error: 'Kind must be face or id' });
        return;
      }
      if (
        typeof body.dataUrl !== 'string' ||
        !/^data:application\/pdf;base64,/.test(body.dataUrl)
      ) {
        sendJson(res, 400, { error: 'Expected a PDF data URL' });
        return;
      }
      const bytes = Buffer.from(body.dataUrl.split(',')[1], 'base64');
      if (bytes.length > 8 * 1024 * 1024) {
        sendJson(res, 400, { error: 'PDF is larger than 8 MB' });
        return;
      }

      const guestName = String(body.guestName || `Guest ${guestId}`).trim();
      const checkinDate = String(body.checkinAt || '').slice(0, 10);
      const safeName = guestName
        .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
        .replace(/\s+/g, ' ')
        .replace(/[. ]+$/g, '')
        .replace(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i, 'Guest')
        .slice(0, 90)
        .trim() || `Guest ${guestId}`;
      const datePart = /^\d{4}-\d{2}-\d{2}$/.test(checkinDate)
        ? checkinDate
        : 'unknown-date';
      const folderName = `${safeName} - ${datePart}`.slice(0, 180).trim();
      const filename = `${safeName} - ${datePart}.pdf`.slice(0, 180).trim();

      const guestDir = path.join(pdfRoot, folderName);
      fs.mkdirSync(guestDir, { recursive: true });
      fs.writeFileSync(path.join(guestDir, filename), bytes);

      const reference = `${folderName}/${filename}`;
      sendJson(res, 200, {
        reference,
        url: `http://127.0.0.1:${port}/files/${encodeURI(reference)}`,
      });
    } catch (error) {
      sendJson(res, 400, { error: error.message });
    }
    return;
  }

  sendJson(res, 404, { error: 'Not found' });
});

server.listen(port, host, () => {
  console.log(`Shalimar PDF server running at http://${host}:${port}`);
  console.log(`PDF folder: ${pdfRoot}`);
});

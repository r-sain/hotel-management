import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import { getGuestsCollection, uploadsDir } from './db.js';
import guestsRouter from './routes/guests.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const PORT = process.env.PORT || 3001;

const app = express();
const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);

app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Origin not allowed'));
    }
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type'],
}));
app.use(express.json({ limit: '12mb' }));

// API
app.use('/api/guests', guestsRouter);

// Photos
app.use('/uploads', express.static(uploadsDir));

// Built frontend (production). In dev, Vite serves the UI and proxies /api + /uploads.
const distDir = path.join(rootDir, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^(?!\/(api|uploads)\/).*/, (req, res) =>
    res.sendFile(path.join(distDir, 'index.html')),
  );
}

async function start() {
  await getGuestsCollection();
  app.listen(PORT, () => {
    console.log(`Shalimar API server running at http://localhost:${PORT}`);
  });
}

start().catch(error => {
  console.error('Failed to start Shalimar API:', error.message);
  process.exit(1);
});

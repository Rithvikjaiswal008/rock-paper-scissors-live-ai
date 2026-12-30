'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');

// Candidate locations for the Ultralytics NDJSON dataset on this computer.
const DEFAULT_DATASET_PATHS = [
  process.env.DATASET_PATH,
  path.join(__dirname, 'rock-paper.ndjson'),
  'C:\\Users\\maniv\\OneDrive\\Documents\\Desktop\\rock-paper.ndjson',
].filter(Boolean);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
};

let datasetState = {
  loaded: false,
  sourcePath: null,
  meta: null,
  classNames: { '0': 'Paper', '1': 'Rock', '2': 'Scissors' },
  stats: {
    totalImages: 0,
    labeledImages: 0,
    backgroundImages: 0,
    splits: {},
    classBoxCounts: {},
    singleClassImageCounts: {},
    multiClassImages: 0,
  },
  // Images grouped by single clear class label for fair Rock-Paper-Scissors rounds
  byClass: { '0': [], '1': [], '2': [] },
  // All labeled images (for Explorer / Quiz)
  labeled: [],
  // All images including backgrounds (capped for quick browse if needed)
  all: [],
};

function parseNdjsonFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const lines = raw.split(/\r?\n/);

  let meta = null;
  let classNames = { '0': 'Paper', '1': 'Rock', '2': 'Scissors' };
  const splits = {};
  const classBoxCounts = {};
  const singleClassImageCounts = {};
  const byClass = { '0': [], '1': [], '2': [] };
  const labeled = [];
  const all = [];
  let labeledImages = 0;
  let backgroundImages = 0;
  let multiClassImages = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    let obj;
    try {
      obj = JSON.parse(line);
    } catch {
      continue;
    }

    if (obj.type === 'dataset') {
      meta = obj;
      if (obj.class_names && typeof obj.class_names === 'object') {
        classNames = obj.class_names;
      }
      continue;
    }

    if (obj.type !== 'image') continue;

    const split = obj.split || 'unspecified';
    splits[split] = (splits[split] || 0) + 1;

    const boxes = obj.annotations && Array.isArray(obj.annotations.boxes)
      ? obj.annotations.boxes
      : [];

    const record = {
      id: all.length,
      file: obj.file || '',
      url: obj.url || '',
      width: obj.width || 640,
      height: obj.height || 640,
      split,
      boxes,
    };

    all.push(record);

    if (boxes.length === 0) {
      backgroundImages++;
      continue;
    }

    labeledImages++;
    labeled.push(record);

    const uniqueClasses = new Set();
    for (const box of boxes) {
      const clsId = String(box[0]);
      uniqueClasses.add(clsId);
      classBoxCounts[clsId] = (classBoxCounts[clsId] || 0) + 1;
    }

    if (uniqueClasses.size === 1) {
      const onlyClass = [...uniqueClasses][0];
      singleClassImageCounts[onlyClass] = (singleClassImageCounts[onlyClass] || 0) + 1;
      if (!byClass[onlyClass]) byClass[onlyClass] = [];
      byClass[onlyClass].push(record);
    } else {
      multiClassImages++;
    }
  }

  datasetState = {
    loaded: true,
    sourcePath: filePath,
    meta,
    classNames,
    stats: {
      totalImages: all.length,
      labeledImages,
      backgroundImages,
      splits,
      classBoxCounts,
      singleClassImageCounts,
      multiClassImages,
    },
    byClass,
    labeled,
    all,
  };
}

function loadDefaultDataset() {
  for (const candidate of DEFAULT_DATASET_PATHS) {
    try {
      if (fs.existsSync(candidate)) {
        const start = Date.now();
        parseNdjsonFile(candidate);
        const ms = Date.now() - start;
        console.log(
          `[Dataset] Loaded ${datasetState.stats.totalImages} images (${datasetState.stats.labeledImages} labeled) from ${candidate} in ${ms}ms`
        );
        return true;
      }
    } catch (err) {
      console.warn(`[Dataset] Could not read ${candidate}: ${err.message}`);
    }
  }
  console.warn('[Dataset] No local NDJSON file found at startup. Users can still load one via the browser UI.');
  return false;
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function pickRandom(arr) {
  if (!arr || arr.length === 0) return null;
  return arr[Math.floor(Math.random() * arr.length)];
}

function findClassIdByName(name) {
  const target = String(name || '').toLowerCase();
  for (const [id, label] of Object.entries(datasetState.classNames)) {
    if (String(label).toLowerCase() === target) return id;
  }
  return null;
}

function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;

  if (pathname === '/api/info') {
    return sendJson(res, 200, {
      loaded: datasetState.loaded,
      sourcePath: datasetState.sourcePath,
      meta: datasetState.meta,
      classNames: datasetState.classNames,
      stats: datasetState.stats,
    });
  }

  if (pathname === '/api/random') {
    if (!datasetState.loaded) {
      return sendJson(res, 404, { error: 'No dataset loaded on server.' });
    }
    const moveParam = urlObj.searchParams.get('class');
    const splitParam = urlObj.searchParams.get('split');
    const modeParam = urlObj.searchParams.get('mode'); // 'single' (default) or 'any'

    let pool;
    if (moveParam !== null && moveParam !== '') {
      const clsId = datasetState.classNames[moveParam] !== undefined
        ? moveParam
        : findClassIdByName(moveParam);
      if (clsId === null) {
        return sendJson(res, 400, { error: `Unknown class: ${moveParam}` });
      }
      pool = modeParam === 'any'
        ? datasetState.labeled.filter((r) => r.boxes.some((b) => String(b[0]) === clsId))
        : (datasetState.byClass[clsId] || []);
    } else {
      pool = modeParam === 'any'
        ? datasetState.labeled
        : [].concat(
            datasetState.byClass['0'] || [],
            datasetState.byClass['1'] || [],
            datasetState.byClass['2'] || []
          );
    }

    if (splitParam && splitParam !== 'all') {
      pool = pool.filter((r) => r.split === splitParam);
    }

    const sample = pickRandom(pool);
    if (!sample) {
      return sendJson(res, 404, { error: 'No matching images found for that filter.' });
    }

    const primaryClsId = String(sample.boxes[0][0]);
    return sendJson(res, 200, {
      ...sample,
      primaryClassId: primaryClsId,
      primaryClassName: datasetState.classNames[primaryClsId] || `Class ${primaryClsId}`,
      poolSize: pool.length,
    });
  }

  if (pathname === '/api/browse') {
    if (!datasetState.loaded) {
      return sendJson(res, 404, { error: 'No dataset loaded on server.' });
    }
    const splitParam = urlObj.searchParams.get('split') || 'all';
    const classParam = urlObj.searchParams.get('class') || 'all';
    const includeBg = urlObj.searchParams.get('bg') === '1';
    const offset = Math.max(0, parseInt(urlObj.searchParams.get('offset') || '0', 10) || 0);
    const limit = Math.min(60, Math.max(1, parseInt(urlObj.searchParams.get('limit') || '12', 10) || 12));

    let pool = includeBg ? datasetState.all : datasetState.labeled;
    if (splitParam !== 'all') {
      pool = pool.filter((r) => r.split === splitParam);
    }
    if (classParam !== 'all') {
      if (classParam === 'background') {
        pool = datasetState.all.filter((r) => r.boxes.length === 0 && (splitParam === 'all' || r.split === splitParam));
      } else if (classParam === 'multi') {
        pool = pool.filter((r) => new Set(r.boxes.map((b) => String(b[0]))).size > 1);
      } else {
        const clsId = datasetState.classNames[classParam] !== undefined
          ? classParam
          : findClassIdByName(classParam);
        if (clsId !== null) {
          pool = pool.filter((r) => r.boxes.some((b) => String(b[0]) === clsId));
        }
      }
    }

    const total = pool.length;
    const items = pool.slice(offset, offset + limit).map((r) => ({
      ...r,
      primaryClassId: r.boxes.length ? String(r.boxes[0][0]) : null,
      primaryClassName: r.boxes.length
        ? (datasetState.classNames[String(r.boxes[0][0])] || `Class ${r.boxes[0][0]}`)
        : 'Background',
    }));

    return sendJson(res, 200, { total, offset, limit, items });
  }

  // Reload dataset from an alternate path on the computer
  if (pathname === '/api/load-path' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 100_000) req.destroy();
    });
    req.on('end', () => {
      try {
        const { filePath } = JSON.parse(body || '{}');
        if (!filePath || typeof filePath !== 'string') {
          return sendJson(res, 400, { error: 'Missing filePath.' });
        }
        if (!filePath.toLowerCase().endsWith('.ndjson')) {
          return sendJson(res, 400, { error: 'File must have a .ndjson extension.' });
        }
        if (!fs.existsSync(filePath)) {
          return sendJson(res, 404, { error: `File not found: ${filePath}` });
        }
        parseNdjsonFile(filePath);
        return sendJson(res, 200, {
          loaded: true,
          sourcePath: datasetState.sourcePath,
          meta: datasetState.meta,
          classNames: datasetState.classNames,
          stats: datasetState.stats,
        });
      } catch (err) {
        return sendJson(res, 500, { error: err.message });
      }
    });
    return;
  }

  // Simple same-origin image proxy for Ultralytics CDN in case of browser restrictions
  if (pathname === '/api/image-proxy') {
    const targetUrl = urlObj.searchParams.get('url');
    if (!targetUrl || !/^https:\/\/cdn\.ul\.run\//i.test(targetUrl)) {
      return sendJson(res, 400, { error: 'Only https://cdn.ul.run/ URLs are allowed.' });
    }
    const https = require('https');
    https
      .get(targetUrl, (upstream) => {
        if (upstream.statusCode !== 200) {
          res.writeHead(upstream.statusCode || 502);
          return res.end('Upstream error');
        }
        res.writeHead(200, {
          'Content-Type': upstream.headers['content-type'] || 'image/jpeg',
          'Cache-Control': 'public, max-age=86400',
        });
        upstream.pipe(res);
      })
      .on('error', () => {
        res.writeHead(502);
        res.end('Image fetch failed');
      });
    return;
  }

  sendJson(res, 404, { error: 'API route not found' });
}

function serveStatic(req, res, pathname) {
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const resolved = path.normalize(path.join(PUBLIC_DIR, safePath));

  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.readFile(resolved, (err, data) => {
    if (err) {
      res.writeHead(err.code === 'ENOENT' ? 404 : 500, {
        'Content-Type': 'text/plain; charset=utf-8',
      });
      return res.end(err.code === 'ENOENT' ? 'Not found' : 'Internal server error');
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  });
}

loadDefaultDataset();

const server = http.createServer((req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (urlObj.pathname.startsWith('/api/')) {
    return handleApi(req, res, urlObj);
  }
  serveStatic(req, res, urlObj.pathname);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n================================================`);
  console.log(`  RPS Vision Arena (Ultralytics Dataset Edition)`);
  console.log(`  Open: http://localhost:${PORT}`);
  console.log(`================================================\n`);
});

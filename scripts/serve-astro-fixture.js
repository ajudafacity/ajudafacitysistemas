#!/usr/bin/env node
/**
 * Serve o fixture local em /api/artigos.json para testes do sync Astro.
 *
 * Uso:
 *   node scripts/serve-astro-fixture.js [--port 8765] [--file scripts/fixtures/artigos.json]
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const portArg = process.argv.indexOf('--port');
const fileArg = process.argv.indexOf('--file');
const port = portArg >= 0 ? Number(process.argv[portArg + 1]) : 8765;
const filePath = path.resolve(
  fileArg >= 0
    ? process.argv[fileArg + 1]
    : path.join(__dirname, 'fixtures', 'artigos.json')
);

if (!fs.existsSync(filePath)) {
  console.error(`Fixture não encontrado: ${filePath}`);
  console.error('Gere com: node scripts/generate-astro-fixture.js');
  process.exit(1);
}

const payload = fs.readFileSync(filePath);

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  if (url.pathname === '/api/artigos.json') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(payload);
    return;
  }

  const slugMatch = url.pathname.match(/^\/api\/artigos\/([^/]+)\.json$/);
  if (slugMatch) {
    try {
      const data = JSON.parse(payload.toString('utf8'));
      const article = (data.artigos || []).find((a) => a.slug === decodeURIComponent(slugMatch[1]));
      if (!article) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(article, null, 2));
      return;
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(String(error.message));
      return;
    }
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Fixture Astro em http://127.0.0.1:${port}/api/artigos.json`);
  console.log(`Arquivo: ${filePath}`);
});

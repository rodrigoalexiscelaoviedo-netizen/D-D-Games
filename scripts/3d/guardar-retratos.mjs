// Recibe los retratos de /dev/retratos y los guarda como JPG en la carpeta indicada.
//   node scripts/3d/guardar-retratos.mjs <carpeta>
import http from 'node:http';
import path from 'node:path';
import sharp from 'sharp';

const dir = process.argv[2];
http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', 'http://localhost:5176');
  const name = /^\/([a-z0-9_-]+)$/.exec(req.url ?? '')?.[1];
  if (req.method !== 'POST' || !name) { res.end(); return; }
  const chunks = [];
  req.on('data', (c) => chunks.push(c)).on('end', async () => {
    await sharp(Buffer.from(Buffer.concat(chunks).toString().split(',')[1], 'base64')).jpeg({ quality: 86, mozjpeg: true }).toFile(path.join(dir, `${name}.jpg`));
    res.end('ok');
  });
}).listen(5199, '127.0.0.1', () => console.log('listo'));

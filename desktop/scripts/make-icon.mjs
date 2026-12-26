// يبني أيقونة التطبيق (.ico) من لوجو نطاق الذهبي فوق خلفية كحلي.
// يشغّل: npm run icon
import sharp from 'sharp';
import pngToIco from 'png-to-ico';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const assets = path.join(__dirname, '..', 'assets');
mkdirSync(assets, { recursive: true });

const NAVY = { r: 0x10, g: 0x17, b: 0x25, alpha: 1 };
const CANVAS = 1024;
const LOGO_W = 780; // عرض اللوجو داخل المربّع

const logoSvg = readFileSync(path.join(assets, 'logo.svg'));

const logoPng = await sharp(logoSvg, { density: 300 })
  .resize({ width: LOGO_W, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toBuffer();

const base = await sharp({
  create: { width: CANVAS, height: CANVAS, channels: 4, background: NAVY }
})
  .composite([{ input: logoPng, gravity: 'center' }])
  .png()
  .toBuffer();

// نسخة PNG مرجعية
writeFileSync(path.join(assets, 'icon.png'), await sharp(base).resize(512, 512).png().toBuffer());

// مقاسات الـ ICO
const sizes = [256, 128, 64, 48, 32, 16];
const pngs = await Promise.all(
  sizes.map((s) => sharp(base).resize(s, s).png().toBuffer())
);

const ico = await pngToIco(pngs);
writeFileSync(path.join(assets, 'icon.ico'), ico);

console.log('تم إنشاء assets/icon.ico و assets/icon.png');

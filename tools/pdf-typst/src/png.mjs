// 最小 PNG 编解码：只处理 8 位 RGB 与 RGBA，够用于拼接对照图。
import * as zlib from 'node:zlib';

let crcTable = null;
function crc32(buf) {
  if (!crcTable) {
    crcTable = new Int32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

export class PNG {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = Buffer.alloc(width * height * 3, 255);
  }
  fill(rgb) {
    for (let i = 0; i < this.data.length; i += 3) {
      this.data[i] = rgb[0]; this.data[i + 1] = rgb[1]; this.data[i + 2] = rgb[2];
    }
  }
  blit(other, dx, dy) {
    for (let y = 0; y < this.height; y += 1) {
      for (let x = 0; x < this.width; x += 1) {
        const oy = y + dy; const ox = x + dx;
        if (oy < 0 || oy >= other.height || ox < 0 || ox >= other.width) continue;
        const si = (y * this.width + x) * 3;
        const di = (oy * other.width + ox) * 3;
        other.data[di] = this.data[si];
        other.data[di + 1] = this.data[si + 1];
        other.data[di + 2] = this.data[si + 2];
      }
    }
  }
  encode() {
    const raw = Buffer.alloc((this.width * 3 + 1) * this.height);
    for (let y = 0; y < this.height; y += 1) {
      raw[y * (this.width * 3 + 1)] = 0;
      this.data.copy(raw, y * (this.width * 3 + 1) + 1, y * this.width * 3, (y + 1) * this.width * 3);
    }
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(this.width, 0);
    ihdr.writeUInt32BE(this.height, 4);
    ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      chunk('IDAT', zlib.deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0)),
    ]);
  }
  static decode(input) {
    const buffer = Buffer.from(input.buffer ? input.buffer : input, input.byteOffset || 0, input.byteLength || input.length);
    let offset = 8;
    let width = 0; let height = 0; let bitDepth = 0; let colorType = 0;
    const idat = [];
    while (offset < buffer.length) {
      const len = buffer.readUInt32BE(offset);
      const type = buffer.toString('ascii', offset + 4, offset + 8);
      const data = buffer.subarray(offset + 8, offset + 8 + len);
      if (type === 'IHDR') {
        width = data.readUInt32BE(0); height = data.readUInt32BE(4);
        bitDepth = data[8]; colorType = data[9];
      } else if (type === 'IDAT') idat.push(data);
      else if (type === 'IEND') break;
      offset += 12 + len;
    }
    if (bitDepth !== 8) throw new Error('仅支持 8 位 PNG');
    const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 0 ? 1 : 0;
    if (!channels) throw new Error('仅支持灰度、RGB 与 RGBA');
    const raw = zlib.inflateSync(Buffer.concat(idat));
    const out = new PNG(width, height);
    const stride = width * channels;
    let previous = Buffer.alloc(stride);
    for (let y = 0; y < height; y += 1) {
      const filter = raw[y * (stride + 1)];
      const line = Buffer.from(raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)));
      for (let i = 0; i < stride; i += 1) {
        const a = i >= channels ? line[i - channels] : 0;
        const b = previous[i];
        const c = i >= channels ? previous[i - channels] : 0;
        if (filter === 1) line[i] = (line[i] + a) & 0xff;
        else if (filter === 2) line[i] = (line[i] + b) & 0xff;
        else if (filter === 3) line[i] = (line[i] + ((a + b) >> 1)) & 0xff;
        else if (filter === 4) {
          const p = a + b - c;
          const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
          const pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
          line[i] = (line[i] + pred) & 0xff;
        }
      }
      for (let x = 0; x < width; x += 1) {
        const si = x * channels;
        const di = (y * width + x) * 3;
        if (channels === 1) { out.data[di] = line[si]; out.data[di + 1] = line[si]; out.data[di + 2] = line[si]; }
        else { out.data[di] = line[si]; out.data[di + 1] = line[si + 1]; out.data[di + 2] = line[si + 2]; }
      }
      previous = line;
    }
    return out;
  }
}

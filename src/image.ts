export interface ImageSize {
  width: number;
  height: number;
}

/** Read the pixel size from a PNG, GIF, WebP or JPEG header. */
export function imageSize(data: Buffer): ImageSize | undefined {
  try {
    if (data.toString("latin1", 0, 8) === "\x89PNG\r\n\x1a\n") {
      return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
    }
    if (/^GIF8[79]a$/.test(data.toString("latin1", 0, 6))) {
      return { width: data.readUInt16LE(6), height: data.readUInt16LE(8) };
    }
    if (
      data.toString("latin1", 0, 4) === "RIFF" &&
      data.toString("latin1", 8, 12) === "WEBP"
    ) {
      return webpSize(data);
    }
    if (data.readUInt16BE(0) === 0xffd8) return jpegSize(data);
  } catch (error) {
    // A truncated file runs past the end of the buffer.
    if (!(error instanceof RangeError)) throw error;
  }
  return undefined;
}

function webpSize(data: Buffer): ImageSize | undefined {
  switch (data.toString("latin1", 12, 16)) {
    case "VP8X":
      return { width: data.readUIntLE(24, 3) + 1, height: data.readUIntLE(27, 3) + 1 };
    case "VP8L": {
      const bits = data.readUInt32LE(21);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
    case "VP8 ":
      return {
        width: data.readUInt16LE(26) & 0x3fff,
        height: data.readUInt16LE(28) & 0x3fff,
      };
    default:
      return undefined;
  }
}

function jpegSize(data: Buffer): ImageSize | undefined {
  let at = 2;
  while (at < data.length) {
    if (data.readUInt8(at) !== 0xff) return undefined;
    const marker = data.readUInt8(at + 1);
    if (marker === 0xff) {
      at++; // Padding before a marker.
      continue;
    }
    // Start-of-frame markers hold the size. C4, C8 and CC mean other things.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: data.readUInt16BE(at + 5), width: data.readUInt16BE(at + 7) };
    }
    at += 2 + data.readUInt16BE(at + 2);
  }
  return undefined;
}

/** Bounded header recognition shared with letter image preparation. */
export function rasterImageType(bytes: Buffer): "image/png" | "image/jpeg" {
  const fail = (message: string): never => { throw new Error(message); };
  let width = 0;
  let height = 0;
  let type: "image/png" | "image/jpeg";
  if (bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    type = "image/png";
    if (bytes.toString("ascii", 12, 16) !== "IHDR") fail("invalid PNG header.");
    width = bytes.readUInt32BE(16);
    height = bytes.readUInt32BE(20);
  } else if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    type = "image/jpeg";
    let offset = 2;
    while (offset + 4 <= bytes.length) {
      if (bytes[offset++] !== 0xff) fail("invalid JPEG marker.");
      while (bytes[offset] === 0xff) offset++;
      if (offset + 3 > bytes.length) fail("truncated JPEG marker.");
      const marker = bytes[offset++];
      if (marker === 0xda || marker === 0xd9) break;
      const length = bytes.readUInt16BE(offset);
      if (length < 2 || offset + length > bytes.length) fail("invalid JPEG segment.");
      if ([0xc0, 0xc1, 0xc2].includes(marker)) {
        if (length < 8) fail("invalid JPEG dimensions.");
        height = bytes.readUInt16BE(offset + 3);
        width = bytes.readUInt16BE(offset + 5);
        break;
      }
      offset += length;
    }
  } else {
    return fail("only PNG and JPEG raster images are supported.");
  }
  if (!width || !height || width > 8192 || height > 8192 || width * height > 16_000_000) {
    fail("image dimensions are invalid or exceed the 16 megapixel / 8192 pixel limit.");
  }
  return type;
}

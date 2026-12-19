import * as THREE from 'three';

interface Ktx2Format {
  format: THREE.CompressedPixelFormat;
  extension: string;
  srgb: boolean;
}

/** Block-compressed formats the game ships, keyed by Vulkan format number. */
const FORMATS: Record<number, Ktx2Format> = {
  133: { format: THREE.RGBA_S3TC_DXT1_Format, extension: 'WEBGL_compressed_texture_s3tc', srgb: false },
  134: { format: THREE.RGBA_S3TC_DXT1_Format, extension: 'WEBGL_compressed_texture_s3tc_srgb', srgb: true },
  137: { format: THREE.RGBA_S3TC_DXT5_Format, extension: 'WEBGL_compressed_texture_s3tc', srgb: false },
  138: { format: THREE.RGBA_S3TC_DXT5_Format, extension: 'WEBGL_compressed_texture_s3tc_srgb', srgb: true },
  145: { format: THREE.RGBA_BPTC_Format, extension: 'EXT_texture_compression_bptc', srgb: false },
  146: { format: THREE.RGBA_BPTC_Format, extension: 'EXT_texture_compression_bptc', srgb: true },
};

const MAGIC = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a];

/** Reads a plain (not supercompressed) block-compressed KTX2 file into a three.js texture. */
export function ktx2ToTexture(
  buffer: ArrayBuffer,
  hasExtension: (name: string) => boolean,
): THREE.CompressedTexture | null {
  if (buffer.byteLength < 80) return null;
  const bytes = new Uint8Array(buffer);
  if (!MAGIC.every((b, i) => bytes[i] === b)) return null;

  const view = new DataView(buffer);
  const vkFormat = view.getUint32(12, true);
  const width = view.getUint32(20, true);
  const height = view.getUint32(24, true);
  const levels = Math.max(view.getUint32(40, true), 1);
  const supercompression = view.getUint32(44, true);
  const info = FORMATS[vkFormat];
  if (!info || supercompression !== 0 || !hasExtension(info.extension)) return null;

  const mipmaps: THREE.CompressedTextureMipmap[] = [];
  for (let level = 0; level < levels; level++) {
    const entry = 80 + level * 24;
    const offset = Number(view.getBigUint64(entry, true));
    const length = Number(view.getBigUint64(entry + 8, true));
    if (offset + length > buffer.byteLength) return null;
    mipmaps.push({
      data: new Uint8Array(buffer, offset, length),
      width: Math.max(width >> level, 1),
      height: Math.max(height >> level, 1),
    });
  }

  const texture = new THREE.CompressedTexture(mipmaps, width, height, info.format);
  texture.minFilter = mipmaps.length > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  texture.colorSpace = info.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

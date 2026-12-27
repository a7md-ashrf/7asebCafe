import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { parseImageDataUrl } from "../../../shared/catalog";
import { ValidationError } from "../../../shared/errors";

const PRODUCT_MEDIA_SUBDIR = "products";
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function productImageUrl(fileName: string | null): string | null {
  return fileName ? `/media/${PRODUCT_MEDIA_SUBDIR}/${encodeURIComponent(fileName)}` : null;
}

export async function saveProductImage(
  mediaDir: string,
  input: unknown,
): Promise<{ fileName: string }> {
  const parsed = parseImageDataUrl(input);
  const buffer = Buffer.from(parsed.base64, "base64");

  if (buffer.length < 1 || buffer.length > MAX_IMAGE_BYTES) {
    throw new ValidationError([
      { field: "dataUrl", message: "Image must be between 1 byte and 5 MB" },
    ]);
  }

  const productsDir = path.join(path.resolve(mediaDir), PRODUCT_MEDIA_SUBDIR);
  fs.mkdirSync(productsDir, { recursive: true });
  const fileName = `${randomUUID()}.webp`;
  const destination = path.join(productsDir, fileName);

  try {
    await sharp(buffer, { failOn: "error", limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: 800, height: 800, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toFile(destination);
  } catch {
    fs.rmSync(destination, { force: true });
    throw new ValidationError([
      { field: "dataUrl", message: "Image must be a valid PNG, JPEG, or WebP file" },
    ]);
  }

  return { fileName };
}

export function deleteProductImageFile(mediaDir: string, fileName: string | null): void {
  if (!fileName) return;

  const productsDir = path.resolve(mediaDir, PRODUCT_MEDIA_SUBDIR);
  const target = path.resolve(productsDir, path.basename(fileName));
  if (path.dirname(target) !== productsDir) return;
  fs.rmSync(target, { force: true });
}

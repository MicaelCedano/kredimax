import sharp from "sharp";

export const MAX_PHOTO_UPLOAD_BYTES = 8 * 1024 * 1024;
const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function isSameOriginPhotoRequest(request: Request) {
  try {
    const origin = new URL(request.headers.get("origin") ?? "");
    return ["http:", "https:"].includes(origin.protocol) && origin.host === request.headers.get("host");
  } catch { return false; }
}

export async function prepareCustomerPhoto(bytes: Buffer, contentType: string) {
  if (!PHOTO_TYPES.has(contentType) || bytes.length === 0 || bytes.length > MAX_PHOTO_UPLOAD_BYTES) {
    throw new Error("Selecciona una imagen JPG, PNG o WebP de hasta 8 MB.");
  }
  const image = sharp(bytes, { limitInputPixels: 25_000_000, failOn: "warning" });
  const metadata = await image.metadata();
  if (!["jpeg", "png", "webp"].includes(metadata.format ?? "") || (metadata.pages ?? 1) > 1) throw new Error("La foto debe ser una imagen fija válida.");
  const photo = await image.rotate().resize(640, 640, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  if (photo.length > 1024 * 1024) throw new Error("La imagen es demasiado grande. Elige otra foto.");
  return photo;
}

/**
 * Cuts the holder's portrait out of a photographed/scanned cédula. The Dominican card always prints the
 * portrait in the same spot (left side), so a fixed proportional crop is used instead of face detection.
 * Returns null when the file is not a usable landscape card image (e.g. a PDF).
 */
export async function extractCedulaPortrait(bytes: Buffer) {
  try {
    const oriented = await sharp(bytes, { limitInputPixels: 50_000_000, failOn: "none" }).rotate().toBuffer({ resolveWithObject: true });
    const { width, height, pages } = { ...oriented.info, pages: 1 };
    if (!width || !height || (pages ?? 1) > 1 || width < 400 || width < height * 1.2) return null;
    const left = Math.round(width * 0.035), top = Math.round(height * 0.2);
    const cropWidth = Math.round(width * 0.33), cropHeight = Math.round(height * 0.64);
    const photo = await sharp(oriented.data)
      .extract({ left, top, width: cropWidth, height: cropHeight })
      .resize(480, 480, { fit: "cover", position: "top" }).webp({ quality: 82 }).toBuffer();
    return photo.length <= 1024 * 1024 ? photo : null;
  } catch { return null; }
}

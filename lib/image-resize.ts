const MAX_DIMENSION = 1280;
const JPEG_QUALITY = 0.8;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024; // 3 MB
const MAX_RAW_INPUT_BYTES = 25 * 1024 * 1024; // 25 MB pre-decode cap
const ALLOWED_INPUT_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

function isHeicOrHeif(file: File): boolean {
  const mime = file.type.split(";")[0].trim().toLowerCase();
  if (mime === "image/heic" || mime === "image/heif") return true;
  return /\.(heic|heif)$/i.test(file.name);
}

/**
 * Resizes an image file in the browser so its longest side is at most 1280px
 * and encodes it as JPEG (~0.8 quality) to save mobile data and stay under upload limits.
 */
export async function compressImageForUpload(file: File): Promise<File> {
  const mime = file.type.split(";")[0].trim().toLowerCase();
  if (mime === "image/svg+xml" || /\.svg$/i.test(file.name)) {
    throw new Error(
      "SVG images are not supported. Please upload a photo (JPEG, PNG, or WebP)."
    );
  }
  if (mime && !ALLOWED_INPUT_MIMES.has(mime)) {
    throw new Error(
      "Unsupported image format. Please upload a JPEG, PNG, or WebP photo."
    );
  }
  if (file.size > MAX_RAW_INPUT_BYTES) {
    throw new Error("Image file is too large (max 25 MB before compression).");
  }

  let source: ImageBitmap | HTMLImageElement;
  let width: number;
  let height: number;
  let bitmapUrl: string | null = null;
  let isBitmap = false;

  try {
    if (typeof createImageBitmap === "function") {
      try {
        const bitmap = await createImageBitmap(file, {
          imageOrientation: "from-image",
        });
        source = bitmap;
        width = bitmap.width;
        height = bitmap.height;
        isBitmap = true;
      } catch {
        bitmapUrl = URL.createObjectURL(file);
        const img = await loadImage(bitmapUrl);
        source = img;
        width = img.naturalWidth || img.width;
        height = img.naturalHeight || img.height;
      }
    } else {
      bitmapUrl = URL.createObjectURL(file);
      const img = await loadImage(bitmapUrl);
      source = img;
      width = img.naturalWidth || img.width;
      height = img.naturalHeight || img.height;
    }
  } catch (err) {
    if (isHeicOrHeif(file) && file.size <= MAX_IMAGE_BYTES) {
      return file;
    }
    throw err instanceof Error ? err : new Error("Failed to decode image");
  }

  try {
    if (!width || !height) {
      throw new Error("Invalid image dimensions");
    }

    const scale = Math.min(1, MAX_DIMENSION / Math.max(width, height));
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      if (file.size <= MAX_IMAGE_BYTES) return file;
      throw new Error("Image exceeds 3 MB limit and could not be compressed.");
    }
    ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY)
    );
    if (!blob) {
      if (file.size <= MAX_IMAGE_BYTES) return file;
      throw new Error("Image exceeds 3 MB limit and could not be compressed.");
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "photo";
    const compressedFile = new File([blob], `${baseName}.jpg`, {
      type: "image/jpeg",
    });

    if (compressedFile.size > MAX_IMAGE_BYTES) {
      throw new Error("Compressed image exceeds the 3 MB size limit.");
    }

    return compressedFile;
  } finally {
    if (isBitmap && "close" in source) {
      (source as ImageBitmap).close();
    }
    if (bitmapUrl) {
      URL.revokeObjectURL(bitmapUrl);
    }
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to load image"));
    img.src = src;
  });
}

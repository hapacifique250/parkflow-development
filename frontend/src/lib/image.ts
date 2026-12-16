const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"])
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024 // 5 MiB backend PHOTO_MAX_BYTES default
const MAX_DIMENSION = 1600

export interface PreparedPhoto {
  file: File
  previewUrl: string
  originalBytes: number
  finalBytes: number
  width: number
  height: number
}

/**
 * Validates and optionally resizes/compresses an image file on the client before uploading.
 * Matches backend constraints: JPEG/PNG/WebP, max 1600px longest side, max 5 MiB.
 */
export async function prepareVehiclePhoto(inputFile: File): Promise<PreparedPhoto> {
  if (!ALLOWED_MIME_TYPES.has(inputFile.type)) {
    throw new Error("Photo must be a JPEG, PNG, or WebP image.")
  }

  const objectUrl = URL.createObjectURL(inputFile)

  try {
    const img = await loadImage(objectUrl)
    const { width, height } = fitDimensions(img.naturalWidth, img.naturalHeight, MAX_DIMENSION)

    // Compress/resize via canvas if larger than max dimension or > 1.2 MB
    if (
      img.naturalWidth > MAX_DIMENSION ||
      img.naturalHeight > MAX_DIMENSION ||
      inputFile.size > 1_200_000
    ) {
      const canvas = document.createElement("canvas")
      canvas.width = width
      canvas.height = height
      const ctx = canvas.getContext("2d")
      if (ctx) {
        ctx.drawImage(img, 0, 0, width, height)
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", 0.82)
        )
        if (blob && blob.size <= MAX_UPLOAD_BYTES) {
          const compressed = new File(
            [blob],
            inputFile.name.replace(/\.[^.]+$/, "") + ".jpg",
            { type: "image/jpeg" }
          )
          URL.revokeObjectURL(objectUrl)
          return {
            file: compressed,
            previewUrl: URL.createObjectURL(compressed),
            originalBytes: inputFile.size,
            finalBytes: compressed.size,
            width,
            height,
          }
        }
      }
    }

    if (inputFile.size > MAX_UPLOAD_BYTES) {
      throw new Error("Photo exceeds the 5 MB upload limit even after compression.")
    }

    return {
      file: inputFile,
      previewUrl: objectUrl,
      originalBytes: inputFile.size,
      finalBytes: inputFile.size,
      width: img.naturalWidth,
      height: img.naturalHeight,
    }
  } catch (err) {
    URL.revokeObjectURL(objectUrl)
    throw err
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error("Selected file is not a readable image."))
    img.src = src
  })
}

function fitDimensions(w: number, h: number, maxDim: number): { width: number; height: number } {
  if (w <= maxDim && h <= maxDim) return { width: w, height: h }
  if (w >= h) {
    return { width: maxDim, height: Math.max(1, Math.round((h / w) * maxDim)) }
  }
  return { width: Math.max(1, Math.round((w / h) * maxDim)), height: maxDim }
}

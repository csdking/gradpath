interface ImageCompressionOptions {
  maxWidth: number;
  quality: number;
  decodeError?: string;
}

export async function compressImageToDataUrl(
  file: Blob,
  { maxWidth, quality, decodeError = "图片加载失败" }: ImageCompressionOptions,
): Promise<string> {
  if (!Number.isSafeInteger(maxWidth) || maxWidth < 1) {
    throw new RangeError("图片宽度上限必须为正整数");
  }
  if (!Number.isFinite(quality) || quality < 0 || quality > 1) {
    throw new RangeError("图片质量必须在 0 到 1 之间");
  }

  const source = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reader.onabort = () => reject(new Error("文件读取失败"));
    reader.readAsDataURL(file);
  });
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const input = new Image();
    input.onload = () => resolve(input);
    input.onerror = () => reject(new Error(decodeError));
    input.src = source;
  });

  const scale = Math.min(1, maxWidth / image.naturalWidth);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 初始化失败");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const encoded = canvas.toDataURL("image/jpeg", quality);
  if (!encoded.startsWith("data:image/jpeg;")) throw new Error("图片压缩失败");
  return encoded;
}

const LIMIT = 3 * 1024 * 1024;
export async function compressImage(input: File): Promise<File> {
  if (input.size > 50 * 1024 * 1024) throw new Error('这张图片超过 50 MB，请选择较小的原图。');
  if (!input.type.startsWith('image/') && !/\.(heic|heif|jpe?g|png|webp)$/i.test(input.name)) throw new Error('请选择 JPG、PNG、WebP 或 HEIC 图片。');
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(input, { imageOrientation: 'from-image' }); }
  catch {
    if (!/heic|heif/i.test(input.type + input.name)) throw new Error('图片无法读取，请换一张 JPG、PNG 或 WebP 图片。');
    const { default: heic2any } = await import('heic2any');
    const decoded = await heic2any({ blob: input, toType: 'image/jpeg', quality: 0.92 });
    bitmap = await createImageBitmap(Array.isArray(decoded) ? decoded[0] : decoded);
  }
  try {
    if (input.size <= LIMIT && ['image/jpeg', 'image/png', 'image/webp'].includes(input.type) && Math.max(bitmap.width, bitmap.height) <= 4096) return input;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('浏览器无法压缩图片，请更换浏览器重试。');
    let maxEdge = 2560;
    while (maxEdge >= 640) {
      const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.fillStyle = '#ffffff'; context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.92, 0.82, 0.7, 0.58]) {
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (blob && blob.size <= LIMIT) return new File([blob], input.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
      }
      maxEdge = Math.floor(maxEdge * 0.75);
    }
    throw new Error('图片未能压缩到 3 MB 以内，请换一张图片。');
  } finally { bitmap.close(); }
}

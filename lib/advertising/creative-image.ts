export const maxCreativeImageBytes = 3 * 1024 * 1024;
export const creativeImageTypes = ["image/jpeg", "image/png", "image/webp"];

export async function prepareCreativeImage(file: File) {
  if (!file.size || file.size > maxCreativeImageBytes) {
    throw new Error("3MB以下の画像を選んでください。");
  }

  let data: ArrayBuffer;
  try {
    data = await file.arrayBuffer();
  } catch {
    throw new Error("画像を読み込めませんでした。端末に保存した画像を選び直してください。");
  }

  const bytes = new Uint8Array(data);
  let type: string;
  if ([255, 216, 255].every((byte, index) => bytes[index] === byte)) {
    type = "image/jpeg";
  } else if ([137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte)) {
    type = "image/png";
  } else if ([82, 73, 70, 70].every((byte, index) => bytes[index] === byte) &&
    [87, 69, 66, 80].every((byte, index) => bytes[index + 8] === byte)) {
    type = "image/webp";
  } else {
    throw new Error("JPEG・PNG・WebPの画像を選んでください。");
  }

  // A mobile picker may hand out a temporary file that the browser can no longer read at submit time.
  return new File([data], file.name, { type });
}

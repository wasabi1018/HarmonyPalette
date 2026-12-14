import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { maxCreativeImageBytes, prepareCreativeImage } from "./creative-image";

test("snapshots a picker file for later preview and multipart upload", async () => {
  const bytes = await readFile("public/advertising/sample-cafe.webp");
  const picked = new File([bytes], "sample-cafe.webp", { type: "application/octet-stream" });
  const prepared = await prepareCreativeImage(picked);
  Object.defineProperty(picked, "arrayBuffer", { value: () => Promise.reject(new Error("picker file unavailable")) });

  const form = new FormData();
  form.set("image", prepared);
  const request = new Request("https://localhost/api/admin/advertising/creative", { method: "POST", body: form });
  const upload = (await request.formData()).get("image");

  assert.ok(upload instanceof File);
  assert.equal(upload.type, "image/webp");
  assert.deepEqual(Buffer.from(await upload.arrayBuffer()), bytes);
});

test("reports unavailable, oversized, and unsupported images before upload", async () => {
  const unavailable = new File(["temporary"], "photo.jpg");
  Object.defineProperty(unavailable, "arrayBuffer", { value: () => Promise.reject(new Error("picker file unavailable")) });

  await assert.rejects(prepareCreativeImage(unavailable), /画像を読み込めませんでした/);
  await assert.rejects(prepareCreativeImage(new File([new Uint8Array(maxCreativeImageBytes + 1)], "large.jpg")), /3MB以下/);
  await assert.rejects(prepareCreativeImage(new File(["not an image"], "photo.jpg", { type: "image/jpeg" })), /JPEG・PNG・WebP/);
});

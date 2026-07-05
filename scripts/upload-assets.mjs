/*
 * One-shot: upload rescued Manus CDN assets to R2 under multiplayer/legacy/.
 * Creds come from env (AWS_ENDPOINT_URL, AWS_BUCKET_NAME, AWS_ACCESS_KEY_ID,
 * AWS_SECRET_ACCESS_KEY). Idempotent: re-running overwrites identical keys.
 *
 *   node scripts/upload-assets.mjs <dir-with-assets>
 */
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { readdir, readFile } from "node:fs/promises";
import { extname, join } from "node:path";

const dir = process.argv[2];
if (!dir) {
  console.error("usage: node scripts/upload-assets.mjs <dir>");
  process.exit(1);
}

const TYPES = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

const client = new S3Client({
  region: process.env.AWS_REGION || "auto",
  endpoint: process.env.AWS_ENDPOINT_URL,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

const bucket = process.env.AWS_BUCKET_NAME;
const files = (await readdir(dir)).filter((f) => TYPES[extname(f).toLowerCase()]);
console.log(`Uploading ${files.length} files to ${bucket}/multiplayer/legacy/`);

let done = 0;
for (const file of files) {
  const body = await readFile(join(dir, file));
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: `multiplayer/legacy/${file}`,
      Body: body,
      ContentType: TYPES[extname(file).toLowerCase()],
      CacheControl: "public, max-age=31536000, immutable",
    })
  );
  done++;
  console.log(`${done}/${files.length} ${file}`);
}
console.log("done");

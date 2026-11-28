import {
  S3Client,
  HeadObjectCommand,
  PutObjectCommand
} from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";

const IMAGE_DIR = "images/products";
const MANIFEST_FILE = "src/data/image-manifest.json";

async function collectWebp(directory) {
  const entries = await readdir(directory, { withFileTypes: true }).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });

  const files = [];
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collectWebp(fullPath));
    else if (entry.isFile() && path.extname(entry.name).toLowerCase() === ".webp") {
      files.push(fullPath);
    }
  }
  return files;
}

async function main() {
  await mkdir(path.dirname(MANIFEST_FILE), { recursive: true });
  const files = await collectWebp(IMAGE_DIR);
  const manifest = {};

  if (files.length === 0) {
    await writeFile(MANIFEST_FILE, "{}\n");
    console.log("No WebP files found. Empty image manifest generated.");
    return;
  }

  const {
    R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY,
    R2_BUCKET_NAME,
    R2_PUBLIC_BASE_URL
  } = process.env;

  const required = {
    R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY,
    R2_BUCKET_NAME,
    R2_PUBLIC_BASE_URL
  };

  const missing = Object.entries(required)
    .filter(([, value]) => !value)
    .map(([key]) => key);

  if (missing.length) {
    throw new Error(
      `WebP images exist but R2 environment variables are missing: ${missing.join(", ")}`
    );
  }

  const client = new S3Client({
    region: "auto",
    endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: R2_ACCESS_KEY_ID,
      secretAccessKey: R2_SECRET_ACCESS_KEY
    }
  });

  const baseUrl = R2_PUBLIC_BASE_URL.replace(/\/+$/, "");

  for (const file of files) {
    const body = await readFile(file);
    const validWebp =
      body.length >= 12 &&
      body.toString("ascii", 0, 4) === "RIFF" &&
      body.toString("ascii", 8, 12) === "WEBP";

    if (!validWebp) throw new Error(`Invalid WebP file: ${file}`);

    const relative = path.relative(IMAGE_DIR, file).split(path.sep).join("/");
    const parsed = path.posix.parse(relative);
    const hash = createHash("sha256").update(body).digest("hex").slice(0, 12);
    const stem = parsed.dir ? `${parsed.dir}/${parsed.name}` : parsed.name;
    const key = `products/${stem}-${hash}.webp`;

    let exists = false;
    try {
      await client.send(new HeadObjectCommand({
        Bucket: R2_BUCKET_NAME,
        Key: key
      }));
      exists = true;
    } catch (error) {
      const status = error?.$metadata?.httpStatusCode;
      if (status !== 404 && error?.name !== "NotFound" && error?.name !== "NoSuchKey") {
        throw error;
      }
    }

    if (!exists) {
      await client.send(new PutObjectCommand({
        Bucket: R2_BUCKET_NAME,
        Key: key,
        Body: body,
        ContentType: "image/webp",
        CacheControl: "public, max-age=31536000, immutable"
      }));
      console.log(`Uploaded ${key}`);
    } else {
      console.log(`Already stored ${key}`);
    }

    const encodedKey = key.split("/").map(encodeURIComponent).join("/");
    manifest[relative] = `${baseUrl}/${encodedKey}`;
  }

  await writeFile(MANIFEST_FILE, JSON.stringify(manifest, null, 2) + "\n");
  console.log(`Image manifest generated for ${files.length} WebP file(s).`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

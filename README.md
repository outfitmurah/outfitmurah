# Outfit Murah — Astro SSG

Static affiliate storefront built with Astro and deployed to Vercel.

## Image publishing flow

1. Prepare and optimize product images locally as WebP.
2. Upload files to `images/products/` using GitHub web upload or GitHub Desktop.
3. Push/commit to the production branch.
4. Vercel starts a deployment from the GitHub integration.
5. The Vercel build command runs `scripts/sync-images-to-r2.mjs` before `astro build`.
6. The script uploads only content-hash objects that are not already in R2 and generates `src/data/image-manifest.json` for that build.

Images are stored in R2, not in the Vercel deployment output. The repository keeps the optimized source WebP files so they remain versioned and editable.

## Local development

Requires Node.js 22 or newer.

```bash
npm install
npm run dev
```

A local build with product images requires the R2 environment variables below. If there are no WebP files in `images/products/`, the image sync step creates an empty manifest and the build can continue without R2 credentials.

## Vercel setup

Import `outfitmurah/outfitmurah` into Vercel, select the `main` production branch, and use:

- Framework preset: Astro
- Build command: `npm run build`
- Output directory: `dist`
- Install command: `npm install`
- Node.js version: 22.x

Keep Vercel's normal Git integration enabled. Do not add a second deployment workflow: the R2 sync is part of the Vercel build and runs before Astro generates the static pages.

## Required Vercel environment variables

Add these under Project Settings → Environment Variables. Apply them to Production and Preview as appropriate.

- `R2_ACCOUNT_ID`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_BUCKET_NAME` (usually `affiliate-images`)
- `R2_PUBLIC_BASE_URL` (public base URL for the bucket)

Never use a `PUBLIC_` prefix for R2 credentials. Never commit real credentials to GitHub.

## Cloudflare R2 domain note

The default `*.vercel.app` hostname cannot be used as a custom domain for an R2 bucket. For initial testing, enable the R2 development URL and set `R2_PUBLIC_BASE_URL` to that URL. The development URL is not the recommended production image delivery path and does not provide Cloudflare Cache.

For production image caching, use a domain you own and connect a subdomain such as `img.example.com` to the R2 bucket as a Cloudflare Custom Domain.

## Product data

Edit `src/data/products.json`. Each product can use:

```json
{
  "slug": "contoh-produk",
  "name": "Nama Produk",
  "category": "Kategori",
  "description": "Deskripsi produk",
  "price": "Rp99.000",
  "image": "SKU001.webp",
  "affiliateUrl": "https://example.com/affiliate-link"
}
```

The `image` value must match a filename under `images/products/`. The generated image manifest resolves that filename to its versioned R2 URL.

## Image naming

Use unique product filenames, preferably SKU-based:

- `SKU001.webp`
- `SKU001-2.webp`
- `SKU002.webp`

When an image is replaced, its content hash changes, producing a new R2 object URL. Old objects are intentionally not deleted automatically.

# Media CDN Architecture

## 1. Overview

The Media CDN service provides upload, storage, transformation, optimization, and global delivery of images, videos, and documents. It is designed to handle multi-tenant workloads with tenant quotas, automatic optimization, and edge delivery.

### Core Capabilities

- **Storage**: Cloudflare R2 (S3-compatible, zero egress fees)
- **Delivery**: Cloudflare CDN (330+ edge locations)
- **Transformations**: On-the-fly image resizing, cropping, format conversion
- **Optimization**: Auto WebP/AVIF conversion, quality optimization, responsive images
- **Video**: Storage and streaming (HLS/DASH)
- **Documents**: PDF preview generation
- **Multi-tenant**: Quotas, isolation, usage tracking

---

## 2. Architecture

```
Upload Flow:
┌──────────┐    ┌───────────┐    ┌──────────┐    ┌───────────┐
│ Uploader │───▶│ API       │───▶│ Media    │───▶│ Object    │
│ (Browser)│    │ Gateway   │    │ Service  │    │ Storage   │
│  /Admin  │    │           │    │ (Go)     │    │ (R2/S3)   │
└──────────┘    └───────────┘    └────┬─────┘    └─────┬─────┘
                                      │                 │
                                      │          ┌──────▼──────┐
                                      │          │ CDN (Edge)  │
                                      │          │ Cloudflare  │
                                      │          └──────┬──────┘
                                      │                 │
                               ┌──────▼──────┐   ┌──────▼──────┐
                               │ Optimizer   │   │ Delivery    │
                               │ (Async)     │   │ (Edge)      │
                               │ - Thumbnail │   │             │
                               │ - WebP      │   │             │
                               │ - Responsive│   │             │
                               └─────────────┘   └─────────────┘
```

### Storage Layout

```
r2://commercecms-media/{tenant_id}/
  raw/                          # Original uploads
    2026/06/05/{uuid}.jpg
  optimized/                    # Auto-optimized versions
    {uuid}/
      original.{ext}
      webp/image.webp
      avif/image.avif
      thumb_150.jpg
      thumb_300.jpg
      thumb_600.jpg
  video/                        # Video files
    {uuid}/
      original.mp4
      hls/master.m3u8
      hls/segment_001.ts
      thumb.jpg
  documents/                    # PDF/DOC previews
    {uuid}/
      original.pdf
      preview_1.jpg
      preview_2.jpg
  transforms/                   # On-demand transformations
    {uuid}/
      w_800,h_600,q_80.jpg
```

---

## 3. Upload Pipeline

```
Client → Presigned URL → Direct Upload → Object Storage → Async Processing
                                                            ↓
                                                    Optimizer Workers:
                                                    - Generate thumbnails
                                                    - Convert to WebP/AVIF
                                                    - Extract metadata
                                                    - Generate blurhash
                                                    - Virus scan
                                                    ↓
                                              Media Service:
                                              - Update DB record
                                              - CDN cache purge
                                              - Webhook: media.ready
```

### Upload Flow Steps

1. **Client requests upload URL**
   - `POST /api/v1/media/upload-url`
   - Response: `{ uploadUrl, assetId, expiresIn }`

2. **Client uploads directly to R2**
   - Using presigned URL (bypasses our servers for large files)
   - Multipart upload support for files >100MB

3. **Async processing** (queue-based)
   - Thumbnail generation (100px, 300px, 600px, 1200px)
   - WebP and AVIF conversion
   - Metadata extraction (EXIF, dimensions, colors)
   - Blurhash generation for placeholders
   - ClamAV virus scan
   - Content moderation (NSFW detection)

4. **CDN invalidation**: If replacing an existing asset

---

## 4. Image Transformations

### On-the-Fly Transforms (Edge)

```
URL Pattern: /cdn/{tenant_id}/{asset_id}?w=800&h=600&f=webp&q=80

Supported parameters:
  - w: width (px)
  - h: height (px)
  - fit: clip|crop|scale|fill|fillmax|pad
  - f: format (webp|avif|jpeg|png|auto)
  - q: quality (1-100)
  - blur: radius (0-100)
  - sharpen: amount (0-100)
  - brightness: adjustment (-100 to 100)
  - contrast: adjustment (-100 to 100)
  - dpr: device pixel ratio
```

### Implementation Options

| Option | Approach | Pros | Cons |
|---|---|---|---|
| **Cloudflare Image Resizing** | Edge worker | Zero infrastructure, fast, cheap | Limited control, Cloudflare-only |
| **imgproxy** | Self-hosted Go service | Full control, fast, well-tested | Need to host, scaling overhead |
| **Sharp + Lambda@Edge** | Serverless transforms | Flexible, AWS-native | Cold starts, cost at scale |

**Chosen**: Cloudflare Image Resizing for MVP, fallback to imgproxy for advanced transformations.

### Responsive Images

```
Client Device → Accept header → CDN → Detect DPR + viewport
                                          ↓
                                    Select optimal size
                                          ↓
                                    Return WebP/AVIF + srcset
```

Generated `srcset`:
```html
<img
  src="/cdn/asset.jpg?w=400&f=webp"
  srcset="
    /cdn/asset.jpg?w=400&f=webp 400w,
    /cdn/asset.jpg?w=800&f=webp 800w,
    /cdn/asset.jpg?w=1200&f=webp 1200w
  "
  sizes="(max-width: 600px) 100vw, 800px"
/>
```

---

## 5. Video Pipeline

### Architecture

```
Upload → R2 → Video Processing Queue → FFmpeg Worker → HLS Packaging
                                                              ↓
                                                    CDN Delivery (HLS)
                                                              ↓
                                                    Player SDK (HLS.js)
```

### Processing Steps

1. **Validate** container and codec
2. **Transcode** to HLS with multiple quality levels:
   - 480p (1.5 Mbps)
   - 720p (3 Mbps)
   - 1080p (6 Mbps)
3. **Generate thumbnail** at 10s mark
4. **Generate poster frame**
5. **Store** HLS segments in R2
6. **Return** master playlist URL

### Adaptive Bitrate

```
master.m3u8
  - 480p.m3u8 (1.5 Mbps)
  - 720p.m3u8 (3 Mbps)
  - 1080p.m3u8 (6 Mbps)

Player auto-selects based on bandwidth
```

---

## 6. Document Previews

### Supported Formats

- PDF: Preview as images (first 5 pages)
- DOCX: Convert to PDF → preview as images
- XLSX: Preview first sheet as image
- PPTX: Preview slides as images

### Implementation

```
Upload → LibreOffice Conversion → PDF → Ghostscript → JPEG previews
                                        ↓
                                  Store as optimized images
```

---

## 7. CDN Configuration

### Cloudflare Setup

```yaml
zones:
  - cdn.commercecms.com
    caching:
      - pattern: /cdn/*
        ttl: 604800  # 7 days
        edge_ttl: 604800
        bypass_on_cookie: false
        cache_key: include_path + query_string
    image_resizing:
      enabled: true
      default_quality: 85
      formats: [webp, avif]
    cache_rules:
      - pattern: /cdn/*/raw/*
        action: no_cache
        reason: "Original files not cached"
      - pattern: /cdn/*/transforms/*
        ttl: 2592000  # 30 days
```

### Cache Strategy

| Asset Type | Browser Cache | Edge Cache | Stale-While-Revalidate |
|---|---|---|---|
| Optimized images | 7 days | 30 days | 7 days |
| Original uploads | 0 (no cache) | 0 (no cache) | N/A |
| Video HLS segments | 1 day | 7 days | 1 day |
| Thumbnails | 30 days | 90 days | 30 days |
| Transformed images | 30 days | 30 days | 7 days |

---

## 8. Multi-Tenant Isolation

### Storage Isolation

```
R2 Bucket: commercecms-media

  tenant_{id}/
    raw/uuid.ext
    optimized/uuid/*
    transforms/uuid/*

  OR (preferred for 5K tenants)

  shard_{hash(tenant_id) % 100}/
    tenant_{id}/
      raw/uuid.ext
      optimized/uuid/*
      transforms/uuid/*
```

### Quota Enforcement

```sql
-- Quota check before upload
SELECT COALESCE(SUM(size_bytes), 0) AS used_bytes
FROM media_assets
WHERE tenant_id = $1 AND is_archived = FALSE;

-- Compare against tenants.quota_media
-- If exceeded, reject upload
```

### Quota Tiers

| Plan | Storage | Bandwidth (monthly) | Transformations |
|---|---|---|---|
| Starter | 1 GB | 10 GB | 1,000/mo |
| Growth | 10 GB | 100 GB | 10,000/mo |
| Business | 50 GB | 500 GB | 100,000/mo |
| Enterprise | Custom | Custom | Custom |

---

## 9. CDN Performance

### Targets

| Metric | Target |
|---|---|
| P95 asset delivery | <150ms |
| Cache hit ratio | >95% |
| Uptime | 99.95% |
| First byte (cold) | <500ms |
| First byte (warm) | <50ms |

### CDN Provider Comparison

| Provider | Edge Locations | Egress Costs | Image Optimization | Video CDN |
|---|---|---|---|---|
| Cloudflare | 330+ | $0 (R2) | Built-in | Stream |
| AWS CloudFront | 600+ | $0.085/GB | Lambda@Edge | CloudFront + MediaConvert |
| Fastly | 150+ | $0.12/GB | Image Optimizer | Yes |
| Bunny CDN | 115+ | $0.01/GB | Built-in | Yes |

**Chosen**: Cloudflare (performance + zero egress from R2 + built-in image optimization)

---

## 10. Technology Stack

| Component | Technology | Rationale |
|---|---|---|
| Object Storage | Cloudflare R2 | S3-compatible, zero egress fees, global |
| CDN | Cloudflare | 330+ PoPs, DDoS protection, WAF |
| Image Optimization | Cloudflare Image Resizing + imgproxy (fallback) | Edge-native, no servers to manage |
| Video Processing | FFmpeg + custom Go worker | Full control, well-understood |
| Document Conversion | LibreOffice + Ghostscript | Open source, format-complete |
| Image Processing Library | libvips (via Go binding) | 10x faster than Sharp, memory efficient |
| Queue | Redis Streams + Bull | Simple, reliable, compatible |

---

## 11. Upload Performance

### Upload Flow Comparison

| File Size | Direct to R2 (presigned) | Through Our Servers |
|---|---|---|
| < 1 MB | <100ms | <200ms |
| 10 MB | <500ms | <2s |
| 100 MB | <3s (multipart) | <15s |
| 1 GB | <20s (multipart) | Not recommended |

**Decision**: Presigned URLs for all uploads. Our servers never handle the file bytes directly.

### Presigned URL Flow

```typescript
// API generates presigned URL
const presignedUrl = await r2.getPresignedUrl({
  bucket: 'commercecms-media',
  key: `tenant_${tenantId}/raw/${uuid}/${filename}`,
  method: 'PUT',
  expiresIn: 3600,  // 1 hour
  maxSizeBytes: 100 * 1024 * 1024  // 100MB limit
});

// Client uploads directly
await fetch(presignedUrl, {
  method: 'PUT',
  body: file,
  headers: { 'Content-Type': file.type }
});
```

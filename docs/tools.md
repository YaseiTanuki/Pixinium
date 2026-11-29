# Catalog tools

Tools use the existing `/items/[category]/[slug]` route and `tools.v1` category.
Each item stores a stable `metadata.tool_key`. Editable titles and URL slugs do
not select executable code. The public query exposes only `toolKey`, not arbitrary
metadata. Unregistered keys return 404. Media categories retain their existing
renderers and upload workflows.

To add a tool:

1. Register its key in `lib/tools/registry.ts`.
2. Implement its UI under `components/tools/` and register the renderer in
   `components/item-detail/variants/tool-detail.tsx`.
3. Add an idempotent catalog migration with the key, title and description.
4. Verify its public page, catalog/search card, metadata and mobile layout.

Tools are code-owned applications, not uploaded executable files. Studio can
edit their descriptive content, but tool creation and executable assets are
managed through code review. Agent permissions are not automatically expanded
to newly added categories.

## QR generator

- `lib/tools/qr/payloads.ts`: content-type definitions, fields, validation and
  protocol encoding. Add a content type here to extend the form.
- `lib/tools/qr/design.ts`: appearance settings, palettes and contrast checks.
- `lib/tools/qr/render.ts`: locally generated SVG, canvas rasterization, decode
  verification and PNG/SVG/PDF exports. Uploaded raster images are re-encoded
  locally and never uploaded. Batch exports verify every code before ZIP download.
- `components/tools/qr/qr-generator.tsx`: editor, cancellable batch export,
  previews, sharing and status messages.

All static generation runs in the browser. Dynamic redirects, analytics,
hosted menus, AI image generation and payment processing are separate services;
the generator does not imply those services are provided.

Licensed dependencies are installed from their upstream packages, not copied
from GenQR's application bundle: `qr-code-styling` (MIT), `qrcode-generator`
(MIT, transitive), `jsqr` (Apache-2.0), `jspdf` (MIT) and the existing `fflate`
(MIT). Keep their included license notices with distributed packages. GenQR
branding, designs and application source are not incorporated.

## Artwork and metrics

Registered tool artwork is provided by the tool registry and reused on catalog,
search, saved cards and social metadata; an uploaded cover takes precedence.

Migration `0030_tool_download_metrics.sql` adds download receipts and a narrow
database broker for browser-generated tool exports. Download counts represent
successful export/download actions; a batch ZIP counts once, and native sharing
alone does not count as a download. Previewing, editing, failed exports and
cancelled batches do not increment downloads. View and collection counting keep
their existing behavior.

The event endpoint receives only the item ID and a random action token. Database
receipts deduplicate retries and are retained for 30 days with bounded cleanup.
No QR content, uploaded image, account ID or IP is stored in receipts. Clients
cannot read receipt rows or update totals through the broker for an archived,
inactive or non-tool item. Existing historical counters are preserved.

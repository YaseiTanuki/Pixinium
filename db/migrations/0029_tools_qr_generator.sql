-- Code-owned tools share catalog discovery, collections and SEO with media items.
-- New renderers are registered in lib/tools/registry.ts and the tool detail registry.
INSERT INTO catalog.categories(slug,name,description,icon_key,metadata_schema_key,sort_order)
VALUES ('tools','Tools','Useful little tools for everyday ideas.','wrench','tools.v1',50)
ON CONFLICT (slug) DO NOTHING;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM catalog.categories WHERE slug='tools' AND metadata_schema_key <> 'tools.v1') THEN
    RAISE EXCEPTION 'The tools slug is already used by another content schema';
  END IF;
END $$;

INSERT INTO catalog.items(category_id,slug,title,summary,description,status,published_at,accent_color,metadata)
SELECT id,'qr-code-generator','QR Code Generator',
  'Make a QR code that feels like yours. Add colors, a logo and a frame, then download it for free.',
  E'Create static QR codes for links, text, Wi-Fi, contact cards, email, phone, messages, maps, payments and events. Customize dot and eye styles, colors, gradients, logos, background images and frames. Export PNG, SVG or PDF, or create a batch as a ZIP.\n\nEverything is generated in your browser. Your content and uploaded images stay on your device. Static codes contain your content directly and do not depend on a Pixinium redirect or subscription.\n\nThe preview and downloads are checked by a local QR decoder. Always try the final code with your phone before printing, especially after adding artwork or changing colors.',
  'published',now(),'#e8ded0','{"tool_key":"qr-code-generator"}'::jsonb
FROM catalog.categories WHERE slug='tools'
ON CONFLICT (category_id,slug) DO NOTHING;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM catalog.items i JOIN catalog.categories c ON c.id=i.category_id
    WHERE c.slug='tools' AND i.slug='qr-code-generator' AND i.metadata->>'tool_key' IS DISTINCT FROM 'qr-code-generator') THEN
    RAISE EXCEPTION 'The QR tool slug is already used by another item';
  END IF;
END $$;

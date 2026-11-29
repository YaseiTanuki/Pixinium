-- QR exports happen locally, so the stored-asset download route cannot count
-- them. Random action receipts deduplicate retries without storing QR content.
CREATE TABLE catalog.tool_download_receipts (
  item_id bigint NOT NULL REFERENCES catalog.items(id) ON DELETE CASCADE,
  event_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (item_id,event_id)
);
CREATE INDEX tool_download_receipts_created_idx ON catalog.tool_download_receipts(created_at);
ALTER TABLE catalog.tool_download_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON catalog.tool_download_receipts FROM PUBLIC;

CREATE FUNCTION catalog.record_tool_download(target bigint,event_token uuid)
RETURNS TABLE(download_count text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF event_token IS NULL THEN RAISE EXCEPTION 'Invalid download event' USING ERRCODE='22023'; END IF;
  PERFORM 1 FROM catalog.items i JOIN catalog.categories c ON c.id=i.category_id
    WHERE i.id=target AND i.status='published' AND c.is_active AND c.metadata_schema_key='tools.v1' FOR UPDATE OF i;
  IF NOT FOUND THEN RETURN; END IF;
  DELETE FROM catalog.tool_download_receipts WHERE ctid IN (
    SELECT ctid FROM catalog.tool_download_receipts WHERE created_at < now()-interval '30 days' ORDER BY created_at LIMIT 100
  );
  INSERT INTO catalog.tool_download_receipts(item_id,event_id) VALUES(target,event_token) ON CONFLICT DO NOTHING;
  IF FOUND THEN UPDATE catalog.items i SET download_count=i.download_count+1 WHERE i.id=target; END IF;
  RETURN QUERY SELECT i.download_count::text FROM catalog.items i WHERE i.id=target;
END $$;
REVOKE ALL ON FUNCTION catalog.record_tool_download(bigint,uuid) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='pixinium_runtime') THEN
    GRANT EXECUTE ON FUNCTION catalog.record_tool_download(bigint,uuid) TO pixinium_runtime;
  END IF;
END $$;

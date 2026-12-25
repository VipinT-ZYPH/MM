-- Migration 003 used IS NOT NULL, so it copied nothing. Backfill any note still missing content.
UPDATE notes SET content = body WHERE content IS NULL;
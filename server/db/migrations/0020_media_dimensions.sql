-- Persist image dimensions so resurfacing photo layouts can be computed before image decode.

ALTER TABLE media ADD COLUMN original_width INTEGER;
ALTER TABLE media ADD COLUMN original_height INTEGER;
ALTER TABLE media ADD COLUMN thumb_width INTEGER;
ALTER TABLE media ADD COLUMN thumb_height INTEGER;

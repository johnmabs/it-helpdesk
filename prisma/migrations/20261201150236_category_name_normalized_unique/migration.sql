-- Enforce case-insensitive uniqueness and ignore surrounding whitespace.
CREATE UNIQUE INDEX "Category_name_normalized_key"
ON "Category" (LOWER(BTRIM("name")));

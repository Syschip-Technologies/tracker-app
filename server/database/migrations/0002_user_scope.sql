-- Migration number: 0002
-- No-op for databases initialized with 0000_init.sql where composite PKs
-- already enforce per-user uniqueness. We keep a harmless statement so the
-- migration runner can mark this as applied across environments.

PRAGMA foreign_keys=ON;

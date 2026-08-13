-- Execute once on an existing PostgreSQL database before creating Supervisor users.
-- Role migration is intentionally separate so that existing accounts are never
-- promoted accidentally when this migration is replayed in another environment.
ALTER TYPE userrole ADD VALUE IF NOT EXISTS 'SUPERVISOR';

-- Promote only the reviewed legacy accounts manually, for example:
-- UPDATE "user" SET role = 'SUPERVISOR' WHERE email = 'superviseur@ibee.local';

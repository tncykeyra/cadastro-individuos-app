-- Add a dedicated read-only role. Keep this in its own migration so PostgreSQL
-- can use the new enum value in the following migration.
alter type public.app_role add value if not exists 'viewer';

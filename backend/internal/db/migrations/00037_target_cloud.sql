-- +goose Up
-- A cloud target carries what a read-only grant reaches: AWS accounts and
-- the role in them, a GCP organization or projects and the roles on them.
-- Names only; no credential is ever stored. Null on every other target.
alter table targets add column cloud jsonb;

-- +goose Down
alter table targets drop column if exists cloud;

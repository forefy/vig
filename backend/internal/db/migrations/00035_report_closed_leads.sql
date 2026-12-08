-- +goose Up
-- Leads a report followed and set down without a finding.
alter table reports add column closed_leads jsonb;

-- +goose Down
alter table reports drop column if exists closed_leads;

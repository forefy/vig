-- +goose Up
-- What the customer asked for, each item met or not, with the findings that answer it.
alter table reports add column asked jsonb;

-- +goose Down
alter table reports drop column if exists asked;

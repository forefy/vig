-- +goose Up
alter table findings add column class text check (class in ('privesc','availability','integrity','delivery','disclosure'));

-- +goose Down
alter table findings drop column class;

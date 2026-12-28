-- ============================================================================
-- Ledger · file storage for invoices and timesheets
-- Run once in Supabase → SQL Editor. Safe to run again. It does not touch your
-- saved data (supabase-schema.sql does: that one wipes and starts over).
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 20971520)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

-- Files live under a folder named after the user's id, which only they can use.
drop policy if exists "own documents" on storage.objects;
create policy "own documents" on storage.objects for all to authenticated
  using      (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = auth.uid()::text);

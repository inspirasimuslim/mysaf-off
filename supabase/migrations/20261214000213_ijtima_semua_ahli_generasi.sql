-- IG: setiap ahli generasi (bukan sekadar Rais/Raisah) boleh menghantar/melihat laporan IG generasi sendiri.
-- Nama fungsi ijtima_is_rais dikekalkan (dirujuk banyak RPC) tetapi maksudnya kini "ahli generasi ini".
create or replace function public.ijtima_is_rais(p_generasi text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.is_super_admin(auth.uid()), false)
      or coalesce(exists (
    select 1
    from public.members m
    where m.id = public.my_member_id(auth.uid())
      and m.generasi = p_generasi
      and not m.disekat
  ), false);
$$;
revoke all on function public.ijtima_is_rais(text) from public, anon, authenticated;

create or replace function public.ijtima_my_context()
returns table (generasi text, peranan text, nama text, bil_ahli_dicadang integer)
language sql
stable
security definer
set search_path = public
as $$
  select g.code, 'Super Admin'::text,
         coalesce((select full_name from public.members where id = public.my_member_id(auth.uid())), 'Super Admin'),
         (select count(*)::integer from public.members x where x.generasi = g.code and not x.disekat)
  from public.generations g
  where auth.uid() is not null and coalesce(public.is_super_admin(auth.uid()), false)
  union all
  select m.generasi, 'ahli'::text, m.full_name,
         (select count(*)::integer from public.members x where x.generasi = m.generasi and not x.disekat)
  from public.members m
  where auth.uid() is not null
    and not coalesce(public.is_super_admin(auth.uid()), false)
    and m.id = public.my_member_id(auth.uid())
    and not m.disekat
    and m.generasi is not null
  order by 1;
$$;
revoke all on function public.ijtima_my_context() from public, anon;
grant execute on function public.ijtima_my_context() to authenticated;

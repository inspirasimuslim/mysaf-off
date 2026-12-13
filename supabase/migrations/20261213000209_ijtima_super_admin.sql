-- IG: Super Admin boleh bertindak sebagai Rais mana-mana generasi (untuk ujian/sokongan).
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
    from public.rais_lantikan r
    where r.jenis = 'generasi'
      and r.kod = p_generasi
      and r.member_id is not null
      and r.member_id = public.my_member_id(auth.uid())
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
  select r.kod, r.peranan, m.full_name,
         (select count(*)::integer from public.members x where x.generasi = r.kod and not x.disekat)
  from public.rais_lantikan r
  join public.members m on m.id = r.member_id
  where auth.uid() is not null
    and not coalesce(public.is_super_admin(auth.uid()), false)
    and r.jenis = 'generasi'
    and r.member_id = public.my_member_id(auth.uid())
  order by 1;
$$;
revoke all on function public.ijtima_my_context() from public, anon;
grant execute on function public.ijtima_my_context() to authenticated;

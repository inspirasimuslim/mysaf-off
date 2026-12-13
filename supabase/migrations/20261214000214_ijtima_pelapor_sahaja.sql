-- IG: sunting laporan + urus gambar (muat naik/padam) = PELAPOR asal sahaja (atau admin LPG can_edit / Super Admin).
-- Mana-mana ahli generasi masih boleh MELIHAT dan MENGHANTAR laporan (migration 213).
create or replace function public.ijtima_can_manage(p_ijtima uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(exists (
    select 1 from public.ijtima_generasi g
    where g.id = p_ijtima
      and ((g.pelapor_member_id is not null and g.pelapor_member_id = public.my_member_id(auth.uid()))
           or public.ijtima_can_edit_all())
  ), false);
$$;
revoke all on function public.ijtima_can_manage(uuid) from public, anon;
grant execute on function public.ijtima_can_manage(uuid) to authenticated;

-- ijtima_list: boleh_sunting = pelapor atau admin.
do $$
declare d text;
begin
  select pg_get_functiondef('public.ijtima_list()'::regprocedure) into d;
  d := replace(d, '(public.ijtima_is_rais(g.generasi) or public.ijtima_can_edit_all())',
    '((g.pelapor_member_id is not null and g.pelapor_member_id = public.my_member_id(auth.uid())) or public.ijtima_can_edit_all())');
  -- hanya gantikan lajur boleh_sunting (dalam select), bukan klausa where (yang guna can_view_all or is_rais)
  execute d;
end $$;

-- ijtima_save: sunting hanya pelapor / admin.
do $$
declare d text; r regprocedure;
begin
  select p.oid::regprocedure into r from pg_proc p
   where p.proname = 'ijtima_save' and p.pronamespace = 'public'::regnamespace limit 1;
  select pg_get_functiondef(r) into d;
  d := replace(d, 'if not (public.ijtima_is_rais(v_gen) or public.ijtima_can_edit_all()) then',
    'if not ((v_exists.pelapor_member_id is not null and v_exists.pelapor_member_id = v_member) or public.ijtima_can_edit_all()) then');
  d := replace(d, 'Tiada kebenaran menyunting laporan ini.', 'Hanya pelapor asal yang boleh menyunting laporan ini.');
  d := replace(d, 'Hanya Rais/Raisah generasi ini boleh menghantar laporan IG.', 'Hanya ahli generasi ini boleh menghantar laporan IG.');
  execute d;
end $$;

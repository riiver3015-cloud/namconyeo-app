-- 헤메 선생님 고정 링크 (선생님별 1개, 링크 안에서 고객 선택)

create table if not exists public.stylist_staff (
  token text primary key,
  role text not null check (role in ('hair','makeup')),
  name text not null,
  salon text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.stylist_staff enable row level security;
grant select, insert, update, delete on public.stylist_staff to authenticated;
grant all on public.stylist_staff to service_role;
drop policy if exists "admin stylist staff" on public.stylist_staff;
create policy "admin stylist staff" on public.stylist_staff for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- 선생님이 볼 수 있는 고객: 서비스에 '헤메'가 있고, 컨설팅 날짜가 최근 30일 ~ 앞으로 7일
create or replace function public.stylist_customer_ok(sid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.surveys s where s.id = sid and s.service like '%헤메%'
                  and s.consult_date between (now() at time zone 'Asia/Seoul')::date - 30 and (now() at time zone 'Asia/Seoul')::date + 7) $$;

-- 고정 링크도 사진 저장소에 올릴 수 있도록 (기존 고객별 링크도 계속 허용)
create or replace function public.stylist_token_ok(t text) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.stylist_links where token = t and expires_at > now())
       or exists (select 1 from public.stylist_staff where token = t and active) $$;

-- 선생님 화면 정보: 선생님 이름·역할 + 고를 수 있는 고객 목록(이름 가림)
create or replace function public.staff_info(t text) returns json
language sql stable security definer set search_path = public as
$$
  select json_build_object(
    'name', st.name, 'salon', st.salon, 'role', st.role,
    'customers', coalesce((
      select json_agg(json_build_object(
        'id', s.id,
        'label', case when char_length(s.name) >= 3 then left(s.name, 1) || repeat('*', char_length(s.name) - 2) || right(s.name, 1)
                      when char_length(s.name) = 2 then left(s.name, 1) || '*' else s.name end,
        'date', s.consult_date, 'time', s.consult_time, 'service', s.service,
        'sent', (select count(*) from public.stylist_uploads u where u.survey_id = s.id and u.role = st.role),
        -- 대표님이 확정한 사전 진단 요청서 (자기 역할 것만)
        'brief', (select o.report->'hm_brief'->(case when st.role = 'hair' then 'hair' else 'makeup' end) from public.onsite o where o.survey_id = s.id),
        'brief_at', (select o.report->'hm_brief'->>'at' from public.onsite o where o.survey_id = s.id),
        'picks', (select p.data from public.stylist_picks p where p.survey_id = s.id and p.role = st.role),
        'comments', (select json_agg(json_build_object('body', c.body, 'at', c.created_at) order by c.created_at) from public.stylist_comments c where c.survey_id = s.id and c.role = st.role)
      ) order by s.consult_date desc, s.consult_time desc)
      from public.surveys s
      where public.stylist_customer_ok(s.id)
    ), '[]'::json)
  )
  from public.stylist_staff st where st.token = t and st.active
$$;

-- 선생님이 올린 사진 기록 (링크·고객 확인 후 저장, 역할·이름은 링크에서 자동)
create or replace function public.staff_register_upload(t text, p_survey uuid, p_kind text, p_path text, p_type text, p_note text)
returns boolean language plpgsql security definer set search_path = public as
$$
declare st public.stylist_staff;
begin
  select * into st from public.stylist_staff where token = t and active;
  if st.token is null then raise exception '링크가 올바르지 않아요'; end if;
  if not public.stylist_customer_ok(p_survey) then raise exception '선택할 수 없는 고객이에요'; end if;
  if p_kind not in ('before','after') then raise exception '사진 종류가 올바르지 않아요'; end if;
  if split_part(p_path, '/', 1) <> t then raise exception '잘못된 파일 경로'; end if;
  insert into public.stylist_uploads (survey_id, role, kind, path, content_type, uploader, note)
  values (p_survey, st.role, p_kind, p_path, p_type, coalesce(st.salon || ' ', '') || st.name, left(p_note, 500));
  return true;
end
$$;

grant execute on function public.stylist_customer_ok(uuid), public.staff_info(text), public.staff_register_upload(text, uuid, text, text, text, text) to anon, authenticated;

-- 대표님(관리자)이 사진 파일을 지울 수 있도록
drop policy if exists "admin delete files" on storage.objects;
create policy "admin delete files" on storage.objects for delete to authenticated
  using (bucket_id in ('survey-photos', 'stylist-uploads') and public.is_admin());

-- 선생님 코멘트 (올인원 초안에 다는 의견). 대표님만 읽고, 선생님은 링크로만 씀
create table if not exists public.stylist_comments (
  id bigint generated always as identity primary key,
  survey_id uuid not null references public.surveys(id) on delete cascade,
  role text not null,
  author text,
  body text not null,
  created_at timestamptz not null default now()
);
alter table public.stylist_comments enable row level security;
grant select, insert, update, delete on public.stylist_comments to authenticated;
grant all on public.stylist_comments to service_role;
drop policy if exists "admin stylist comments" on public.stylist_comments;
create policy "admin stylist comments" on public.stylist_comments for all to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.staff_comment(t text, p_survey uuid, p_body text)
returns boolean language plpgsql security definer set search_path = public as
$$
declare st public.stylist_staff;
begin
  select * into st from public.stylist_staff where token = t and active;
  if st.token is null then raise exception '링크가 올바르지 않아요'; end if;
  if not public.stylist_customer_ok(p_survey) then raise exception '선택할 수 없는 고객이에요'; end if;
  if coalesce(trim(p_body), '') = '' then raise exception '코멘트를 적어 주세요'; end if;
  insert into public.stylist_comments (survey_id, role, author, body)
  values (p_survey, st.role, coalesce(st.salon || ' ', '') || st.name, left(p_body, 2000));
  return true;
end
$$;
grant execute on function public.staff_comment(text, uuid, text) to anon, authenticated;

-- 선생님이 고정 링크에서 직접 고르는 것 (헤어: 가르마·앞머리·추천 헤어·손질 아이템 / 메이크업: 눈썹 모양·베이스·컨실러·립). 고객 리포트에 그대로 나감
create table if not exists public.stylist_picks (
  survey_id uuid not null references public.surveys(id) on delete cascade,
  role text not null,
  data jsonb not null default '{}'::jsonb,
  author text,
  updated_at timestamptz not null default now(),
  primary key (survey_id, role)
);
alter table public.stylist_picks enable row level security;
grant select, insert, update, delete on public.stylist_picks to authenticated;
grant all on public.stylist_picks to service_role;
drop policy if exists "admin stylist picks" on public.stylist_picks;
create policy "admin stylist picks" on public.stylist_picks for all to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.staff_save_picks(t text, p_survey uuid, p_data jsonb)
returns boolean language plpgsql security definer set search_path = public as
$$
declare st public.stylist_staff; clean jsonb;
begin
  select * into st from public.stylist_staff where token = t and active;
  if st.token is null then raise exception '링크가 올바르지 않아요'; end if;
  if not public.stylist_customer_ok(p_survey) then raise exception '선택할 수 없는 고객이에요'; end if;
  if st.role = 'hair' then
    clean := jsonb_build_object('part', left(p_data->>'part', 30), 'cover', left(p_data->>'cover', 30),
      'pick', case when jsonb_typeof(p_data->'pick') = 'array' then (select coalesce(jsonb_agg(left(x, 40)), '[]'::jsonb) from (select x from jsonb_array_elements_text(p_data->'pick') x limit 3) q) else '[]'::jsonb end,
      'items', left(p_data->>'items', 1000));
  else
    clean := jsonb_build_object('brow_shape', left(p_data->>'brow_shape', 30), 'base', left(p_data->>'base', 500), 'concealer', left(p_data->>'concealer', 500), 'lip', left(p_data->>'lip', 500));
  end if;
  insert into public.stylist_picks (survey_id, role, data, author, updated_at)
  values (p_survey, st.role, clean, coalesce(st.salon || ' ', '') || st.name, now())
  on conflict (survey_id, role) do update set data = excluded.data, author = excluded.author, updated_at = now();
  return true;
end
$$;
grant execute on function public.staff_save_picks(text, uuid, jsonb) to anon, authenticated;

-- 선생님 코멘트 자동 저장: 처음 쓰면 새로 넣고, 이어서 고치면 같은 코멘트를 바꿈 (하루 안, 같은 선생님). 다 지우면 그 코멘트도 지움
create or replace function public.staff_comment_save(t text, p_survey uuid, p_id bigint, p_body text)
returns bigint language plpgsql security definer set search_path = public as
$$
declare st public.stylist_staff; nid bigint; who text;
begin
  select * into st from public.stylist_staff where token = t and active;
  if st.token is null then raise exception '링크가 올바르지 않아요'; end if;
  if not public.stylist_customer_ok(p_survey) then raise exception '선택할 수 없는 고객이에요'; end if;
  who := coalesce(st.salon || ' ', '') || st.name;
  if p_id is not null then
    if coalesce(trim(p_body), '') = '' then
      delete from public.stylist_comments where id = p_id and survey_id = p_survey and role = st.role and author = who and created_at > now() - interval '1 day';
      return null;
    end if;
    update public.stylist_comments set body = left(p_body, 2000)
      where id = p_id and survey_id = p_survey and role = st.role and author = who and created_at > now() - interval '1 day'
      returning id into nid;
    if nid is not null then return nid; end if;
  end if;
  if coalesce(trim(p_body), '') = '' then return null; end if;
  insert into public.stylist_comments (survey_id, role, author, body) values (p_survey, st.role, who, left(p_body, 2000)) returning id into nid;
  return nid;
end
$$;
grant execute on function public.staff_comment_save(text, uuid, bigint, text) to anon, authenticated;

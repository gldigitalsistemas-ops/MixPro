-- =============================================================================
-- Produção musical com um profissional (substitui a Produção por IA)
--
-- A aba Produção passa a vender um único serviço humano, no mesmo fluxo da Mixagem Profissional:
-- pedido → pagamento no Mercado Pago → o dono do Mix Pro produz → entrega e revisões pelo pedido.
-- Os serviços ganham um tipo ('mixagem' ou 'producao') para cada página listar só os seus.
-- =============================================================================

alter table public.pro_services
  add column if not exists kind text not null default 'mixagem';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'pro_services_kind_check') then
    alter table public.pro_services add constraint pro_services_kind_check check (kind in ('mixagem', 'producao'));
  end if;
end $$;

create index if not exists pro_services_kind_idx on public.pro_services (kind, active, position);

-- serviço de produção (preço e prazo editáveis em Admin → Pedidos Pro)
insert into public.pro_services (name, description, price_brl, max_stems, delivery_days, max_revisions, active, position, kind)
select
  'Produção Musical',
  'Um produtor transforma a sua guia (voz e violão, piano ou só a voz) em música completa: arranjo, instrumentos, mixagem e master, no estilo que você escolher.',
  997, 40, 15, 2, true, 0, 'producao'
 where not exists (select 1 from public.pro_services where kind = 'producao');

-- o serviço interno da antiga Mix & Master IA deixa de existir na vitrine
update public.pro_services set active = false where name = 'Engenheiro finaliza';

-- produtos de IA retirados do catálogo (os projetos já criados continuam acessíveis)
update public.system_settings
   set value = jsonb_set(
         value,
         '{items}',
         (select coalesce(jsonb_agg(
                    case when it->>'id' in ('mix_ia', 'producao', 'vs_premium') then jsonb_set(it, '{enabled}', 'false'::jsonb) else it end
                  ), '[]'::jsonb)
            from jsonb_array_elements(value->'items') it)
       )
 where key = 'premium_products'
   and jsonb_typeof(value->'items') = 'array';

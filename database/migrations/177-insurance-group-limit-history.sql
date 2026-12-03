CREATE TABLE IF NOT EXISTS public.insurance_group_limit_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id text NOT NULL,
  scope text[] NOT NULL CHECK (cardinality(scope) = 4),
  amount numeric(14,2) CHECK (amount >= 0),
  recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS insurance_group_limit_owner ON public.insurance_group_limit_history(owner_id, id DESC);

-- Old limits had no policy identity or recording date. Import only when every
-- known use of the reference resolves to the same scope. Never backdate them.
CREATE TABLE IF NOT EXISTS public.paperwork_schema_migrations (version integer PRIMARY KEY);
WITH migration AS (
  INSERT INTO public.paperwork_schema_migrations(version) VALUES(177)
  ON CONFLICT DO NOTHING RETURNING version
), keys AS (
  SELECT DISTINCT owner_id, lower(trim(answers->>'group')) AS reference,
    ARRAY[lower(trim(coalesce(answers->>'insuranceInsurerName',''))),
          lower(trim(coalesce(answers->>'insurancePolicyNumber',''))),
          lower(trim(answers->>'group')),
          CASE WHEN trim(coalesce(answers->>'insuranceInsurerName','')) <> ''
                AND trim(coalesce(answers->>'insurancePolicyNumber','')) <> '' THEN '' ELSE asset_id::text END] AS scope
  FROM public.asset_paperwork_revisions WHERE section='insurance' AND trim(answers->>'group') <> ''
), candidates AS (
  SELECT k.*, count(*) OVER (PARTITION BY owner_id,reference) AS scopes FROM keys k
), legacy AS (
  SELECT owner_id, lower(trim(reference)) AS reference, min(amount) AS amount
  FROM public.asset_insurance_group_limits GROUP BY owner_id,lower(trim(reference)) HAVING count(*)=1
)
INSERT INTO public.insurance_group_limit_history(owner_id,scope,amount)
SELECT l.owner_id,k.scope,l.amount FROM legacy l JOIN candidates k USING(owner_id,reference)
WHERE k.scopes=1 AND NOT EXISTS (SELECT 1 FROM public.insurance_group_limit_history h WHERE h.owner_id=l.owner_id AND h.scope=k.scope) AND EXISTS (SELECT 1 FROM migration);

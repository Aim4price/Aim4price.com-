-- Run inside the startup transaction. The constraint records the original user ID
-- and keeps both spellings reserved while old and new releases overlap.
DO $migration$
DECLARE
  old_email CONSTANT text := 'aim4price@gmail.com';
  new_email CONSTANT text := 'kuyleratasset@gmail.com';
  admin_id text;
BEGIN
  IF to_regclass('public."user"') IS NULL OR EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = to_regclass('public."user"') AND conname = 'atasset_admin_login_owner'
  ) THEN
    RETURN;
  END IF;

  LOCK TABLE public."user" IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT 1 FROM public."user" WHERE lower(btrim(email)) = new_email) THEN
    RAISE EXCEPTION 'The new admin email already belongs to an account. No accounts were changed.';
  END IF;
  -- A scalar subquery rejects ambiguous legacy rows instead of picking one.
  admin_id := (SELECT id FROM public."user" WHERE lower(btrim(email)) = old_email);
  IF admin_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public."user" SET email = new_email, "emailVerified" = false, "updatedAt" = now()
  WHERE id = admin_id;

  DELETE FROM public.verification
  WHERE (identifier LIKE 'reset-password:%' AND value = admin_id)
     OR identifier = 'forget-password-otp-' || old_email;

  EXECUTE format(
    'ALTER TABLE public."user" ADD CONSTRAINT atasset_admin_login_owner CHECK (
      CASE WHEN id = %L THEN email = %L ELSE lower(btrim(email)) NOT IN (%L, %L) END
    )', admin_id, new_email, old_email, new_email
  );
END;
$migration$;

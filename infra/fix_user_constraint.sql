ALTER TABLE "user" DROP CONSTRAINT IF EXISTS ck_user_role_apiculteur;

ALTER TABLE "user"
ADD CONSTRAINT ck_user_role_apiculteur
CHECK (
  (role = 'SUPERUSER'::userrole AND apiculteur_id IS NULL)
  OR
  (role != 'SUPERUSER'::userrole AND (is_pending OR apiculteur_id IS NOT NULL))
);

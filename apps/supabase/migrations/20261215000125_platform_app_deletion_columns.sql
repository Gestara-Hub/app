-- O painel admin (papel platform_app) le organizations so por colunas liberadas
-- uma a uma (migracao 52). As colunas da exclusao agendada (migracao 123)
-- ficaram de fora, e a tela do espaco e o card de exclusoes do Inicio caiam
-- com "permission denied for table organizations" (15/12/2026).
GRANT SELECT (deletion_requested_at, deletion_purge_after, deletion_requested_by)
  ON public.organizations TO platform_app;

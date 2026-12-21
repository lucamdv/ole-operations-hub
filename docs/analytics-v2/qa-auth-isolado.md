# Identidades para os testes do Analytics

O Preview usa Auth compartilhado e lê `public.user_roles`. O catálogo hospedado contém somente papéis admin e a fachada operacional bloqueia alteração de identidade em homologação. A release exige validar o admin já autorizado e a negação anônima no ambiente existente. Os papéis, as credenciais e as políticas vigentes são preservados.

Os resultados anteriores com admin, manager e user na stack descartável permanecem como evidência histórica. Hierarquia de usuários, homologação de manager e user e provisionamento de um projeto de QA ficam fora desta release.

Com a estrutura documental autorizada em `homolog`, confirme abertura, filtro, exportação e expansão. O histórico prospectivo permanece desligado. A atualização automática da interface e a captura persistente são cenários distintos.

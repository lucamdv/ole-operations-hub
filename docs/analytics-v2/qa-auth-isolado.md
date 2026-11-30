# Identidades para os testes do Analytics

O Preview usa Auth compartilhado e lê `public.user_roles`. O catálogo hospedado contém somente papéis admin e a fachada operacional bloqueia alteração de identidade em homologação. Criar contas com manager e user nesse projeto exigiria atribuições na tabela global, portanto sairia do escopo aprovado.

O caminho sem custo recorrente comprovado é repetir as jornadas de manager e user na stack Supabase descartável, com o mesmo artefato da candidata e a carga demonstrativa. Cada identidade tem um papel de teste no banco local, e os cenários verificam o que o papel pode ler, exportar ou capturar. Esse resultado cobre o comportamento dos papéis em isolamento. Para executar as mesmas jornadas hospedadas, a opção mínima depende de um projeto Supabase de QA gratuito já disponível. Usar o mesmo código e apontar apenas um ambiente de teste aos dados sintéticos e ao Auth desse projeto. Sem uma vaga gratuita, a validação hospedada dos papéis continua pendente. Nenhuma migração da arquitetura de autenticação é necessária.

O Preview atual pode ser validado com uma identidade admin já autorizada. O teste deve confirmar abertura, filtro, exportação, expansão e captura somente em `homolog`, sem alterar credenciais ou papéis. A atualização automática da interface e a captura persistente são cenários distintos.

# Hyperspace — Plano de implementação

Incrementos verticais. Cada um termina com `tsc -b`, `oxlint` e Vitest e, quando toca no backend, com os testes Pytest relevantes.

## Fase 2 — estado

| # | Incremento | Estado | Ficheiros principais | Testes |
|---|---|---|---|---|
| 1 | Layout e navegação: barra lateral recolhível e persistente por conta, barra superior (pesquisa ⌘K, clínica ativa, notificações, conta), navegação por perfil | Feito | `layouts/HyperspaceLayout.tsx`, `components/hyperspace/CommandPalette.tsx`, `lib/hyperspace.ts`, `lib/navItems.ts`, `hooks/useSidebarPreference.ts` | `HyperspaceLayout.test.tsx` (8), `AppLayout.test.tsx` |
| 2 | Painel profissional: consultas de hoje e dos próximos 7 dias, pendentes reais, mensagens por ler, pacientes da equipa | Feito | `pages/hyperspace/ClinicianDashboard.tsx`, `hooks/useHyperspace.ts` | `Dashboards.test.tsx` |
| 3 | Agenda e receção: filtros no servidor, agenda da clínica por dia/profissional/estado, confirmar, registar falta, cancelar com confirmação, pedidos de marcação; `patient_id` na agenda e ligações à ficha | Feito | `backend/app/modules/appointments/*`, `scheduling/*`, `pages/hyperspace/ReceptionDashboard.tsx`, `pages/scheduling/MyAgendaPage.tsx` | `test_appointment_filters_hyperspace.py` (6), `Dashboards.test.tsx` |
| 4 | Ficha clínica: cabeçalho persistente (idade, alergias, declarações por confirmar, foto por aprovar, consulta selecionada), resumo, dois painéis lado a lado, linha temporal | Feito | `pages/hyperspace/ChartWorkspace.tsx`, `lib/timeline.ts`, `lib/chartPanels.ts` | `Workspaces.test.tsx`, `timeline.test.ts` |
| 5 | Consulta presencial: nota com revisão antes de gravar, interna por omissão, painéis de referência sem perder o texto, concluir consulta só por ação explícita | Feito | `pages/hyperspace/EncounterWorkspace.tsx` | `Workspaces.test.tsx` |
| 6 | Enfermagem: o mesmo painel e ficha (notas de enfermagem pelos registos clínicos existentes, com as permissões de `nurse`) | Feito, parcial | idem | navegação por perfil testada |
| 7 | Administração: páginas existentes integradas no shell; totais corretos no painel | Feito | `pages/admin/AdminDashboard.tsx` | testes existentes |
| 8 | Mensagens e tarefas: contadores e listas reais; tarefas não implementadas | Parcial | `ClinicianDashboard.tsx` | `Dashboards.test.tsx` |
| 9 | Integração: rotas, compatibilidade MyChart, DEMO, desktop | Ver relatório final | `App.tsx` | suites completas |

## Próximos incrementos (fora da fase 2)

1. **DEMO para todos os perfis:** contas fictícias de enfermagem e receção e uma agenda semeada na BD `myvita_demo`, para validar os painéis no Tauri.
2. **Check-in:** contrato em `api-contracts.md`; migração e endpoint; botão "Chegou" no painel da receção.
3. **Sinais vitais:** módulo backend, painel "Sinais vitais" na ficha e no workspace da consulta, vista de enfermagem.
4. **Ligação nota ↔ consulta:** campo `appointment_id` e listagem por consulta.
5. **Tarefas:** módulo e painel "Tarefas atribuídas".
6. **Agenda semanal multi-profissional para a receção** (hoje: um dia, filtrável).
7. **Pedidos de atualização de dados do MyChart.**
8. **Linha temporal no servidor** para pacientes com histórico longo.
9. Integração das entregas do Fable (ver `fable-handoff.md`).

## Critérios para um piloto clínico (não cumpridos nesta fase)

Os subsistemas 1–3 do Fable, a validação Playwright dos fluxos Hyperspace no WebView Tauri com a origem HTTPS real, a revisão de acessibilidade com axe nas novas páginas e a revisão clínica dos fluxos com utilizadores reais.

## Validação executada (2026-11-12)

| Verificação | Comando | Resultado |
|---|---|---|
| Backend, suite completa | `ENVIRONMENT=development COOKIE_SECURE=false JWT_SECRET_KEY=… TEST_DATABASE_URL=…/myvita_ci_test pytest tests` | **781 passed** (antes: 775; +6 novos) |
| Backend, ficheiros tocados após o lint | `pytest` em 8 ficheiros (consultas, filtros, segurança, e2e, DEMO, contagem de queries) | 105 passed |
| Lint / tipos backend | `ruff check .` · `mypy app` (versões fixadas em `requirements.txt`) | limpo · sem erros em 139 ficheiros |
| Frontend | `npx tsc -b` · `npx oxlint src` · `npx vitest run` | limpo · limpo · **413 passed** (antes: 384; +29 novos) |
| API ao vivo (BD DEMO) | `curl` com os perfis DEMO | agenda com `patient_id`; filtros; 422 com intervalo inválido; nota criada **interna** e invisível para o paciente; admin da clínica recebe 403 na ficha clínica |
| UI num browser real | Playwright + Chrome contra o Vite | médico: painel → Cmd+K → ficha → nova nota (rascunho mantém-se ao trocar de painel) → barra lateral persistida → logout; admin e MyChart sem erros de consola |

Não validado: a janela Tauri mostra o formulário de login em vez dos cartões DEMO. O WebKit headless (Playwright) mostra os cartões, e a cache do WebView está vazia. A causa no WKWebView da app ficou por identificar: em desenvolvimento, o login passa a mostrar o motivo da falha e a tentar de novo.

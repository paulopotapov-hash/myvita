# Hyperspace — Arquitetura

## Princípios

1. **Uma API, uma base de dados.** O Hyperspace (área profissional, `/app/*`) e o MyChart (`/patient/*`) usam o mesmo FastAPI, o mesmo PostgreSQL, os mesmos identificadores e a mesma identidade. Não há backend nem base clínica paralela.
2. **O backend é a autoridade.** O frontend só decide o que mostrar (`lib/hyperspace.ts`, `lib/navItems.ts`); cada pedido é autorizado por `core/clinical_access.py`, pelo âmbito por clínica e pela atribuição de cuidados. Conflitos de agenda, transições de estado e versões de notas são decididos no servidor.
3. **Nada é publicado no MyChart por omissão.** Notas nascem internas, resultados nascem em rascunho; partilhar ou libertar é uma ação explícita, revista e auditada pelo backend.
4. **Sem dados fictícios fora do DEMO isolado.** Os painéis usam só endpoints reais; o que o backend ainda não suporta (sinais vitais, salas, tarefas, check-in) não aparece como se existisse.

## Perfis e áreas

`hyperspaceProfile(user)` deriva o perfil de trabalho da conta devolvida por `/auth/me`:

| Perfil | Página inicial | Navegação |
|---|---|---|
| Médico, Enfermagem | `ClinicianDashboard` | Início, A minha agenda, Consultas, Pacientes, Mensagens, Notificações |
| Fisioterapia | `ClinicianDashboard` (sem ligações clínicas) | Início, A minha agenda, Consultas, Pacientes, Notificações |
| Receção (`staff_role=admin`) | `ReceptionDashboard` | Início, Agendas, Consultas, Pacientes, Notificações |
| Administrador da clínica | `AdminDashboard` | Início, Consultas, Pacientes, Agendas, Equipa, Contas, Notificações |

A ficha clínica (`/app/pacientes/:id`) só é o workspace clínico para médico e enfermagem. Os outros perfis veem a página administrativa existente, que já mostra apenas o que o backend lhes devolve (identificadores, consultas).

## Estrutura do frontend

```
frontend/src/
  layouts/HyperspaceLayout.tsx      shell profissional (barra lateral, barra superior, área de trabalho)
  layouts/usePageTitleAndFocus.ts   título e foco partilhados com o MyChart
  components/hyperspace/
    CommandPalette.tsx              pesquisa global Cmd/Ctrl+K
    Panel.tsx                       painel denso + estados de carregamento/erro/vazio
  pages/hyperspace/
    ClinicianDashboard.tsx          médico / enfermagem / fisioterapia
    ReceptionDashboard.tsx          receção
    ChartWorkspace.tsx              ficha clínica (cabeçalho, resumo, 2 painéis lado a lado, linha temporal)
    EncounterWorkspace.tsx          consulta presencial (nota + painéis de referência)
  hooks/useHyperspace.ts            listas de consultas filtradas, contadores de pedidos
  hooks/useSidebarPreference.ts     barra lateral recolhida, por conta
  lib/hyperspace.ts                 perfis e regras de apresentação
  lib/timeline.ts                   linha temporal (função pura)
  lib/chartPanels.ts                painéis disponíveis na ficha
```

O MyChart mantém `AuthenticatedLayout` e a sua identidade teal. O Hyperspace usa azul clínico e a classe `.hs` (anéis de foco), sem alterar o MyChart.

## Rotas

| Rota | Conteúdo |
|---|---|
| `/app` | Página inicial por perfil |
| `/app/agenda`, `/app/agendas`, `/app/consultas` | Agenda semanal própria, configuração de agendas, lista de consultas (existentes) |
| `/app/pacientes` | Diretório (existente, pesquisa no servidor) |
| `/app/pacientes/:id` | Workspace clínico (médico/enfermagem) ou página administrativa |
| `/app/pacientes/:id/completa` | Página completa existente (contactos, identificadores, consentimentos, revisão da foto) |
| `/app/pacientes/:id/nota` | Nova nota sem consulta |
| `/app/pacientes/:id/consulta/:appointmentId` | Workspace da consulta presencial |

## Dados e cache (TanStack Query)

- Todas as chaves de dados de um paciente começam por `['patients', patientId, …]`; as de consultas por `['appointments', …]`. As mutações existentes invalidam esses prefixos, por isso as vistas novas atualizam-se sem código extra.
- O workspace é montado com `key={patientId}`: estado local, painéis e pedidos não sobrevivem a uma troca de paciente, e uma ficha nova nunca mostra dados da anterior enquanto carrega (não se usa `placeholderData`).
- Logout, login, verificação MFA e troca de perfil DEMO chamam `queryClient.clear()`.
- Nada clínico vai para `localStorage`/`sessionStorage`. O único valor guardado pelo Hyperspace é a preferência de barra lateral (`myvita.hyperspace.sidebar.<userId>` = `collapsed`).
- Carregamento progressivo: o cabeçalho e o resumo pedem primeiro o paciente, a história clínica, a medicação e as consultas; cada painel só monta (e só pede dados) quando é escolhido.

## Pesquisa global

`Cmd+K`/`Ctrl+K` abre um diálogo modal acessível (combobox + listbox, setas, Enter, Esc, foco devolvido ao botão). As secções filtram-se localmente (sem acentos). Pacientes e consultas vêm do servidor com *debounce* de 250 ms e mínimo de 2 letras, e só para perfis com diretório (não fisioterapia). Os termos não são registados: o evento de auditoria da listagem guarda só o número de linhas (testado em `test_search_terms_are_not_written_to_the_audit_log`).

## Alterações ao backend nesta fase

Todas aditivas e compatíveis com o MyChart:

1. `GET /api/v1/appointments` aceita `from`/`to` (dias locais de Lisboa, até 31), `staff_id`, `patient_id`, `status` (repetível) e `search` (nome do paciente). Os filtros aplicam-se **depois** do âmbito por papel, clínica e equipa de cuidados, por isso só restringem. Cada linha da lista traz `patient_name` e `staff_name`.
2. `GET /api/v1/scheduling/agenda`: cada consulta traz `patient_id`. A agenda só é visível ao próprio profissional e à receção/admin; abrir a ficha continua sujeito à atribuição.

Decisão registada: o docstring anterior dizia que não havia filtro por paciente. Passou a haver um, só como restrição dentro do âmbito do utilizador; os testes provam que não dá acesso a outra clínica, a outra equipa nem a outro paciente.

## Evolução multi-clínica

Hoje uma conta pertence a uma clínica (`clinic_id` na sessão). O shell mostra a clínica ativa na barra superior; um seletor de unidade só faz sentido quando o backend tiver unidades. Não se criou nenhuma abstração antecipada.

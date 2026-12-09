# Auditoria: área do médico e da administração vs. área do paciente

Data: 9 de dezembro de 2026. Ecrã de referência: 1280×820 (janela da app), dados DEMO.
Contas: Dr. Miguel Santos (médico), Sofia Costa (administradora), Ana Ferreira (paciente, referência).

## Como está a área do paciente (a referência)

- Fundo cinzento-claro com **cartões brancos** arredondados (`DashboardCard`), todos com o mesmo cabeçalho: título à esquerda, "Ver todas" à direita.
- O **início cabe num ecrã** de 1280×820: resultados, mensagens, consultas (tabela com fotografia do profissional), calendário do mês, atividade com **anéis de percentagem reais** e tratamento.
- Saudação com o **primeiro nome** e uma **ação principal** em destaque (amarelo: "Marcar consulta").
- Sem repetição: cada número aparece uma vez; o menu lateral não é repetido em botões.
- Consultas separadas em **Próximas / Passadas**, a próxima em destaque.

## Área do médico (Hyperspace)

### Início (`ClinicianDashboard`)
1. **Não cabe num ecrã.** "Próximos 7 dias" lista todas as consultas, uma por linha, e a página continua muito abaixo do primeiro ecrã.
2. **Datas partidas em três linhas** ("quinta-feira, / 10 de / dezembro") na coluna estreita de "Próximos 7 dias": o dia repete-se em cada linha em vez de agrupar.
3. **Repetição:**
   - "Pendentes → Conversas por ler 1", "Mensagens por ler → Helena Marques 1" e o selo "1" em Mensagens no menu dizem a mesma coisa.
   - "Notificações por ler 7" repete o sino e o menu.
   - "Agenda semanal" (cabeçalho) e "Ver agenda" (painel) e "A minha agenda" (menu) levam ao mesmo sítio.
4. **Estilo diferente do paciente:** painéis sem cartão sobre fundo branco; o paciente tem cartões sobre fundo cinzento.
5. **Sem indicadores do dia a dia** (o que o paciente tem nos anéis): ocupação da agenda, presenças confirmadas, consultas feitas hoje.
6. "Os meus pacientes" ocupa a coluna direita só com nomes: pouca utilidade para o espaço.

### Consultas (`AppointmentsPage`)
7. "Todas" começa nas consultas **mais antigas** (março) e segue por ordem cronológica: para ver as de amanhã é preciso descer 56 linhas ou escolher um filtro. O paciente tem **Próximas / Passadas**. O servidor só ordena do mais antigo para o mais recente e não sabe filtrar "a partir de agora".

### Ficha do paciente (`ChartWorkspace`, separador Resumo)
8. O Resumo abre com **Dados pessoais e identificativos** (nome, email, morada, NIF…). O que o médico precisa primeiro — alergias, problemas ativos, medicação, próxima consulta — fica abaixo da dobra.
9. "Atividade recente" mostra **consultas futuras** no topo (01/01/2027 primeiro): não é atividade recente.

### Agenda (`MyAgendaPage`)
10. Na vista semanal os nomes cortam ("Beatriz Go…") e a hora aparece como "10:00 ·" sem o resto. Menor; fica para depois.

### Notificações
11. Várias "Foto de perfil por aprovar" iguais, sem dizer de que paciente. O texto vem do servidor sem nome por privacidade (as notificações podem aparecer no ecrã de bloqueio). Fica como está; registado.

## Área da administração

### Início (`AdminDashboard`)
12. **Quase vazio:** três números ("Pacientes 6", "Equipa 8", "Consultas por atender hoje 3") e nada mais; ocupa um quinto do ecrã.
13. **Repetição:** os botões "Gerir equipa", "Ver pacientes", "Ver consultas" repetem o menu lateral.
14. Não mostra o que a administração precisa de ver no dia: consultas de hoje por profissional, pedidos de consulta por tratar, presenças por confirmar, alertas de segurança das últimas 24 h, a equipa.

### Equipa (`StaffManagementPage`)
15. Lista só de texto: **sem fotografia** dos profissionais, quando o paciente já os vê com fotografia na marcação e no início. O servidor não envia a fotografia na lista da equipa.

### Contas, Auditoria, Agendas
16. Estão funcionais e coerentes entre si (listas e formulários). Sem alterações nesta ronda.

## Código

17. `pages/staff/StaffDashboard.tsx` **não é usado** em lado nenhum (o início do pessoal é `ClinicianDashboard` / `ReceptionDashboard` / `AdminDashboard`). Código morto, com uma lógica de "hoje" que ignora o fuso de Lisboa.

## O que vou mudar (por ordem)

| # | Alteração | Resolve |
|---|---|---|
| A | **Início do médico** em cartões como o do paciente, a caber em 1280×820: consultas de hoje (tabela com fotografia), próximos dias **agrupados por dia** com data curta, calendário do mês com os dias com consultas, "A minha atividade" com **3 anéis reais** (ocupação da agenda esta semana, presenças confirmadas nos próximos 7 dias, consultas de hoje concluídas) e um cartão **"Por tratar"** único (conversas por ler com nome, pedidos de consulta). Saudação com nome curto e uma ação principal (amarelo, "A minha agenda"); sem contadores repetidos. | 1–6 |
| B | **Consultas (pessoal): Próximas / Anteriores** como no paciente. O servidor ganha o filtro `when=upcoming|past` (próximas da mais cedo para a mais tarde, anteriores da mais recente para a mais antiga). | 7 |
| C | **Resumo da ficha:** primeiro a Saúde (alergias, problemas, medicação, consultas), depois dados pessoais e identificativos; "Atividade recente" só com o que já aconteceu. | 8–9 |
| D | **Início da administração** em cartões: anéis (consultas de hoje confirmadas, consultas de hoje concluídas, equipa com acesso ativo), consultas de hoje de toda a clínica com fotografia do profissional, pedidos por tratar, alertas de segurança (24 h) e a equipa com fotografia. Sem botões que repetem o menu. | 12–14 |
| E | **Equipa com fotografia:** o servidor envia `photo_id` na lista da equipa; a página mostra o avatar. | 15 |
| F | Apagar `StaffDashboard.tsx` (não usado). | 17 |

Fica fora desta ronda: os cortes de texto na agenda semanal (10), o texto das notificações de fotografia (11) e o tema escuro/claro.

## Feito (9 de dezembro de 2026)

As seis alterações A–F estão feitas, com estes ajustes depois de as ver no ecrã a 1280×820:

- **A:** o calendário mostra só quantas consultas tem o dia escolhido, sem as listar outra vez (já estão em "Consultas de hoje" e "Próximos dias"). "Os meus pacientes" mostra 4 numa coluna, para os nomes caberem. O início do médico cabe em 820 px de altura, sem deslizar.
- **D:** o número de profissionais aparece só no cartão "Equipa". "A clínica hoje" mostra o total de pacientes e os três anéis.
- **B:** as Consultas abrem em "Próximas". Os períodos "Hoje", "Amanhã" e "Próximos 7 dias" mantêm-se, e "Anteriores" mostra as mais recentes primeiro.

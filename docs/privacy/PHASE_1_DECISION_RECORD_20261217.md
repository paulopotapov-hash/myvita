# Decisões para a primeira utilização clínica

17/12/2026. **Preparado para revisão; não aprovado.** App clínica ainda sem publicação, segundo o responsável. Nenhuma decisão abaixo autoriza dados reais, contratos, custos, prazos de conservação ou eliminação. Website fora de âmbito.

## Factos técnicos disponíveis ao responsável

- A aplicação contém dados de identificação, relações de cuidados, consultas, registos e revisões, medicação, consentimentos, mensagens/documentos, auditoria e estado de autenticação. Ver DATA_INVENTORY.md.
- Autorização por clínica, perfil, paciente e relação profissional já existe. Não há perfil de suporte com acesso clínico na app; acesso à infraestrutura pode contornar essa fronteira.
- TOTP obrigatório para equipa/admin em configuração de produção. Recuperação mediada por admin/operador, com tokens de uso único. Entrega e verificação de identidade precisam de procedimento aprovado e ensaio com pessoas responsáveis.
- Não existe purge clínico automático. Defaults de backups e métricas são configurações técnicas, não política clínica/jurídica aprovada. Não foram alterados.
- O ensaio de recuperação cifrada de BD e documentos passou em infraestrutura local descartável. Não demonstra região, contrato, retenção ou recuperação de um fornecedor remoto.
- Fornecedor, região, controlador por clínica e entidade operadora não foram identificados nesta sessão.

## Registo a preencher e assinar

Para cada linha: indicar decisão, fundamento/documento revisto, decisor com competência, data, versão e condições. Enquanto não houver decisão, manter **PENDENTE**; não inferir aceitação do silêncio.

| ID | Decisão concreta | Informação necessária para decidir | Decisor | Estado |
|---|---|---|---|---|
| D1 | Identificar entidade operadora, cada clínica responsável e contacto de privacidade; avaliar designação de DPO | Entidades, natureza da clínica, escala/piloto e contactos institucionais | Representante da entidade + jurídico/DPO | PENDENTE |
| D2 | Validar finalidade e fundamento aplicável a cada atividade, incluindo tratamento de saúde, contas e logs | PROCESSING_ACTIVITIES.md; distinguir cuidados, agenda, mensagens, auditoria e operação; validar papel do consentimento e efeito da revogação | Clínica + jurídico/DPO | PENDENTE |
| D3 | Aprovar retenção e destino final por categoria | RETENTION_MATRIX.md; legislação/obrigações aplicáveis à clínica; revisões clínicas, auditoria, mensagens/documentos, contas/MFA/reset, backups e eventuais versões; holds e pedidos de titulares | Clínica + jurídico/DPO | PENDENTE; sem novos prazos ou eliminação |
| D4 | Rever e aprovar DPIA e riscos residuais; decidir medidas adicionais e eventual consulta à autoridade | DPIA_DRAFT.md atualizado; evidência operacional ainda em falta; escala, população, acessos e fornecedores reais | Responsável pelo tratamento com parecer DPO/jurídico | PENDENTE |
| D5 | Aprovar alojamento, backup e alertas como fornecedores concretos | Entidade contratual, região de dados/backups, suporte e acessos, subprocessadores, contrato/DPA, transferências e saída; SUBPROCESSORS.md e DPA_CHECKLIST.md | Operador + clínica + jurídico/DPO | PENDENTE; sem contratação nesta sessão |
| D6 | Aprovar permissões e recuperação de identidade | Equivalência médico/enfermeiro, acesso paciente, acessos administrativos, entrega de links, perda de MFA e recuperação de admin; ACCESS_GOVERNANCE.md | Responsável clínico + segurança/privacidade | PENDENTE |
| D7 | Nomear operadores e responsável por incidentes/alertas/recuperação | Pessoas, cobertura, canais institucionais, revogação de acessos e escalamento; ensaio de alerta sem dados pessoais; RPO/RTO a medir e aceitar | Entidade operadora + clínica | PENDENTE |

## Ficha de aprovação individual

Copiar para cada ID, sem dados de pacientes ou credenciais:

- ID e versão dos documentos revistos:
- Entidade e pessoa/função decisora:
- Decisão e fundamento verificado:
- Condições/medidas ainda necessárias:
- Data, assinatura ou referência de aprovação institucional:
- Responsável e data prevista de execução:
- Evidência de execução e validação:

Nenhuma mensagem foi enviada a terceiros nesta intervenção. O dossier deve ser entregue pelo responsável por um canal institucional; preparar o registo não substitui a decisão nem a avaliação jurídica.

# GA4 — consentimento e validação

Atualizado em 17/12/2026. O responsável solicitou GA4 com consentimento; não aprovou a não utilização. Não sabe se já existe propriedade. Conta ainda não autenticada no navegador disponível: analytics.google.com encaminha para início de sessão. Não criar propriedade duplicada antes de verificar a conta.

## Implementação candidata (desativada)
- `.env.example`: PUBLIC_GA4_ENABLED=false; PUBLIC_GA4_MEASUREMENT_ID vazio. Sem ID inventado ou ativação em produção.
- `src/lib/analytics.ts` e `src/components/AnalyticsConsent.astro`: modo básico; nenhum script Google antes de aceitação; quatro consentimentos inicialmente denied; só analytics_storage granted após aceitar, publicidade sempre denied.
- Lista fechada de páginas: /, /plataforma, /profissionais, só origem https://myvita.pt e sem query/hash. Não mede contactos, ajuda, páginas clínicas ou login. Preferências também acessíveis em /cookies e /privacidade, sem carregar tags nessas páginas.
- page_location fixo canónico, page_referrer vazio e título fixo; nunca lê formulários ou envia eventos personalizados, User-ID, dados clínicos ou campanhas de query. Script Google tem referrerPolicy no-referrer. send_page_view automático desativado; evento manual único.
- Preferência local versionada por 180 dias, sem dados de saúde; cookies GA host-only por 30 dias, Secure/SameSite=Lax e sem renovação automática. Aprovação jurídica dos prazos pendente.
- Aceitar/rejeitar em botões equivalentes; botão persistente para voltar às escolhas. Retirada ativa ga-disable, limpa cookies host-only e recarrega para remover timers/listeners. Alterações noutra aba também desativam e recarregam. Não desfaz pedidos já enviados/in-flight antes da retirada.
- Falha de storage não ativa tags. Escolhas inválidas, antigas ou futuras são rejeitadas.

## Validação executada
57 testes unitários totais, incluindo regras de allowlist, consentimentos default, expiração, rejeição sem script, aceitação única com referrer sanitizado, retirada e bloqueio em URLs privadas/decoradas mesmo com consentimento guardado. Controlador testado com JSDOM, sem carregar Google. 104 E2E existentes passaram, 1 ignorado, com integração desligada. Não confundir mocks com recolha GA4 validada. Tipos/lint/build constam de SECURITY_TEST_RESULTS.md.

## Gates antes de ativar
1. Iniciar sessão no Google Analytics por mecanismo seguro e verificar propriedades existentes. Criar uma só se ausente e após confirmação de quaisquer termos jurídicos apresentados.
2. Configurar fluxo público correto e obter ID G-...; desativar Enhanced Measurement (scroll, outbound clicks, site search, forms, downloads, video e alterações de histórico), Google Signals, dados fornecidos por utilizadores, partilhas publicitárias e ligações Ads. Retenção de eventos: menor opção adequada, proposta 2 meses, sem extensão por nova atividade.
3. Rever consentimento e aviso jurídico com o responsável. A conta Google e o tráfego são subprocessamento a avaliar, sem declarar conformidade.
4. A CSP atual **continua a bloquear Google**. Antes de um teste integrado, preparar apenas os destinos documentados necessários (script www.googletagmanager.com; collect www.google-analytics.com e region1.google-analytics.com), preferencialmente restritos às três páginas elegíveis. Não permitir wildcards, unsafe-eval, publicidade ou bypass global. Validar CSP em staging/report-only antes de mudar a política publicada.
5. Testar com propriedade/ambiente de teste autorizados: rede antes de escolha/rejeição; aceitação; retirada; nova aba e reload; expiração; storage indisponível; áreas excluídas; payloads reais e cookies em mobile/desktop. Enhanced Measurement deve ser comprovadamente desligado na propriedade: o código sozinho não o garante.
6. Tag Assistant/DebugView com dados fictícios, registar evidência sanitizada e obter aprovação de ativação em produção. Só então configurar variáveis de build e publicar.

Estado: **parcialmente implementado, desativado, aguarda acesso e validação real**. Nada publicado; nenhuma propriedade criada ou recolha ativada.

Referências oficiais consultadas: https://developers.google.com/tag-platform/security/guides/consent ; https://developers.google.com/analytics/devguides/collection/ga4/reference/config ; https://developers.google.com/tag-platform/security/guides/csp .

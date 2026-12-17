# Cloudflare — observação real e plano

17/12/2026. Skill wrangler usada para CLI existente. OAuth guardado pelo Wrangler, nunca copiado para código/chat. A API GET /zones?name=myvita.pt confirmou zona ativa, não pausada, plano Free Website (0). Pages confirma projeto myvita-website e produção anterior f42ae92a, source 9c0384d.

Leituras recusadas: settings/ssl 403 código 9109; dns_records 403/10000; rulesets 403/10000; firewall/rules 403/10000; settings/bot_fight_mode 403/9109. Estas recusas não demonstram estado de regras. Sessão tem zone:read e pages:write, não os acessos específicos necessários. Eventos e regras de cache não foram validados.

Com acesso restrito à zona: exportar configuração sanitizada e verificar DNS/proxy, SSL adequado ao alojamento Pages (não inventar servidor de origem), managed rules disponíveis no Free, limites de POST /api/pedidos e login/reset na app quando hostname conhecido, cache bypass por caminhos privados/autorização/cookies e acessos administrativos. Limites só após conhecer uso legítimo e plano. Correlacionar Ray ID/regra/ação/endpoint de testes sintéticos com Security Events, sem payload clínico; verificar falsos positivos e não criar bypass global para crawlers. Política de treino/crawlers preservada. Não ativar funcionalidades pagas.

Amostra pública atual: GET /, /contacto, /iniciar-sessao 200; cf-cache-status DYNAMIC; GET /api/pedidos 200, no-store, DYNAMIC. Não prova bypass de toda a aplicação nem WAF correto. HSTS não observado nessa amostra: adicionado apenas ao código candidato. Nenhuma alteração externa realizada.

Referências: https://developers.cloudflare.com/api/zones/methods/list/ e https://developers.cloudflare.com/pages/configuration/headers/ (consultadas em 17/12/2026).

Atualização expressa do responsável: a app clínica não está na Cloudflare; hostname/alojamento continuam desconhecidos. Foi solicitado GA4 com consentimento apenas no website; integração candidata no checkout do website, desativada e sem propriedade confirmada. A aprovação de não utilização deixou de ser o caminho escolhido. Ver documentação GA4 atualizada.

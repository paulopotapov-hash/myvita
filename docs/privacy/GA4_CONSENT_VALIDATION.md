# GA4 — consentimento e estado

17/12/2026. Não identificado GA4/GTM na pesquisa de src/functions. Browser real em myvita.pt, amostra /, /contacto e /iniciar-sessao: pedidos observados apenas a myvita.pt. GET /api/pedidos não envia formulário. E2E em desktop/tablet/mobile acrescentado para bloquear domínios conhecidos de analytics e validar headers da API. Não prova ausência de todo tracking em todas as interações.

Nenhuma propriedade foi identificada nem configurada; nenhuma tag foi carregada intencionalmente. Abordagem adotada: manter ausência de integração; não recolher antes de consentimento, nem enviar pings sem consentimento. Aceitação/rejeição/retirada de GA4 não aplicáveis à implementação atual sem tags, mas a não utilização requer aprovação formal solicitada ao responsável e ainda pendente. Não declarar GA4 operacional.

Se futuramente autorizado: allowlist pública explícita de páginas/eventos, sem URLs/query/referrer/títulos sensíveis, User-ID, Signals ou publicidade; Consent Mode v2 com quatro estados negados e tags só após aceitação. Controlo equivalente para rejeitar/retirar; validar payloads/rede em todos os estados antes de produção. Nunca carregar na app clínica. Alterações jurídicas sujeitas a revisão competente.

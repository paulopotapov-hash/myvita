# GA4 — consentimento e validação

Estado: bloqueado. Não foi possível identificar propriedade, GTM, CMP ou scripts. Nenhuma tag foi instalada ou ativada. Ausência de tracking não foi comprovada na aplicação real.

Na implementação real, manter integração desativada por defeito. Exigir consentimento antes de carregar tags ou enviar pedidos; negar inicialmente analytics_storage, ad_storage, ad_user_data e ad_personalization. Permitir aceitar, rejeitar e retirar de forma equivalente. Usar lista explícita de páginas/eventos públicos, excluir áreas privadas e parâmetros sensíveis, sem User-ID de pacientes nem funcionalidades publicitárias.

Testes pendentes em desktop/mobile: rede antes do consentimento, após rejeição, aceitação e retirada; persistência; navegação privada; inspeção de page_location/referrer/title e payloads. Rever eventos automáticos, retenção e configuração da propriedade. Produção depende de validação e aprovação. Texto jurídico depende do responsável competente.

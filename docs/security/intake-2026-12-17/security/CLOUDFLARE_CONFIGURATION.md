# Cloudflare — estado e validação pendente

Nenhuma zona, plano ou configuração identificados. Não foram efetuadas chamadas ou alterações à conta. Não há evidência de WAF, eventos, proxy, TLS ou cache.

Após identificar a zona e ligar acesso seguro: exportar configuração sanitizada; verificar DNS/proxy, TLS até à origem, compatibilidade Full (strict), acesso direto à origem, Managed Rules, regras customizadas, limites de autenticação/recuperação, proteção administrativa e bypass de cache clínica. Confirmar recursos incluídos no plano antes de alterar; não ativar serviços pagos.

Definir expressões e limites apenas após inventário dos caminhos e tráfego legítimo. Validar em staging e registar regra, ação, endpoint, resultado esperado/observado, evento sanitizado e falsos positivos. Preservar a política atual de crawlers, sem bypass global de WAF. Não há configuração pronta para aplicar sem estes dados.

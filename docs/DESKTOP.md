# myVita para macOS (Tauri 2)

O projeto de desenvolvimento é `myvita-updated`. A cópia antiga e o backup de 2026-11-12
permanecem intactos. A comparação encontrou o logótipo idêntico e versões mais completas
das melhorias locais antigas na árvore atual: pesquisa de pacientes no servidor com paginação,
filtros e edição de consultas, perfil/segurança e navegação por papel. A confirmação de
revogação de consentimento da versão antiga foi recuperada usando o diálogo acessível
da versão nova. Não foi feito merge geral nem copiado código antigo sobre ficheiros novos.

## Desenvolvimento

No diretório `frontend`, executar `npm ci` e `npm run desktop:dev`. O Vite serve a UI em
`http://localhost:5173` com hot reload e encaminha `/api` para o FastAPI local em
`http://localhost:8000`. Iniciar o backend de desenvolvimento separadamente, com apenas
dados de teste. Sem backend, a app mostra um estado de ligação com opção para tentar de novo.

## Produção

O frontend clínico usa a sessão em cookie HttpOnly, um cookie CSRF legível e um cabeçalho
`X-CSRF-Token`. Os cookies atuais têm `SameSite=Lax`. Uma UI empacotada em `tauri://localhost`
e uma API HTTPS noutra origem não preservam esse contrato. O build desktop de produção,
por isso, carrega a UI React publicada na **origem HTTPS oficial**, que também encaminha
`/api` pelo mesmo domínio. Não se criam tokens no armazenamento local e a página remota
não recebe permissões Tauri nem comandos Rust.

Quando a origem de produção estiver definida e validada:

```sh
cd /Users/paulopotapov/Downloads/myvita-updated/frontend
MYVITA_DESKTOP_ORIGIN=https://app.exemplo.pt npm run desktop:build
```

Substituir o domínio de exemplo pela origem real. O comando recusa valores vazios, HTTP,
localhost, credenciais e caminhos. Os artefactos `.app` e `.dmg` ficam em
`frontend/src-tauri/target/release/bundle/`. Não distribuir sem HTTPS operacional,
testes de login/MFA/CSRF no WebView, revisão das dependências, assinatura e notarização macOS.
Se a página remota estiver indisponível antes de carregar, o WebView pode mostrar o seu erro
nativo; um ecrã de recuperação nativo ainda está pendente.

## Segurança e limites

- A API e PostgreSQL não são incorporados na aplicação macOS.
- Não há permissões Tauri para o conteúdo remoto; a configuração não abre filesystem,
  shell, rede privilegiada ou armazenamento de segredos ao JavaScript.
- Os fluxos clínicos, autenticação, MFA e autorização permanecem no frontend/backend existentes.
- Testar o comportamento WebKit de cookies, CSRF, logout e links externos com a origem
  HTTPS real antes de qualquer distribuição.
- O instalador não é produzido enquanto a origem de produção não for indicada.

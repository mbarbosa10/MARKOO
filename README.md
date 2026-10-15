# MARKOO

Planejador de campanhas Meta Ads e de social mídia da agência, publicado como app web.
Esta primeira versão reproduz a página que rodava no claude.ai, sem funções novas.

## O que funciona agora

- Login com e-mail e senha (Supabase Auth)
- Banco de dados compartilhado entre os gestores (Supabase Postgres)
- Agente que gera planos, briefings e cronogramas (Claude API, chamada pelo servidor)
- Downloads de artes e CSV

## O que ainda não funciona

- **Meta Ads** (listar contas, criar e publicar campanhas): depende de um app no Meta for Developers. A página mostra os avisos de "conector indisponível" até essa ligação existir.
- **Canva**: desligado de propósito nesta versão.

## Como publicar

1. **Supabase**: crie um projeto, abra *SQL Editor* e rode `supabase/schema.sql`. Em *Authentication → Users*, crie uma conta para cada pessoa da agência e desligue *Allow new users to sign up* (Authentication → Sign In / Providers).
2. **Claude API**: crie uma chave em console.anthropic.com.
3. **Vercel**: importe este repositório. Em *Settings → Environment Variables* cadastre os valores de `.env.example`:
   - `ANTHROPIC_API_KEY`
   - `SUPABASE_URL` e `SUPABASE_ANON_KEY` (Supabase → Project Settings → API)
   - `MARKOO_OWNER_EMAILS` (e-mails dos donos, separados por vírgula)
4. Faça o deploy. Não coloque chaves no código nem em conversas.

## Como funciona

`public/index.html` é a página original. Antes dela carrega `public/markoo-runtime.js` (gerado de `src/runtime.ts` no build), que define `window.claude.use(...)` com:

| Capacidade | Onde roda |
| --- | --- |
| `db` | tabela `docs` no Supabase, caminhos como `planos/abc` |
| `sample` | `POST /api/sample` (Claude API, resposta em streaming) |
| `user` | sessão do Supabase |
| `downloads` | download pelo navegador |
| `mcp` | indisponível por enquanto |

Rodar o build: `npm install && npm run build`. Checar tipos: `npm run typecheck`.

## Segurança

Todos os usuários logados leem e escrevem tudo, como na versão do claude.ai (uma equipe só). A publicação de campanhas continua exigindo clique e confirmação na página.

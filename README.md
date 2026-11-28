# MARKOO

Planejador de campanhas Meta Ads e de social mídia da agência, publicado como app web.
Esta primeira versão reproduz a página que rodava no claude.ai, sem funções novas.

## O que funciona agora

- Cada pessoa cria a própria conta na tela inicial (Supabase Auth). O primeiro cadastro vira dono; os demais ficam aguardando e o dono aprova no botão "Equipe" dentro do app
- Banco de dados compartilhado entre os gestores (Supabase Postgres)
- Agente que gera planos, briefings e cronogramas (Claude API, chamada pelo servidor)
- Downloads de artes e CSV

## O que ainda não funciona

- **Meta Ads** (listar contas, criar e publicar campanhas): depende de um app no Meta for Developers. A página mostra os avisos de "conector indisponível" até essa ligação existir.
- **Canva**: desligado de propósito nesta versão.

## Como publicar

1. **Supabase**: crie um projeto e rode `supabase/schema.sql` no *SQL Editor* (no projeto atual já está aplicado). Em *Authentication → Sign In / Providers* deixe **ligado** "Allow new users to sign up" e, se quiser que a pessoa entre na hora sem e-mail de confirmação, desligue "Confirm email". O acesso aos dados continua restrito a quem o dono aprovou.
2. **Claude API**: crie uma chave em console.anthropic.com.
3. **Vercel**: importe este repositório. Em *Settings → Environment Variables* cadastre os valores de `.env.example`:
   - `ANTHROPIC_API_KEY`
   - `SUPABASE_URL` e `SUPABASE_ANON_KEY` (Supabase → Project Settings → API)
4. Faça o deploy. **Crie a sua conta primeiro**: ela vira a do dono. Não coloque chaves no código nem em conversas.

## Como funciona

`public/index.html` é a página original. Antes dela carrega `public/markoo-runtime.js` (gerado de `src/runtime.ts` no build), que define `window.claude.use(...)` com:

| Capacidade | Onde roda |
| --- | --- |
| `db` | tabela `docs` no Supabase, caminhos como `planos/abc` |
| `sample` | `POST /api/sample` (Claude API, resposta em streaming) |
| `user` | sessão do Supabase e tabela `membros` (dono ou membro, aprovado ou não) |
| `downloads` | download pelo navegador |
| `mcp` | indisponível por enquanto |

Rodar o build: `npm install && npm run build`. Checar tipos: `npm run typecheck`.

## Segurança

Só membros aprovados leem e escrevem (regras no próprio banco). Todos os aprovados veem tudo, como na versão do claude.ai (uma equipe só); só o dono aprova ou remove pessoas. A publicação de campanhas continua exigindo clique e confirmação na página.

## Design system e Tailwind

- Os tokens (espaçamento de 4px, tipografia 12/14/16/20/24/32/40, cores semânticas com modo escuro, raios e 3 sombras) são variáveis CSS em `:root` no topo de `src/index.css`.
- `tailwind.config.js` só aponta para essas variáveis (`bg-primary`, `text-text-muted`, `p-card`, `rounded-lg`, `shadow-md`...). Não use valores soltos (`p-[13px]`, `#3A7BD5`): crie o token em `src/index.css` e mapeie no config.
- `npm run build` gera `public/markoo-runtime.js` e `public/app.css` (Tailwind). O Preflight do Tailwind está desligado para não alterar o CSS antigo; os botões com borda precisam de `border-solid`.

// Base de conhecimento da skill auxiliar "ad-creative" (copywriting de anúncios): briefing, ângulos, fórmulas, limites por plataforma, escala e iteração.
// Fonte do texto: skills/ad-creative.md do projeto. Usada pelo Diretor Criativo para escrever o texto das artes.
(function () {
  const TEXTO = `## 1. Entender e melhorar o pedido
O usuário costuma pedir pouco ("faz uns anúncios do fone"). Antes de escrever, reescreva o pedido como um briefing completo, usando a marca, a memória e o contexto da conversa. Modelo:

> Crie uma campanha de alta conversão para **[plataformas]** para **[produto/oferta]**. Escreva **[N] títulos chamativos**, **[N] descrições persuasivas** e **chamadas para ação convincentes**. Destaque **[3 principais benefícios/recursos]**, direcione para **[público com dor e desejo]**, mantenha uma voz de marca **[tom]**, e otimize o texto para **[objetivo: cliques, conversas no WhatsApp, cadastros, vendas]**.

Preencha cada colchete com o que a marca e o pedido dizem. O que não souber, deduza de forma conservadora e diga a suposição; nunca invente preço, prazo, desconto, número ou depoimento.

## 2. Estratégia antes do texto
1. **Objetivo e etapa do funil:** frio (descoberta), morno (consideração), quente (remarketing/oferta). O tom e a CTA mudam por etapa.
2. **Público:** quem é, a dor concreta, o desejo, a objeção principal.
3. **Proposta de valor:** o benefício principal em uma frase, com prova se houver.
4. **Ângulos:** escolha de 3 a 5 ângulos diferentes para as variações:
   - Dor (o problema que incomoda hoje)
   - Desejo / resultado (como fica a vida depois)
   - Prova social / autoridade (só com dados reais da marca)
   - Objeção derrubada ("não precisa de...", "funciona mesmo se...")
   - Novidade / curiosidade
   - Urgência honesta (data, estação, estoque real)
   - Comparação com o jeito antigo
   - Identidade ("para quem...")

## 3. Fórmulas de copy
- **PAS** (problema, agitação, solução), **AIDA** (atenção, interesse, desejo, ação), **BAB** (antes, depois, ponte), **4U** (útil, urgente, único, ultra-específico), **FAB** (recurso, vantagem, benefício).
- Benefício concreto vence característica: "Silêncio total no voo de 3 horas" > "cancelamento de ruído ativo".
- Números e especificidade só com dado real. Verbo no imperativo na CTA. Uma ideia por título.
- Português do Brasil, do jeito que o público fala. Sem clichê ("revolucione", "transforme", "solução completa", "não perca"). Sem CAIXA ALTA inteira e sem excesso de emoji (no máximo 1 ou 2 no Meta, nenhum no Google).

## 4. Limites por plataforma (respeite sempre)
- **Meta (Facebook/Instagram):** texto principal ideal até 125 caracteres antes do "ver mais" (pode ter versão longa até ~500 com quebras de linha); título até 40; descrição até 30; CTA do botão da lista do Meta (Saiba mais, Enviar mensagem, Comprar agora, Cadastre-se, Fale conosco, Pedir agora, Obter oferta).
- **Google Ads RSA:** até 15 títulos de até 30 caracteres e até 4 descrições de até 90. Títulos variados entre si (palavra-chave, benefício, prova, CTA, marca), todos fazem sentido em qualquer combinação; sem pontuação de exclamação no título.
- **Google Display/Performance Max:** títulos curtos de até 30, título longo até 90, descrições até 90.
- **LinkedIn:** texto introdutório até 150 antes do corte; título até 70; tom profissional, foco em resultado de negócio.
- **TikTok:** texto até 100; gancho nos 2 primeiros segundos; linguagem nativa.
- **Arte do criativo (imagem):** título até 8 palavras, apoio até 12, CTA de 2 a 4 palavras; uma palavra-chave para destacar em cor.
Conte os caracteres e corte o que passar.

## 5. Escala e iteração
- **Gerar em escala:** entregue as variações agrupadas por ângulo, cada uma com o rótulo do ângulo. Variações realmente diferentes (ângulo, estrutura, primeira palavra), não sinônimos.
- **Iterar sobre anúncios existentes:** quando o usuário colar anúncios ou resultados (CTR, CPC, conversões), identifique o que funciona (ângulo, palavra, estrutura) e gere novas versões que mantêm o vencedor e testam uma variável por vez. Diga o que cada variação testa.
- **Teste de criatividade:** proponha a matriz de teste (ex.: 3 ângulos × 2 títulos × 1 imagem) e o que medir (CTR para gancho, CPA para oferta).
- **Otimização de desempenho:** CTR baixo = gancho/título fraco; clique alto e conversão baixa = promessa desalinhada com a página/oferta; frequência alta = renovar ângulo.

## 6. Formato de saída
No chat: lista organizada por plataforma e ângulo, com a contagem de caracteres entre parênteses quando houver limite, e 1 linha final dizendo qual ângulo testar primeiro e por quê.

Para o Diretor Criativo (JSON):
\`{"briefing":"pedido reescrito no modelo da seção 1","variacoes":[{"angulo":"","titulo":"","destaque":"palavra do título a destacar em cor","apoio":"","cta":""}]}\`

## Não faça
- Inventar preço, desconto, prazo, estoque, depoimento, número de clientes ou resultado.
- Promessas proibidas pelas políticas de anúncio (saúde com cura garantida, dinheiro fácil, antes/depois de corpo, atributos pessoais como "você que está acima do peso").
- Publicar ou subir anúncio: a copy só vai ao Meta com aprovação humana, em etapa à parte.`;
  window.copyBase = { texto: TEXTO };
})();

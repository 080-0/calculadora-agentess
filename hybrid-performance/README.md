# HYBRID PERFORMANCE

Aplicativo pessoal (PWA instalável no iPhone) para musculação, corrida, ciclismo/cardio, HYROX, CrossFit,
nutrição, saúde intestinal, recuperação e evolução física. Interface em português, mobile‑first,
modo escuro padrão (com modo claro) e **armazenamento persistente real** no aparelho (IndexedDB),
com sincronização opcional em nuvem (Supabase + PostgreSQL + Row Level Security).

> Os valores nutricionais, calorias gastas, 1RM e prontidão são **estimativas** e estão sinalizados como tal no app.
> O app não faz diagnósticos médicos.

---

## 1. Executar localmente

Requisitos: Node.js 20+.

```bash
cd hybrid-performance
npm install
npm run dev        # http://localhost:5173 (abra no celular pela mesma rede com --host)
npm test           # testes automatizados (Vitest)
npm run build      # gera a versão de produção em dist/
npm run preview    # serve dist/ localmente (http://localhost:4173)
```

Para testar no iPhone pela rede local: `npm run dev -- --host` e abra o IP exibido no Safari.
(O service worker/instalação só funciona em HTTPS — veja a hospedagem abaixo.)

## 2. Estrutura

```
hybrid-performance/
├─ index.html                 # metatags iOS (standalone, status bar, apple-touch-icon)
├─ vite.config.ts             # React + Tailwind + Vite PWA (manifest, service worker, cache offline)
├─ public/icons/              # ícone SVG, 192, 512, maskable e apple-touch-icon (scripts/gen-icons.mjs)
├─ supabase/schema.sql        # tabela + RLS + bucket privado de fotos (opcional)
└─ src/
   ├─ db/
   │  ├─ types.ts             # modelo de dados (id único, createdAt, updatedAt, sync)
   │  ├─ db.ts                # Dexie/IndexedDB, save()/remove() com tombstones p/ sincronização
   │  ├─ seed.ts              # perfil, treinos A–D, planejamento semanal e dieta iniciais
   │  ├─ foods.ts             # base de alimentos do app (valores aproximados por 100 g)
   │  └─ catalog/             # catálogo embutido: TACO 4ª ed. completa + base regional Nordeste/Ceará (receitas calculadas)
   ├─ lib/
   │  ├─ progression.ts       # dupla progressão, estagnação, comparação com sessão anterior
   │  ├─ strength.ts          # volume, 1RM estimado (Epley), recordes, histórico
   │  ├─ plan.ts              # planejado × realizado, vigência do plano, reprogramação, status do dia
   │  ├─ sports.ts            # pace, velocidade, calorias estimadas, recordes 5k/10k/21k
   │  ├─ importers.ts         # GPX, TCX, FIT (leitor próprio), CSV e texto de prints (OCR)
   │  ├─ ocr.ts               # Tesseract.js (OCR no próprio aparelho)
   │  ├─ nutrition.ts         # leitura de rótulos, somatórios
   │  ├─ interpreter.ts       # interpretador local: sinônimos, digitação, contexto ("1 de carne"), medidas caseiras, pratos compostos
   │  ├─ diet-chat.ts         # assistente de calorias: correções conversando, importar análise, memória pessoal
   │  ├─ readiness.ts         # prontidão/recuperação a partir do check-in
   │  ├─ report.ts            # relatório semanal inteligente
   │  ├─ achievements.ts      # conquistas
   │  ├─ backup.ts            # JSON (exportar/importar/mesclar), CSV, exclusão total
   │  └─ sync.ts              # sincronização IndexedDB ⇄ Supabase (push/pull, last-write-wins)
   ├─ components/             # UI (cards, sheets, campos numéricos, anéis, gráficos Recharts)
   ├─ screens/                # Início, Calendário, Esportes, Nutrição, Evolução, Perfil, Check-in
   └─ test/                   # testes unitários e de banco de dados
```

## 3. Funcionalidades principais

| Área | O que já funciona |
|---|---|
| Início | saudação, treinos de hoje com “Iniciar”, calendário semanal colorido (verde/amarelo/vermelho/cinza/azul, pontos por modalidade), metas semanais (musculação 0/4, corrida 0/3, cardio, proteína, hidratação), calorias/proteína do dia, água, gasto estimado, km e volume da semana, peso e abdômen, prontidão |
| Calendário | visão mensal, navegação por mês/ano, cores por modalidade, contagem mensal, detalhes do dia, registro retroativo, edição/exclusão, reprogramar ou remover treinos (com desfazer), alimentação do dia |
| Musculação | botões A/B/C/D (+ criar E, F…), edição de modelos, adaptação inicial (2 séries por 2 semanas), modo rápido e detalhado, tipos de série, RIR, pré-preenchimento com o treino anterior, tipo de carga (halter, total, máquina, peso corporal), cronômetro com pausa, descanso 60/90/120/180 s com som, adicionar/remover séries, substituir/reordenar/adicionar exercícios, salvamento automático, resumo com recordes e comparação, histórico permanente |
| Imagens dos exercícios | miniatura 72×72 à esquerda de cada exercício (lista do treino e treino em andamento) com grupo, séries × reps, última carga e check; toque na imagem amplia e anima as 2 posições do movimento; biblioteca universal com 330 exercícios (285 ilustrados) em PT/EN, incluindo funcionais, HYROX e CrossFit; associação automática pelo nome só quando inequívoca (senão: escolher na biblioteca ou foto própria); imagens WebP servidas pelo próprio app e guardadas offline. Ilustrações: Everkinetic, CC BY-SA 4.0 (`public/exercises/LICENSE.md`, `scripts/build-exercise-images.py`) |
| Progressão | dupla progressão com RIR/falha, sugestão de aumento/manutenção/redução **sem alterar a carga automaticamente**, estagnação, recordes, volume = Σ carga × reps; modo rápido não inventa séries |
| Corrida | formulário completo, tipos de treino, pace/velocidade automáticos, importação (print, GPX, FIT, TCX, CSV) com tela de revisão, km semanal/mensal, pace em distâncias comparáveis, FC, recordes 5k/10k/21k comprovados, tênis com km automática e alerta de limite, géis/hidratação em longões |
| Bike/Cardio, HYROX, CrossFit, Outros | registros específicos, estações HYROX com histórico e evolução de simulados, WOD/AMRAP/EMOM/For Time com RX/Scaled e PRs, modalidades personalizadas |
| Nutrição | plano do PDF/briefing, metas por dia da semana, planejado × consumido, “comi como planejado”/“comi diferente”, substituir e alterar quantidades, refeições extras, busca na base, linguagem natural, **assistente de calorias em chat** (texto ou voz: “3 colheres de arroz e 100 g de frango” → calorias e macros, com peso da colher por alimento, rasa/cheia, frações; registra a refeição com um toque), rótulo por foto (OCR), código de barras (Open Food Facts), água, alertas de proteína |
| Saúde intestinal | escalas 0–10, Bristol, evacuações, alimentos monitorados (sugeridos a partir das refeições), sono, estresse, gráficos e associações apresentadas como hipóteses |
| Jejum | opcional (desativado por padrão), 12:12, 14:10, 16:8, personalizado, cronômetro, histórico, janela alimentar |
| Evolução | filtros 7d/30d/90d/6m/1a/tudo/personalizado; corpo (peso, medidas, abdômen manhã × noite, fotos com comparação), musculação (por exercício, 1RM estimado, volume, frequência, séries por grupo, A×B×C×D), corrida, nutrição (médias, aderência, hidratação), geral (conclusão do plano, dias ativos, frequência por modalidade, mapa anual estilo GitHub, conquistas), relatório semanal |
| Perfil | dados e metas editáveis, planejamento semanal com vigência (histórico preservado), tema, backup, CSV, nuvem, instruções de instalação, integrações |

## 4. Hospedagem (HTTPS)

O build é estático (`dist/`). Qualquer hospedagem HTTPS funciona:

- **Vercel**: “New Project” → importe o repositório → *Root Directory* `hybrid-performance` → Framework *Vite* → Deploy.
- **Netlify**: *Base directory* `hybrid-performance`, *Build command* `npm run build`, *Publish directory* `hybrid-performance/dist`.
- **Cloudflare Pages**: mesmas configurações (build `npm run build`, saída `dist`, raiz `hybrid-performance`).
- **GitHub Pages (já configurado)**: o workflow `.github/workflows/deploy-hybrid-performance.yml` testa, gera e publica o app
  a cada alteração no `main`. Só é preciso, uma única vez, ir em *Settings › Pages › Build and deployment › Source* e escolher
  **GitHub Actions**. Endereço: `https://080-0.github.io/calculadora-agentess/`.

Variáveis opcionais (somente se quiser nuvem pré-configurada): `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`
(veja `.env.example`). A chave *anon* é pública por design; **nunca** use a `service_role` no frontend.

## 5. Instalação no iPhone

1. Abra o endereço HTTPS do app no **Safari**.
2. Toque em **Compartilhar** (quadrado com seta).
3. Selecione **Adicionar à Tela de Início**.
4. Confirme em **Adicionar**.

O app abre em tela cheia, funciona offline para registros e mantém os dados após fechar o app ou reiniciar o celular.
As mesmas instruções estão em *Perfil › Instalar no iPhone*.

## 6. Backup

- *Perfil › Backup e exportação › Fazer backup (JSON)*: gera um arquivo com **todos** os dados (fotos incluídas).
  No iPhone abre o menu de compartilhamento — salve em *Arquivos/iCloud Drive*.
- *Importar backup JSON*: **Mesclar** (mantém a versão mais recente de cada registro, sem duplicar) ou **Substituir tudo**.
- Exportações CSV: treinos (uma linha por série), atividades e evolução corporal (separador `;`, compatível com Excel pt-BR).
- Relatório em PDF: *Evolução › Relatório › Exportar PDF* (impressão → Salvar como PDF).
- O app exibe a data do último backup e lembra de fazê-lo semanalmente.
- Exclusão total exige confirmação dupla (digitar `EXCLUIR`).

> Importante: o Safari pode limpar dados de sites **não instalados** e sem uso por muito tempo. Instale o app na Tela de
> Início (o app também solicita armazenamento persistente) e mantenha backups ou a sincronização em nuvem.

## 7. Nuvem (opcional): Supabase

1. Crie um projeto em supabase.com.
2. No *SQL Editor*, execute `supabase/schema.sql` (cria a tabela `records`, políticas **RLS** por usuário e bucket **privado** `photos`).
3. Em *Authentication › Providers*, mantenha *Email* habilitado.
4. No app: *Perfil › Nuvem* → informe URL e chave **anon** → *Criar conta* / *Entrar*.

Funcionamento: cada gravação local recebe `updatedAt` e `sync = 0`. A sincronização envia pendências, exclusões (tombstones)
e fotos (Storage privado), depois baixa alterações de outros aparelhos (resolução *last‑write‑wins*). Roda ao abrir o app,
ao voltar a conexão e a cada 5 minutos. Sem configuração, tudo continua 100% local.

## 8. Integrações

Nenhuma integração é simulada. Requisitos reais:

- **Garmin Connect / TrainingPeaks**: APIs restritas a parceiros aprovados, OAuth e backend. Alternativa: exportar FIT/GPX/TCX/CSV ou enviar print.
- **Strava**: OAuth 2.0 com *client secret* guardado em backend (ex.: Supabase Edge Function). Alternativa: GPX/TCX/CSV.
- **Apple Health / Apple Watch**: HealthKit só é acessível por app nativo iOS. Alternativa: exportações/prints.
- **Assistente de calorias (sem custo)**: tudo roda no aparelho, offline, sem API paga. Base: TACO 4ª ed. (NEPA/UNICAMP, via raulfdm/taco-api, MIT) + base regional com receitas calculadas a partir da TACO (o campo `source` de cada item diz de onde vem o valor; carne de sol, queijo coalho, nata e calabresa não existem na TACO e usam aproximações declaradas). Correções conversando atualizam a mesma refeição. Referências pessoais e atalhos ficam no banco (`foods` com `personal: true` e `mealShortcuts`), entram no backup e na sincronização.
- **Foto do prato**: a foto é anexada ao registro (tabela `photos`, pose “Refeição”, ~800 px) e o usuário escolhe os alimentos com poucos toques. Não há reconhecimento automático: modelos gratuitos que rodam no Safari/iPhone (Food-101 e afins) não cobrem pratos brasileiros com segurança. Para análise por IA sem custo para o app, use “Importar análise nutricional”: o app copia um prompt padronizado, o usuário cola no assistente que já usa e cola a resposta de volta (JSON, tabela ou lista).

O ponto de extensão é `src/lib/importers.ts` (todo importador devolve `ImportedActivity` revisada antes de salvar) e
`src/lib/sync.ts` (dados já estruturados por usuário no Supabase, prontos para Edge Functions de integração).

## 9. Testes

```bash
npm test
```

Cobrem: dupla progressão (aumento, manutenção, redução, RIR 0, aquecimento, modo rápido, estagnação), volume, 1RM,
recordes, planejamento com vigência e reprogramação, status do dia, pace/tempo, recordes de corrida, interpretação de
linguagem natural, leitura de rótulo, prontidão, importadores GPX/TCX/FIT/CSV/OCR, seed do banco, `save`/`remove`,
backup/restauração sem duplicidade. Também há verificação ponta a ponta feita com Playwright (fluxos de treino, corrida,
nutrição, calendário, evolução e persistência após recarregar).

## 10. Observação sobre o PDF de referência

O PDF citado no briefing não estava no repositório. A dieta e os treinos A–D foram cadastrados a partir do texto do
briefing (que descreve o mesmo conteúdo). Tudo é editável em *Nutrição › Plano* e *Esportes › Musculação*.

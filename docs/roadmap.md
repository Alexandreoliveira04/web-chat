# Próximos passos

O que ficou pendente ou foi planejado. Atualizado no fim de novembro de 2026, com a
aplicação publicada no Google Cloud e o deploy automático pela `main` funcionando.

## Entrega do bimestre

- [x] **Aplicação publicada** no Google Cloud Run, com banco PostgreSQL em nuvem (Neon) e
  arquivos no Cloud Storage: https://webchat-526263320837.us-central1.run.app
- [x] **Deploy automático** a cada merge na `main`, pelo GitHub Actions.
- [x] **Documentação técnica** atualizada: sete módulos, 15 migrations e 282 testes.
- [ ] **Enviar a URL e a documentação em PDF.**

## Chamadas de voz

- [ ] **Toque próprio.** O toque atual é gerado por código (`frontend/lib/ringtone.ts`). Para
  usar uma gravação, coloque os arquivos em `frontend/public/sounds/` e troque as chamadas de
  `playRingtone` em `useVoiceCall.ts` por uma função que toque o arquivo em loop. Ver
  [lib](frontend/modules/libs.md#ringtonets).
- [x] **Servidor TURN** (Metered, plano grátis), para o áudio conectar também atrás de redes
  restritivas. Se a cota de 500 MB não bastar, trocar de provedor (por exemplo o TURN da
  Cloudflare) muda só o arquivo de `ICE_SERVERS`.
- [ ] **Chamada em grupo.** Primeiro com uma conexão por par de participantes (funciona bem
  até umas 4–5 pessoas), com sala de voz por conversa, como no Discord: entra e sai quando
  quiser, e todos veem quem está na sala. Para grupos grandes, trocar por um servidor de
  mídia (SFU), como o LiveKit.
- [ ] **Indicador de quem está falando**, medindo o volume com um `AnalyserNode` do Web Audio
  e acendendo o avatar.
- [ ] **Histórico de chamadas** na conversa ("Chamada de voz · 12 min").
- [ ] **Compartilhar tela**, com `getDisplayMedia`, no mesmo fluxo da chamada.

## Jogos

Área de jogos na barra lateral e atalho no cabeçalho da conversa. Entrega em fases, na branch
`feat/jogos`. Ver [game](backend/modules/game.md).

- [x] **Fase 1 — módulo `game` e jogo da velha** de ponta a ponta: servidor como autoridade,
  `GameEngine` por jogo, tabela `games` (`V13`, estado em `TEXT`) com `@Version`, desafio pela
  área de jogos ou pela conversa, aviso de desafio recebido, revanche.
- [x] **Validar a migration `V13` no PostgreSQL real** (`docker compose up` e subir o backend):
  os testes usam H2 com o schema gerado pelas entidades.
- [x] **Fase 2 — damas** com regras brasileiras: motor próprio com captura obrigatória, lei
  da maioria, captura para trás e dama que voa.
- [x] **Fase 3 — xadrez** com o chesslib: roque, en passant, promoção, xeque-mate e empates
  (afogamento, repetição, material insuficiente, 50 lances).
- [x] **Fase 4 — jogos solo**: campo minado e paciência no navegador, com ranking de tempo
  salvo no servidor (`V14`, validada no PostgreSQL real).
- [x] **Proposta de empate e relógio** no xadrez e nas damas (3, 5 ou 10 minutos), com o
  servidor controlando o tempo (`V15`).
- [ ] **Incremento por jogada** (por exemplo, 3+2) e ritmos personalizados.
- [ ] **Testes automatizados** de `lib/minesweeper.ts` e `lib/solitaire.ts` quando o frontend
  ganhar uma suíte (hoje foram conferidos com um script avulso).
- [ ] **Jogar e conversar ao mesmo tempo**: no desktop, partida e conversa lado a lado.
- [ ] **Tempo limite** para desafio sem resposta e partida abandonada.

## Arquivos

- [ ] **Validar o tipo no upload do chat.** Hoje qualquer arquivo de até 10 MB é aceito.
- [ ] **Apagar do Cloud Storage** o arquivo de uma mensagem apagada e as fotos de perfil e de
  grupo substituídas.
- [ ] **URLs assinadas com validade** em vez de URLs públicas, antes de ir para produção.

## Qualidade

- [ ] **Corrigir os 2 erros antigos de lint do frontend** (um `any` e um `@ts-ignore`, os
  dois em `components/ChatWindow.tsx`).
- [ ] **Testes de frontend**: Testing Library para os componentes e Playwright para o fluxo
  completo, incluindo dois usuários conversando.
- [ ] **Testcontainers com PostgreSQL** nos testes de integração, para validar o SQL real em
  vez do H2.

## Produção

- [x] **Publicar no Google Cloud** com o script `deploy/gcp.sh` (Cloud Run, banco no Neon e
  Cloud Storage, com HTTPS automático). Ver [deploy](deploy.md).
- [x] **Deploy automático** a cada merge na `main`, pelo GitHub Actions (ver
  [deploy](deploy.md#deploy-automático-pela-main)).
- [ ] **Broker externo** (RabbitMQ ou Redis), caso seja preciso mais de uma instância: hoje
  mensagens em tempo real, presença e chamadas vivem na memória de um processo.
- [ ] **Refresh token**, para não precisar de novo login quando o JWT expira.

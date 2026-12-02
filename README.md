# Web Chat

Chat interno entre colaboradores, em tempo real.

| | |
| --- | --- |
| **Sistema** | Web Chat |
| **Disciplina** | Programação para Web II — UNAERP (Universidade de Ribeirão Preto) |
| **Aplicação publicada** | **https://webchat-526263320837.us-central1.run.app** |
| **Repositório** | https://github.com/Alexandreoliveira04/web-chat |
| **Documentação completa (PDF)** | entregue no portal da disciplina; este README espelha as mesmas seções |

**Integrantes**

| Nome | RA |
| ---- | -- |
| Alexandre Rodrigues de Oliveira | 843950 |
| Leonardo Martins Guimarães Elias | 842748 |
| Renê Sant'Anna de Lima | 842640 |
| Sávio Mariguela Decaro | 842735 |

**Sumário:** [1. Visão geral e escopo](#1-visão-geral-e-escopo) ·
[2. Arquitetura](#2-arquitetura-do-sistema) ·
[3. Banco de dados](#3-modelagem-do-banco-de-dados) ·
[4. Rotas](#4-rotas-e-endpoints) ·
[5. Implantação](#5-guia-de-implantação-deploy) ·
[6. Evidências](#6-evidências-de-funcionamento) ·
[Testes](#testes) · [Documentação técnica](#documentação-técnica)

---

## 1. Visão geral e escopo

### Problema

Equipes pequenas costumam conversar por aplicativos pessoais, misturando assuntos de
trabalho com a vida particular e espalhando arquivos em vários lugares. O Web Chat reúne
em uma única aplicação web, acessível pelo navegador, as conversas individuais e em grupo,
a troca de arquivos e as chamadas de voz entre colaboradores. Tudo é atualizado em tempo
real, sem recarregar a página. Uma área de jogos completa o espaço de convivência da equipe.

### Público-alvo

Colaboradores de uma mesma empresa ou equipe, como empresas pequenas e médias, setores
internos e grupos de estudo, que precisam de um canal de comunicação próprio. O acesso
pode ser pelo computador ou pelo celular.

### Requisitos funcionais

| Código | Requisito |
| ------ | --------- |
| RF01 | Cadastrar usuário com nome, e-mail e senha |
| RF02 | Entrar com e-mail e senha, recebendo um token de acesso (JWT) |
| RF03 | Editar o próprio perfil: nome e foto |
| RF04 | Listar os colaboradores com a presença (online/offline) |
| RF05 | Iniciar conversa individual, única por par de usuários |
| RF06 | Criar, listar, consultar, renomear, trocar a foto e excluir grupos (excluir é só para o dono) |
| RF07 | Adicionar e remover participantes do grupo e sair do grupo |
| RF08 | Enviar, listar (histórico paginado), editar e excluir mensagens (editar e excluir é só para o autor) |
| RF09 | Mostrar confirmação de leitura por participante e contador de mensagens não lidas |
| RF10 | Buscar conversas pelo nome do grupo, por participante ou pelo conteúdo das mensagens |
| RF11 | Enviar fotos, vídeos e documentos de até 10 MB, com galeria por conversa |
| RF12 | Fazer chamada de voz individual |
| RF13 | Desafiar colaboradores para jogo da velha, damas e xadrez, com as jogadas validadas no servidor |
| RF14 | Jogar campo minado e paciência, com ranking de tempo |
| RF15 | Permitir ao administrador alterar os dados e o papel (USER/ADMIN) dos usuários |

### Requisitos não funcionais

| Código | Requisito |
| ------ | --------- |
| RNF01 | **Segurança:** senhas guardadas com hash BCrypt; token JWT com validade de 1 hora; rotas protegidas (`401` sem token, `403` sem permissão); papéis USER e ADMIN |
| RNF02 | **Validação** no front-end (atributos dos formulários) e no back-end (Bean Validation, com erro `400` padronizado) |
| RNF03 | **Proteção contra SQL Injection:** acesso ao banco só pelo JPA/Hibernate, com consultas parametrizadas e nenhuma SQL montada por concatenação |
| RNF04 | **Proteção contra XSS:** o React escapa todo texto exibido, e o projeto não usa `dangerouslySetInnerHTML` |
| RNF05 | **Tempo real:** mensagens, leitura, presença e grupos atualizados por WebSocket (STOMP) |
| RNF06 | **Banco relacional em nuvem:** PostgreSQL no Neon, com schema versionado pelo Flyway e nomes em `snake_case` |
| RNF07 | **Publicação:** acesso público por HTTPS no Google Cloud Run |
| RNF08 | **Credenciais fora do repositório:** variáveis de ambiente e Google Secret Manager; o repositório só tem o `.env.example` |
| RNF09 | **Responsividade:** a interface funciona no computador e no celular |
| RNF10 | **Qualidade:** 282 testes automatizados, que rodam antes de cada publicação |

---

## 2. Arquitetura do sistema

![Arquitetura do Web Chat](docs/diagramas/arquitetura.png)

O **cliente** é a interface em Next.js, que roda no navegador. Ela fala com o **servidor**
de duas formas:

- **REST** (`/api/v1`) para as operações de cadastro, consulta, edição e exclusão;
- **WebSocket/STOMP** (`/ws`) para receber os eventos em tempo real.

O servidor é um **monólito modular em Spring Boot**. Cada módulo segue as mesmas camadas
do padrão MVC:

| Camada | Papel |
| ------ | ----- |
| `controller` | recebe a requisição HTTP, valida a entrada (`@Valid`) e devolve o DTO |
| `service` | regras de negócio e transações |
| `repository` | acesso a dados com Spring Data JPA |
| `entity` | o modelo, mapeado para as tabelas |
| `dto` | os formatos de entrada e de saída da API |

O **banco** é PostgreSQL em nuvem (Neon). Os arquivos ficam no Google Cloud Storage. Em
produção, front-end e back-end sobem juntos em um único container no Cloud Run: o
Spring Boot serve a API e também os arquivos estáticos do front.

O caminho de uma mensagem, do envio à confirmação de leitura, está em
[docs/diagramas/sequencia-mensagem.png](docs/diagramas/sequencia-mensagem.png).

### Estrutura de diretórios

```text
web-chat/
├── backend/                         API REST + WebSocket (Java 17, Spring Boot 3.5, Maven)
│   └── src/
│       ├── main/java/br/edu/webchat/
│       │   ├── auth/                login, cadastro, JWT e configuração do Spring Security
│       │   ├── user/                usuários, perfil, papéis e foto
│       │   ├── chat/                conversas, grupos, mensagens, leitura, presença e WebSocket
│       │   ├── storage/             upload de arquivos para o Google Cloud Storage
│       │   ├── call/                sinalização das chamadas de voz (WebRTC)
│       │   ├── game/                partidas, motores dos jogos e ranking
│       │   └── shared/              erros padronizados, CORS e health check
│       │       (em cada módulo: controller/ service/ repository/ entity/ dto/)
│       ├── main/resources/
│       │   ├── application.yml      configuração lida das variáveis de ambiente
│       │   └── db/migration/        15 migrations do Flyway (V1 a V15)
│       └── test/                    testes unitários, de controller e de integração
├── frontend/                        interface (Next.js 16, React 19, TypeScript, Tailwind)
│   ├── app/                         páginas: / (redireciona), /login e /chat
│   ├── components/                  componentes de tela (conversa, grupos, chamadas, jogos)
│   └── lib/                         cliente REST, cliente STOMP, WebRTC e regras dos jogos solo
├── docs/
│   ├── schema.sql                   schema completo do banco
│   ├── diagramas/                   arquitetura, DER, sequência e deploy
│   ├── evidencias/                  capturas da aplicação publicada
│   ├── backend/ frontend/           documentação técnica por módulo
│   └── deploy.md                    deploy no Google Cloud em detalhes
├── deploy/                          scripts de deploy (gcp.sh, github-actions.sh) e trava de custo
├── .github/workflows/deploy.yml     testes e deploy automático a cada merge na main
├── .env.example                     variáveis de ambiente, sem valores reais
├── compose.yaml                     PostgreSQL e emulador do Cloud Storage para desenvolvimento
└── Dockerfile                       build do front e do back em uma única imagem
```

---

## 3. Modelagem do banco de dados

![Diagrama entidade-relacionamento](docs/diagramas/der.png)

São seis tabelas, todas em `snake_case`: a chave primária é sempre `id` e as estrangeiras
são `<entidade>_id`. A relação principal do sistema é **chats 1:N messages**: uma conversa
tem muitas mensagens, e cada mensagem pertence a uma conversa. Usuários e conversas se
ligam N:N por `chat_participants`.

O script completo, com todas as restrições e índices, está em
[docs/schema.sql](docs/schema.sql).

### Dicionário de dados

**users**: colaboradores.

| Coluna | Tipo | Restrições |
| ------ | ---- | ---------- |
| `id` | BIGINT (identity) | PK |
| `name` | VARCHAR(100) | NOT NULL |
| `email` | VARCHAR(255) | NOT NULL, UNIQUE (`uk_users_email`) |
| `password` | VARCHAR(100) | NOT NULL (hash BCrypt) |
| `status` | VARCHAR(20) | NOT NULL (ONLINE/OFFLINE) |
| `role` | VARCHAR(20) | NOT NULL, padrão `USER` (USER/ADMIN) |
| `avatar_url` | VARCHAR(500) | foto de perfil, opcional |
| `created_at`, `updated_at` | TIMESTAMPTZ | NOT NULL |

**chats**: conversas individuais (`DIRECT`) e grupos (`GROUP`).

| Coluna | Tipo | Restrições |
| ------ | ---- | ---------- |
| `id` | BIGINT (identity) | PK |
| `type` | VARCHAR(20) | NOT NULL, padrão `DIRECT` |
| `direct_key` | VARCHAR(40) | UNIQUE; só em `DIRECT` (par de ids, ex.: `3:7`) |
| `name` | VARCHAR(100) | obrigatório em `GROUP`, vazio em `DIRECT` |
| `owner_id` | BIGINT | FK → `users.id`; dono, obrigatório em `GROUP` |
| `avatar_url` | VARCHAR(500) | foto, só em `GROUP` |
| `created_at`, `updated_at` | TIMESTAMPTZ | NOT NULL |

CHECK `ck_chats_type`: um `DIRECT` tem `direct_key` e não tem nome nem dono; um `GROUP` tem
nome e dono e não tem `direct_key`.

**messages**: mensagens de uma conversa.

| Coluna | Tipo | Restrições |
| ------ | ---- | ---------- |
| `id` | BIGINT (identity) | PK |
| `chat_id` | BIGINT | NOT NULL, FK → `chats.id` ON DELETE CASCADE |
| `sender_id` | BIGINT | NOT NULL, FK → `users.id` |
| `content` | VARCHAR(2000) | NOT NULL; não pode ser vazio enquanto a mensagem existir |
| `created_at` | TIMESTAMPTZ | NOT NULL |
| `edited_at` | TIMESTAMPTZ | preenchido na edição |
| `deleted_at` | TIMESTAMPTZ | preenchido na exclusão pelo autor |

**chat_participants**: quem participa de cada conversa (N:N entre `users` e `chats`).

| Coluna | Tipo | Restrições |
| ------ | ---- | ---------- |
| `chat_id` | BIGINT | PK (composta), FK → `chats.id` ON DELETE CASCADE |
| `user_id` | BIGINT | PK (composta), FK → `users.id` |
| `last_read_message_id` | BIGINT | FK → `messages.id` ON DELETE SET NULL; última mensagem lida |
| `joined_at` | TIMESTAMPTZ | NOT NULL |

**games**: partidas entre dois colaboradores.

| Coluna | Tipo | Restrições |
| ------ | ---- | ---------- |
| `id` | BIGINT (identity) | PK |
| `type` | VARCHAR(30) | NOT NULL (TIC_TAC_TOE, CHECKERS, CHESS) |
| `status` | VARCHAR(20) | NOT NULL; CHECK: INVITED, IN_PROGRESS ou FINISHED |
| `result` | VARCHAR(20) | obrigatório só quando `FINISHED` |
| `chat_id` | BIGINT | FK → `chats.id` ON DELETE SET NULL (conversa de onde saiu o desafio) |
| `challenger_id`, `opponent_id` | BIGINT | NOT NULL, FK → `users.id`; CHECK: os dois precisam ser diferentes |
| `winner_id`, `draw_offered_by` | BIGINT | FK → `users.id` |
| `state` | TEXT | NOT NULL (tabuleiro em JSON) |
| `version` | BIGINT | NOT NULL, padrão 0 (controle de concorrência) |
| `time_control_ms`, `challenger_time_ms`, `opponent_time_ms` | BIGINT | relógio; `time_control_ms` > 0 |
| `turn_started_at`, `turn_deadline_at` | TIMESTAMPTZ | controle do tempo da vez |
| `created_at`, `updated_at` | TIMESTAMPTZ | NOT NULL |
| `finished_at` | TIMESTAMPTZ | fim da partida |

**solo_results**: tempos dos jogos solo.

| Coluna | Tipo | Restrições |
| ------ | ---- | ---------- |
| `id` | BIGINT (identity) | PK |
| `user_id` | BIGINT | NOT NULL, FK → `users.id` |
| `game` | VARCHAR(30) | NOT NULL (MINESWEEPER, SOLITAIRE) |
| `mode` | VARCHAR(20) | NOT NULL (dificuldade) |
| `duration_ms` | BIGINT | NOT NULL, CHECK > 0 |
| `moves` | INTEGER | CHECK >= 0, opcional |
| `created_at` | TIMESTAMPTZ | NOT NULL |

---

## 4. Rotas e endpoints

Base: `/api/v1`. Corpo e resposta em JSON. Nas rotas que exigem autenticação, o token vai
no cabeçalho `Authorization: Bearer <token>`. Sem token, a resposta é `401`; sem
permissão, `403`. Os erros seguem um formato único:
`{ timestamp, status, error, message, path, fields }`.

**Autenticação e usuários**

| Método | Rota | Parâmetros | Autenticação | Resposta |
| ------ | ---- | ---------- | ------------ | -------- |
| GET | `/health` | — | não | `200` `{ "status": "UP" }` |
| POST | `/auth/register` | corpo: `name` (2–100), `email`, `password` (6–100) | não | `201` usuário criado; `409` e-mail já usado |
| POST | `/auth/login` | corpo: `email`, `password` | não | `200` `{ token, tokenType, expiresIn }`; `401` credenciais inválidas |
| GET | `/users` | — | sim | `200` lista de usuários |
| GET | `/users/me` | — | sim | `200` usuário logado |
| PUT | `/users/me` | corpo: `name` | sim | `200` usuário atualizado |
| POST | `/users/me/avatar` | multipart: `file` (imagem) | sim | `200` usuário com a nova foto |
| GET | `/users/{id}` | caminho: `id` | sim | `200` usuário; `404` |
| PUT | `/users/{id}` | caminho: `id`; corpo: `name` | sim, ADMIN | `200` usuário atualizado |
| PATCH | `/users/{id}/role` | caminho: `id`; corpo: `role` (USER/ADMIN) | sim, ADMIN | `200` usuário atualizado |

**Conversas e grupos**

| Método | Rota | Parâmetros | Autenticação | Resposta |
| ------ | ---- | ---------- | ------------ | -------- |
| GET | `/chats` | consulta: `search` (opcional) | sim | `200` conversas do usuário |
| POST | `/chats` | corpo: `participantId` | sim | `201` conversa criada; `200` se já existia |
| POST | `/chats/groups` | corpo: `name` (até 100), `participantIds` (1–49) | sim | `201` grupo criado |
| GET | `/chats/{chatId}` | caminho: `chatId` | sim, participante | `200` conversa; `403`; `404` |
| PATCH | `/chats/{chatId}` | caminho: `chatId`; corpo: `name` | sim, dono | `200` grupo renomeado |
| DELETE | `/chats/{chatId}` | caminho: `chatId` | sim, dono | `204` grupo excluído com as mensagens |
| POST | `/chats/{chatId}/avatar` | caminho: `chatId`; multipart: `file` | sim, dono | `200` grupo com a nova foto |
| POST | `/chats/{chatId}/participants` | caminho: `chatId`; corpo: `userId` | sim, dono | `200` grupo; `409` já participa |
| DELETE | `/chats/{chatId}/participants/{participantId}` | caminho: `chatId`, `participantId` | sim, dono | `200` grupo sem o participante |
| DELETE | `/chats/{chatId}/participants/me` | caminho: `chatId` | sim, participante | `204` saiu do grupo |

**Mensagens**

| Método | Rota | Parâmetros | Autenticação | Resposta |
| ------ | ---- | ---------- | ------------ | -------- |
| GET | `/chats/{chatId}/messages` | consulta: `before` (id, opcional), `size` (1–100, padrão 50) | sim, participante | `200` `{ messages, hasMore, nextBefore }` |
| GET | `/chats/{chatId}/messages/shared` | caminho: `chatId` | sim, participante | `200` mensagens com arquivos e links |
| POST | `/chats/{chatId}/messages` | corpo: `content` (até 2000) | sim, participante | `201` mensagem criada |
| PATCH | `/chats/{chatId}/messages/{messageId}` | corpo: `content` | sim, autor | `200` mensagem editada |
| DELETE | `/chats/{chatId}/messages/{messageId}` | caminho: `chatId`, `messageId` | sim, autor | `200` mensagem marcada como excluída |
| PATCH | `/chats/{chatId}/messages/read` | caminho: `chatId` | sim, participante | `200` marcador de leitura |

**Arquivos e chamadas**

| Método | Rota | Parâmetros | Autenticação | Resposta |
| ------ | ---- | ---------- | ------------ | -------- |
| POST | `/files/upload` | multipart: `file` (até 10 MB) | sim | `200` `{ url }` |
| GET | `/calls/ice-servers` | — | sim | `200` lista de servidores STUN/TURN |

**Jogos**

| Método | Rota | Parâmetros | Autenticação | Resposta |
| ------ | ---- | ---------- | ------------ | -------- |
| GET | `/games` | — | sim | `200` partidas do usuário |
| POST | `/games` | corpo: `type`, `opponentId`, `chatId` (opcional), `timeControlMinutes` (3, 5 ou 10) | sim | `201` desafio criado |
| GET | `/games/{gameId}` | caminho: `gameId` | sim, jogador | `200` partida |
| POST | `/games/{gameId}/accept` · `/decline` · `/cancel` | caminho: `gameId` | sim, jogador | `200` partida atualizada |
| POST | `/games/{gameId}/moves` | corpo: a jogada, no formato de cada jogo | sim, jogador da vez | `200` partida; `400` jogada inválida |
| POST | `/games/{gameId}/resign` | caminho: `gameId` | sim, jogador | `200` partida encerrada |
| POST | `/games/{gameId}/draw` · `/draw/accept` · `/draw/decline` | caminho: `gameId` | sim, jogador | `200` partida atualizada |
| GET | `/games/solo/{game}/ranking` | caminho: `game`; consulta: `mode` | sim | `200` ranking |
| POST | `/games/solo/{game}/results` | corpo: `mode`, `durationMs`, `moves` (opcional) | sim | `201` resultado registrado |

O WebSocket (`/ws`, com o mesmo token) entrega mensagens, leitura, presença, eventos de
grupo, partidas e chamadas. Os destinos estão em
[docs/backend/modules/chat.md](docs/backend/modules/chat.md#websocket).

---

## 5. Guia de implantação (deploy)

A aplicação publicada roda no **Google Cloud Run**, com banco **PostgreSQL no Neon** e
arquivos no **Google Cloud Storage**. O passo a passo completo, com custos e travas, está
em [docs/deploy.md](docs/deploy.md).

### 5.1 Variáveis de ambiente

Todas estão descritas em [`.env.example`](.env.example), sem valores reais:

```bash
cp .env.example .env    # e preencha
```

| Variável | Para quê |
| -------- | -------- |
| `SPRING_DATASOURCE_URL` (ou `DB_HOST`, `DB_PORT`, `DB_NAME`), `DB_USER`, `DB_PASSWORD` | conexão com o PostgreSQL |
| `JWT_SECRET` | chave de assinatura dos tokens, com pelo menos 32 caracteres |
| `GCS_HOST`, `GCS_PUBLICURL`, `GCS_BUCKET`, `GCS_PROJECTID`, `GCS_INITBUCKET` | Cloud Storage |
| `WS_ALLOWED_ORIGINS`, `CORS_ALLOWED_ORIGINS` | a URL pública da aplicação |
| `ICE_SERVERS` | servidores STUN/TURN das chamadas (opcional) |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | administrador inicial (opcional) |

Em produção, os valores sensíveis (`DB_PASSWORD`, `JWT_SECRET`, `ICE_SERVERS`) ficam no
Google Secret Manager, nunca no repositório.

### 5.2 Banco de dados

1. Crie um banco PostgreSQL em nuvem. Neste projeto: Neon, plano gratuito. Copie a string de
   conexão, por exemplo `postgresql://usuario:senha@host/neondb?sslmode=require`.
2. Crie as tabelas, de uma das duas formas:
   - **automática (recomendada):** ao subir, a aplicação roda as 15 migrations do Flyway e
     cria todo o schema;
   - **manual, pelo script:**

     ```bash
     psql "postgresql://usuario:senha@host/neondb?sslmode=require" -f docs/schema.sql
     ```

     Depois, suba a aplicação uma vez com `SPRING_FLYWAY_BASELINE_VERSION=15` para o Flyway
     registrar o banco como já atualizado.

### 5.3 Subir a aplicação

**Google Cloud (como está publicado).** Com o `gcloud` instalado e logado, rode uma vez:

```bash
PROJECT_ID=<projeto> DATABASE_URL_FILE=~/neon-url.txt ./deploy/gcp.sh
```

O script ativa as APIs, cria o bucket, guarda os segredos no Secret Manager, gera a imagem
pelo `Dockerfile` e publica no Cloud Run, que já responde por HTTPS. No fim, ele mostra a
URL pública.

**Deploy automático.** Depois do primeiro deploy, cada merge na `main` dispara o
[workflow](.github/workflows/deploy.yml): roda os testes do back-end, faz o build do
front-end, publica a nova versão e confere o `/api/v1/health`. Ele é configurado uma vez
com `./deploy/github-actions.sh`.

**Qualquer servidor com Docker.**

```bash
docker build -t webchat .
docker run -p 8080:8080 --env-file .env webchat
```

### 5.4 Rodando localmente

Requisitos: Java 17, Node.js 20+ e Docker. O Maven não precisa estar instalado: o wrapper
(`mvnw`) acompanha o projeto.

```bash
docker compose up -d                                        # PostgreSQL 16 e emulador do Cloud Storage
cd backend && ./mvnw spring-boot:run -Dspring-boot.run.profiles=dev   # API em http://localhost:8080
cd frontend && cp .env.example .env.development && npm install && npm run dev   # http://localhost:3000
```

O perfil `dev` traz um `JWT_SECRET` descartável e cria o administrador inicial
`admin@webchat.local` / `admin123`, só para desenvolvimento. Para rodar tudo em container:
`docker compose --profile app up -d --build`, em http://localhost:8080.

---

## 6. Evidências de funcionamento

Capturas feitas na aplicação publicada
(https://webchat-526263320837.us-central1.run.app), com o banco no Neon. Os e-mails de outros usuários aparecem desfocados.

| | |
| --- | --- |
| **Cadastro de usuário** ![Cadastro](docs/evidencias/01-cadastro.png) | **Login** ![Login](docs/evidencias/02-login.png) |
| **Listagem de conversas e colaboradores** ![Listagem](docs/evidencias/03-listagem.png) | **Cadastro de grupo** ![Novo grupo](docs/evidencias/04-cadastro-grupo.png) |
| **Envio de mensagens** ![Mensagens](docs/evidencias/05-mensagens.png) | **Edição de mensagem** ![Edição](docs/evidencias/06-edicao-mensagem.png) |
| **Edição do grupo** ![Edição do grupo](docs/evidencias/07-edicao-grupo.png) | **Exclusão de mensagem** ![Exclusão de mensagem](docs/evidencias/08-exclusao-mensagem.png) |
| **Exclusão do grupo** ![Exclusão do grupo](docs/evidencias/09-exclusao-grupo.png) | **Grupo removido da lista** ![Depois da exclusão](docs/evidencias/10-apos-exclusao.png) |

---

## Testes

```bash
cd backend
./mvnw test
```

São 282 testes: unitários, de controller (`@WebMvcTest`) e de integração com a aplicação
inteira, inclusive pelo WebSocket. Eles rodam em H2 na memória, sem Docker, e também no
GitHub Actions antes de cada publicação.

---

## Documentação técnica

| | |
| --- | --- |
| [Arquitetura do backend](docs/backend/architecture.md) | stack, módulos, camadas, convenções, configuração e testes |
| [Módulos do backend](docs/backend/modules/) | [shared](docs/backend/modules/shared.md), [user](docs/backend/modules/user.md), [auth](docs/backend/modules/auth.md), [chat](docs/backend/modules/chat.md), [storage](docs/backend/modules/storage.md), [call](docs/backend/modules/call.md), [game](docs/backend/modules/game.md), com a referência da API REST e do WebSocket |
| [Arquitetura do frontend](docs/frontend/architecture.md) | stack, comunicação com a API, tempo real e build |
| [Módulos do frontend](docs/frontend/modules/) | [páginas](docs/frontend/modules/pages.md), [componentes](docs/frontend/modules/components.md), [lib](docs/frontend/modules/libs.md) |
| [Deploy no Google Cloud](docs/deploy.md) | Cloud Run, Neon e Cloud Storage; script `deploy/gcp.sh`, deploy automático e trava de custo |
| [Schema do banco](docs/schema.sql) e [diagramas](docs/diagramas/) | o script SQL e os diagramas de arquitetura, DER, sequência e deploy |
| [Próximos passos](docs/roadmap.md) | funcionalidades planejadas |

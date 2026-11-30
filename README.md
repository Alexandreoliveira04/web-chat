# Web Chat

Aplicação web de chat interno entre colaboradores, com tudo em tempo real por WebSocket:

- **Contas:** cadastro e login com papéis (usuário e administrador), foto de perfil e presença
  online/offline.
- **Conversas:** individuais e em grupo (com nome, dono e foto), busca de conversas por nome
  do grupo, participante ou conteúdo das mensagens.
- **Mensagens:** envio, edição e exclusão, histórico paginado e marcação de leitura por
  participante.
- **Arquivos:** fotos, vídeos e documentos no Google Cloud Storage, com galeria por conversa.
- **Chamadas de voz** individuais por WebRTC.
- **Jogos:** jogo da velha, damas e xadrez entre colaboradores, e campo minado e paciência
  com ranking de tempo.

Backend em **Java 17 + Spring Boot 3**, organizado como monólito modular seguindo MVC, com
PostgreSQL. Frontend em **Next.js 16 + TypeScript**, publicado como export estático e servido
pelo próprio backend — um processo, um artefato.

```text
web-chat/
├── backend/     API REST + WebSocket (Maven), uploads no Google Cloud Storage
├── frontend/    interface em Next.js
├── docs/        documentação técnica
├── deploy/      scripts de deploy no Google Cloud e trava de custo
├── .github/     deploy automático (GitHub Actions) a cada merge na main
├── compose.yaml PostgreSQL, fake-gcs-server e a aplicação (profile "app")
└── Dockerfile   build do front + backend em uma imagem só
```

---

## Em produção

**https://webchat-526263320837.us-central1.run.app**

| Peça | Onde |
| ---- | ---- |
| Aplicação (backend + frontend) | Google Cloud Run (`us-central1`) |
| Banco de dados | PostgreSQL gerenciado no Neon (AWS US East 2) |
| Arquivos | Google Cloud Storage |
| Segredos | Google Secret Manager |
| Publicação | GitHub Actions: cada merge na `main` roda os testes e publica |

O servidor desliga quando ninguém está usando, para ficar no nível gratuito: o primeiro
acesso depois de um tempo parado pode levar até uns 30 segundos. Detalhes em
[deploy](docs/deploy.md).

---

## Requisitos

- Java 17
- Node.js 20+
- Docker e Docker Compose

O Maven não precisa estar instalado: o wrapper (`mvnw`) acompanha o projeto em `backend/`.

---

## Rodando localmente

### 1. Banco e Storage (GCS Emulator)

```bash
docker compose up -d
```

Sobe um PostgreSQL 16 em `localhost:5432` e um emulador do Google Cloud Storage
(`fake-gcs-server`) em `localhost:4443`, onde ficam as fotos, os vídeos, os documentos e as
fotos de perfil. Para parar, `docker compose down`.

### 2. Backend

```bash
cd backend
./mvnw spring-boot:run -Dspring-boot.run.profiles=dev     # Windows: mvnw.cmd
```

A API sobe em `http://localhost:8080`. O perfil `dev` traz valores descartáveis de
`JWT_SECRET` e um administrador inicial (`admin@webchat.local` / `admin123`), então nenhuma
variável de ambiente é necessária para desenvolver. Fora do `dev`, `JWT_SECRET` é
obrigatória — ver [configuração](docs/backend/architecture.md#configuração).

### 3. Frontend

```bash
cd frontend
npm install
npm run dev
```

A interface sobe em `http://localhost:3000`. Como o front e a API ficam em portas
diferentes em desenvolvimento, crie `frontend/.env.development` com:

```bash
NEXT_PUBLIC_API_URL=http://localhost:8080/api/v1
```

Para testar uma conversa, abra duas janelas (uma anônima, já que o token fica no
`localStorage`) e entre com usuários diferentes. Para testar uma **chamada de voz**, use
`localhost:8080` numa janela e `127.0.0.1:8080` na outra: o navegador só libera o microfone
em `localhost` ou HTTPS, e as duas origens guardam tokens separados. Use fone de ouvido.

---

## Tudo em containers

Backend e frontend também rodam em container — a imagem constrói o front e empacota tudo em
um jar só:

```bash
docker compose --profile app up -d --build     # http://localhost:8080
docker compose --profile app logs -f app
docker compose --profile app down
```

Os valores de `JWT_SECRET`, `ADMIN_EMAIL` e `ADMIN_PASSWORD` no `compose.yaml` são
descartáveis e servem apenas para desenvolvimento local; em qualquer outro ambiente,
informe-os por variável de ambiente.

---

## Testes

```bash
cd backend
./mvnw test
```

São 277 testes. Rodam em H2 na memória (perfil `test`), sem exigir Docker nem o emulador do
Cloud Storage. Os mesmos testes rodam no GitHub Actions antes de cada publicação.

---

## Documentação

A documentação técnica fica em [docs/](docs/README.md):

| | |
| --- | --- |
| [Arquitetura do backend](docs/backend/architecture.md) | stack, módulos, camadas, convenções, configuração e testes |
| [Módulos do backend](docs/backend/modules/) | [shared](docs/backend/modules/shared.md), [user](docs/backend/modules/user.md), [auth](docs/backend/modules/auth.md), [chat](docs/backend/modules/chat.md), [storage](docs/backend/modules/storage.md), [call](docs/backend/modules/call.md), [game](docs/backend/modules/game.md) — inclui a referência da API REST e do WebSocket |
| [Arquitetura do frontend](docs/frontend/architecture.md) | stack, comunicação com a API, tempo real e build |
| [Módulos do frontend](docs/frontend/modules/) | [páginas](docs/frontend/modules/pages.md), [componentes](docs/frontend/modules/components.md), [lib](docs/frontend/modules/libs.md) |
| [Deploy no Google Cloud](docs/deploy.md) | Cloud Run, banco no Neon e Cloud Storage; script `deploy/gcp.sh`, deploy automático pela `main` e trava de custo |
| [Próximos passos](docs/roadmap.md) | o que está pendente e planejado: chamadas em grupo, jogos, arquivos, qualidade e produção |

---

## Integrantes

- Alexandre Rodrigues de Oliveira
- Leonardo Martins Guimarães Elias
- Renê Sant'Anna de Lima
- Sávio Mariguela Decaro

Programação para Web II — Universidade de Ribeirão Preto.

# Arquitetura — Backend

API REST + WebSocket do Web Chat, em Java 17 e Spring Boot 3.5. Um único projeto Maven,
organizado como **monólito modular**: um processo, um artefato de deploy, sete módulos com
fronteiras claras dentro do mesmo jar.

A documentação de cada módulo fica em [modules/](modules/).

## Stack

| Item | Escolha |
| ---- | ------- |
| Linguagem | Java 17 |
| Framework | Spring Boot 3.5 (Web, Data JPA, Validation, Security, WebSocket) |
| Persistência | PostgreSQL + Hibernate (16 no desenvolvimento; em produção, o do Neon) |
| Migrations | Flyway |
| Autenticação | JWT (JJWT 0.12.6), stateless |
| Tempo real | STOMP sobre WebSocket nativo, broker em memória do Spring |
| Arquivos | Google Cloud Storage (SDK oficial); emulador `fake-gcs-server` no desenvolvimento |
| Voz | WebRTC entre os navegadores; o servidor só faz a sinalização por STOMP |
| Xadrez | [chesslib](https://github.com/bhlangonijr/chesslib) 1.3.7 (JitPack), para as regras e os empates |
| Build | Maven (wrapper `mvnw` incluso) |
| Testes | JUnit 5, Mockito, Spring Security Test, H2 em memória |

Nada de Redis, fila externa ou microsserviço: o escopo do projeto não justifica a
complexidade, e o broker em memória do Spring atende o tempo real de um processo só.

## Visão geral

```text
          Next.js (export estático)
                   │
        REST /api/v1  +  STOMP /ws
                   │
        ┌──────────▼──────────┐
        │     Spring Boot     │
        │  ┌───────────────┐  │
        │  │ auth   user   │  │
        │  │ chat   call   │  │
        │  │ game  storage │  │
        │  │ shared        │  │
        │  └───────────────┘  │
        └─────┬────────┬──────┘
   JPA/Flyway │        │ SDK do Google
         PostgreSQL   Cloud Storage

  Navegador A ◄══ áudio WebRTC (direto, sem passar pelo servidor) ══► Navegador B
```

O frontend não é um processo separado em produção: o build do Next gera HTML/JS estáticos
que o próprio Spring Boot serve, então sobe um container só. Ver
[frontend/arquitetura](../frontend/architecture.md).

## Módulos

| Módulo | Responsabilidade |
| ------ | ---------------- |
| [shared](modules/shared.md) | Configuração comum, tratamento global de erros, health check |
| [user](modules/user.md) | Colaboradores: cadastro, consulta, perfil, status, papel |
| [auth](modules/auth.md) | Registro, login, JWT, Spring Security, autorização por papéis |
| [chat](modules/chat.md) | Conversas, grupos, mensagens, histórico, leitura, WebSocket |
| [storage](modules/storage.md) | Upload de arquivos para o Google Cloud Storage (emulador local no desenvolvimento) |
| [call](modules/call.md) | Chamadas de voz individuais: sinalização WebRTC por STOMP |
| [game](modules/game.md) | Partidas entre colaboradores (jogo da velha, damas, xadrez), com o servidor validando cada jogada; ranking dos jogos solo (campo minado, paciência) |

Dependências permitidas entre eles:

```text
auth ──> user ──> storage
chat ──> user, auth, storage
call ──> chat, user
game ──> chat, user
todos ──> shared
```

`chat` depende de `auth` em um ponto só: o `StompAuthInterceptor` reaproveita o `JwtService`
e o `UserDetailsService` para autenticar o frame `CONNECT`. `user` e `chat` usam o `storage` para gravar
as fotos de perfil e de grupo, e `call` usa o `chat` para saber quem participa da conversa e para os
destinos STOMP. `game` usa o `chat` para conferir quem participa da conversa de onde saiu o
desafio e para os destinos STOMP. `storage` não depende de nenhum outro módulo.

`shared` não conhece ninguém — é o único módulo do qual todos podem depender, e por isso
guarda apenas o que é de fato comum. Regra prática: se uma classe serve a um módulo só, ela
mora nesse módulo, mesmo que pareça "infraestrutura". Foi o que manteve o `SecurityConfig`
em `auth` e o `WebSocketConfig` em `chat`.

## Camadas

Cada módulo segue MVC:

```text
Controller ──> Service ──> Repository ──> Database
```

- **Controller**: recebe a requisição, valida a entrada (`@Valid`) e devolve a resposta
  HTTP. Não contém regra de negócio.
- **Service**: regras de negócio, validações que dependem de estado e transações.
- **Repository**: acesso a dados via Spring Data JPA.
- **Entity**: representação persistida. **Nunca é exposta diretamente pela API.**
- **DTO**: contrato de entrada e saída — `records` imutáveis.

A separação entidade × DTO é o que permite mudar o schema sem quebrar o contrato da API, e
impede que um campo como `password` vaze por descuido em uma serialização.

## Convenções

Valem para todos os módulos e não se repetem em cada documento.

### API

- Prefixo `/api/v1`, recursos no plural: `/users`, `/chats`, `/messages`
- JSON em `camelCase`
- IDs numéricos: `Long` no Java, `BIGINT` no PostgreSQL, gerados pelo banco
- Datas em `Instant` / `OffsetDateTime` (ISO-8601, UTC), nunca `java.util.Date`
- `201 Created` com `Location` em criação; `200` quando a operação reaproveita algo existente

### Autenticação

Salvo o que está listado como público em [auth](modules/auth.md#endpoints), todo endpoint
exige `Authorization: Bearer <token>`. Algumas rotas exigem o papel `ADMIN` — ver
[autorização por papéis](modules/auth.md#autorização-por-papéis).

Autorização por **recurso** ("só participante lê a conversa") não é papel: fica no service do
módulo e lança `ForbiddenException`. `ADMIN` não dá acesso a conversa de terceiro.

### Erros

Toda resposta de erro usa o mesmo `ApiError`, descrito em
[shared](modules/shared.md#formato-de-erro). Erros de Bean Validation viram `400` com o mapa
`fields`; as exceções de negócio são uma por status HTTP, sem hierarquia intermediária.

### Banco

O schema é versionado **exclusivamente** por migrations Flyway em
`backend/src/main/resources/db/migration`, aplicadas na inicialização. O Hibernate roda em
`ddl-auto: validate` e nunca altera o banco — se a entidade e o schema divergirem, a
aplicação não sobe, em vez de corrigir sozinha e mascarar o erro.

Cada módulo cria as próprias migrations. São 15 hoje, de `V1__init.sql` a
`V15__add_clock_and_draw_offer_to_games.sql`. Os módulos `call` e `storage` não têm tabelas.

## Divisão REST × WebSocket

| REST | WebSocket |
| ---- | --------- |
| Criar e listar conversas, consultar histórico e arquivos compartilhados, perfil e foto, upload de arquivos, desafios e jogadas | Envio e recebimento de mensagens, recibo de leitura, presença, mudanças de perfil, sinalização das chamadas de voz, mudanças nas partidas |

A persistência é sempre do service: os dois caminhos passam pelo mesmo `MessageService`, para
que não existam duas escritas divergentes. Enviar por `POST` também notifica em tempo real.
Protocolo completo em [chat](modules/chat.md#websocket).

## Configuração

Tudo vem de variável de ambiente, com padrões iguais aos do `compose.yaml` — que servem
**apenas** para desenvolvimento local. A tabela completa está em
[shared](modules/shared.md#configuração-da-aplicação).

`JWT_SECRET` não tem padrão de propósito: sem ela a aplicação não sobe. Um segredo embutido
no código acabaria em produção. Mínimo de 32 bytes (HS256).

Perfis: nenhum (local contra o Postgres do Docker), `dev` (log de SQL, `JWT_SECRET` e
administrador descartáveis) e `test` (H2 em memória, sem Docker).

## Testes

```bash
cd backend
./mvnw test
```

São 277 métodos `@Test`, em quatro camadas:

| Tipo | Como | Cobre |
| ---- | ---- | ----- |
| Unitário | JUnit + Mockito | regras de negócio dos services |
| Controller | `@WebMvcTest` | status HTTP, validação, formato da resposta |
| Repository | `@DataJpaTest` (H2) | queries, constraints, geração de id |
| Integração | `@SpringBootTest` | cadeia de segurança real, fluxo completo, WebSocket com cliente STOMP de verdade |

`RealtimeIntegrationTest`, `CallIntegrationTest` e `GameIntegrationTest` sobem o servidor em porta aleatória e
conversam por WebSocket com clientes STOMP de verdade. Os três estendem
`StompIntegrationTest` (pacote de teste `support`), que concentra a conexão, a assinatura e a
limpeza entre testes; um teste novo de tempo real só precisa estender essa base.
`MvpFlowIntegrationTest` percorre cadastro → login → conversa → envio → histórico → leitura.

O perfil `test` usa H2 para que a suíte rode sem Docker — a contrapartida está registrada em
[shared](modules/shared.md#perfis).

## Limitações conhecidas

- **Sem refresh token**: expirado o JWT, é preciso novo login.
- **Broker em memória**: o tempo real funciona em um processo. Rodar duas instâncias exigiria
  um broker externo (RabbitMQ/Redis) ou sessões afinadas por usuário. O mesmo vale para a
  presença e para as chamadas em andamento.
- **Chamadas só individuais, e o TURN gratuito tem cota**: ver
  [call](modules/call.md#limitações-conhecidas).
- **Arquivos com URL pública e nunca apagados**: ver
  [storage](modules/storage.md#limitações-conhecidas).
- **Sem paginação em `GET /users`**: adequado ao número de colaboradores esperado.
- **Sem remoção de usuário**: fora do escopo.
- **Nível gratuito em produção**: o servidor desliga sem uso (o primeiro acesso demora mais) e
  o banco do Neon tem 0,5 GB. Ver [deploy](../deploy.md#limitações).

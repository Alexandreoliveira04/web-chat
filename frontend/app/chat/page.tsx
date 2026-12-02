"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Client } from "@stomp/stompjs";
import Sidebar from "@/components/Sidebar";
import ChatWindow from "@/components/ChatWindow";
import NewGroupModal from "@/components/NewGroupModal";
import GroupSettingsModal from "@/components/GroupSettingsModal";
import IncomingCall from "@/components/IncomingCall";
import CallBar from "@/components/CallBar";
import GamesPanel, { type GameActions } from "@/components/games/GamesPanel";
import ChallengeModal from "@/components/games/ChallengeModal";
import GameInvite from "@/components/games/GameInvite";
import { authApi, chatsApi, gamesApi, messagesApi, tokenStorage, usersApi } from "@/lib/api";
import { connectRealtime, sendOverWebSocket } from "@/lib/realtime";
import { otherParticipant } from "@/lib/format";
import { useVoiceCall } from "@/lib/useVoiceCall";
import { isInviteForMe, opponentOf, pendingGamesCount, stampGame, timeControlMinutes, upsertGame } from "@/lib/games";
import type { Chat, Game, GameType, Message, Participant, User } from "@/lib/types";

const MINUTOS_ATE_DESCONECTAR = 5;

/** Desafio sendo montado no modal: de onde saiu e quem pode ser desafiado. */
interface DesafioEmAndamento {
  candidatos: (User | Participant)[];
  chatId: number | null;
  tipo?: string;
}

export default function ChatPage() {
  const router = useRouter();

  const [me, setMe] = useState<User | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeChatId, setActiveChatId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextBefore, setNextBefore] = useState<number | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [conectado, setConectado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [mostrarNovoGrupo, setMostrarNovoGrupo] = useState(false);
  const [mostrarParticipantes, setMostrarParticipantes] = useState(false);
  const [games, setGames] = useState<Game[]>([]);
  const [mostrarJogos, setMostrarJogos] = useState(false);
  const [jogoAbertoId, setJogoAbertoId] = useState<number | null>(null);
  const [desafio, setDesafio] = useState<DesafioEmAndamento | null>(null);
  const [convitesDispensados, setConvitesDispensados] = useState<number[]>([]);

  const clientRef = useRef<Client | null>(null);
  const meRef = useRef<User | null>(null);
  const activeChatIdRef = useRef<number | null>(null);
  activeChatIdRef.current = activeChatId;
  const mostrarJogosRef = useRef(false);
  mostrarJogosRef.current = mostrarJogos;

  const activeChat = chats.find((chat) => chat.id === activeChatId) ?? null;

  const chamada = useVoiceCall({
    clientRef,
    meId: me?.id ?? null,
    nameOf: (userId) => users.find((user) => user.id === userId)?.name ?? "Contato",
    onNotice: setErro,
  });
  const chamadaRef = useRef(chamada);
  useEffect(() => {
    chamadaRef.current = chamada;
  });
  const chatDaChamada = chats.find((chat) => chat.id === chamada.state.chatId) ?? null;
  const contatoDaChamada =
    chatDaChamada?.participants.find((participante) => participante.id === chamada.state.peerId) ??
    users.find((user) => user.id === chamada.state.peerId);

  const carregarConversas = useCallback(async () => {
    const [listaUsuarios, listaChats] = await Promise.all([usersApi.list(), chatsApi.list()]);
    setUsers(listaUsuarios);
    setChats(listaChats);
    return listaChats;
  }, []);

  const carregarJogos = useCallback(async () => {
    try {
      setGames((await gamesApi.list()).map(stampGame));
    } catch {
      // sem a lista, a área de jogos só começa vazia; os eventos em tempo real continuam chegando
    }
  }, []);

  // Precisa ser estável: a Sidebar refaz a busca sempre que esta função muda.
  const buscarConversas = useCallback((termo: string) => {
    chatsApi.list(termo).then(setChats).catch(console.error);
  }, []);

  const marcarComoLida = useCallback(async (chatId: number) => {
    setChats((atual) => atual.map((chat) => (chat.id === chatId ? { ...chat, unreadCount: 0 } : chat)));
    try {
      await messagesApi.markAsRead(chatId);
    } catch {
      // se falhar, a próxima abertura da conversa tenta de novo
    }
  }, []);

  const abrirConversa = useCallback(
    async (chat: Chat) => {
      if (activeChatIdRef.current === null && !mostrarJogosRef.current) {
        window.history.pushState({ conversaAberta: true }, "");
      }
      setMostrarJogos(false);
      setJogoAbertoId(null);
      setActiveChatId(chat.id);
      activeChatIdRef.current = chat.id;
      setCarregando(true);
      setMessages([]);

      try {
        const historico = await messagesApi.history(chat.id);
        if (activeChatIdRef.current !== chat.id) return;

        setMessages(historico.messages);
        setHasMore(historico.hasMore);
        setNextBefore(historico.nextBefore);

        if (chat.unreadCount > 0) {
          await marcarComoLida(chat.id);
        }
      } catch (falha) {
        setErro(falha instanceof Error ? falha.message : "Não foi possível abrir a conversa");
      } finally {
        setCarregando(false);
      }
    },
    [marcarComoLida],
  );

  const recarregarConversa = useCallback(
    async (chatId: number) => {
      try {
        const chat = await chatsApi.byId(chatId);
        setChats((atual) =>
          atual.some((item) => item.id === chat.id)
            ? atual.map((item) => (item.id === chat.id ? chat : item))
            : [...atual, chat],
        );
      } catch {
        await carregarConversas();
      }
    },
    [carregarConversas],
  );

  useEffect(() => {
    if (!tokenStorage.get()) {
      router.replace("/login");
      return;
    }

    let ativo = true;

    (async () => {
      try {
        const usuario = await usersApi.me();
        if (!ativo) return;
        meRef.current = usuario;
        setMe(usuario);
        await carregarConversas();
        carregarJogos();
      } catch (falha) {
        setErro(falha instanceof Error ? falha.message : "Não foi possível carregar o chat");
        return;
      }

      clientRef.current = connectRealtime({
        onConnect: (reconectado) => {
          setConectado(true);
          if (reconectado) {
            chamadaRef.current.reset();
            carregarConversas();
            carregarJogos();
            const atual = activeChatIdRef.current;
            if (atual) {
              messagesApi.history(atual).then((historico) => {
                setMessages(historico.messages);
                setHasMore(historico.hasMore);
                setNextBefore(historico.nextBefore);
              });
            }
          }
        },
        onMessage: (message) => {
          const ativa = activeChatIdRef.current === message.chatId;

          if (ativa) {
            setMessages((atual) => (atual.some((item) => item.id === message.id) ? atual : [...atual, message]));
          }

          setChats((atual) => {
            const conhecida = atual.some((chat) => chat.id === message.chatId);
            if (!conhecida) {
              recarregarConversa(message.chatId);
              return atual;
            }

            return atual.map((chat) => {
              if (chat.id !== message.chatId) return chat;
              const minha = message.senderId === meRef.current?.id;
              return {
                ...chat,
                lastMessage: message,
                updatedAt: message.createdAt,
                unreadCount: ativa || minha ? chat.unreadCount : chat.unreadCount + 1,
              };
            });
          });

          if (ativa && !document.hidden) {
            marcarComoLida(message.chatId);
          }
        },
        onMessageUpdate: (message) => {
          setMessages((atual) => atual.map((item) => (item.id === message.id ? message : item)));
          setChats((atual) =>
            atual.map((chat) =>
              chat.id === message.chatId && chat.lastMessage?.id === message.id
                ? { ...chat, lastMessage: message }
                : chat,
            ),
          );
        },
        onRead: (receipt) => {
          setChats((atual) =>
            atual.map((chat) =>
              chat.id === receipt.chatId
                ? {
                    ...chat,
                    lastReadByOthersMessageId: receipt.lastReadMessageId,
                    unreadCount: receipt.readerId === meRef.current?.id ? 0 : chat.unreadCount,
                  }
                : chat,
            ),
          );
        },
        onChatEvent: (evento) => {
          if (evento.event === "REMOVED") {
            setChats((atual) => atual.filter((chat) => chat.id !== evento.chatId));
            if (activeChatIdRef.current === evento.chatId) {
              setActiveChatId(null);
              setMessages([]);
            }
            return;
          }
          recarregarConversa(evento.chatId);
        },
        onPresence: (presenca) => {
          setUsers((atual) =>
            atual.map((user) => (user.id === presenca.userId ? { ...user, status: presenca.status } : user)),
          );
          setChats((atual) =>
            atual.map((chat) => ({
              ...chat,
              participants: chat.participants.map((participante) =>
                participante.id === presenca.userId ? { ...participante, status: presenca.status } : participante,
              ),
            })),
          );
        },
        onProfile: (perfil) => {
          const atualizar = <T extends { id: number; name: string; avatarUrl?: string }>(pessoa: T): T =>
            pessoa.id === perfil.id ? { ...pessoa, name: perfil.name, avatarUrl: perfil.avatarUrl ?? undefined } : pessoa;

          setUsers((atual) => atual.map(atualizar));
          setChats((atual) => atual.map((chat) => ({ ...chat, participants: chat.participants.map(atualizar) })));
          setMe((atual) => (atual ? atualizar(atual) : atual));
        },
        onUserCreated: (novo) => {
          setUsers((atual) => (atual.some((user) => user.id === novo.id) ? atual : [...atual, novo]));
        },
        onCallEvent: (evento) => chamadaRef.current.handleEvent(evento),
        onCallSignal: (sinal) => chamadaRef.current.handleSignal(sinal),
        onGame: (game) => {
          const recebida = stampGame(game);
          setGames((atual) => upsertGame(atual, recebida));
        },
        onError: (mensagem) => setErro(mensagem),
      });
    })();

    return () => {
      ativo = false;
      clientRef.current?.deactivate();
    };
  }, [router, carregarConversas, carregarJogos, recarregarConversa, marcarComoLida]);

  useEffect(() => {
    function aoVoltar() {
      const atual = activeChatIdRef.current;
      if (!document.hidden && atual) {
        const chat = chats.find((item) => item.id === atual);
        if (chat && chat.unreadCount > 0) marcarComoLida(atual);
      }
    }

    document.addEventListener("visibilitychange", aoVoltar);
    return () => document.removeEventListener("visibilitychange", aoVoltar);
  }, [chats, marcarComoLida]);

  // Aba em segundo plano por 5 minutos: desconecta o WebSocket para o servidor poder
  // desligar quando ninguém está usando (no Cloud Run, conexão aberta conta como uso).
  // Ao voltar, reconecta; o onConnect de reconexão recarrega conversas e histórico.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;

    function aoMudarVisibilidade() {
      const client = clientRef.current;
      if (!client) return;

      if (document.hidden) {
        timer = setTimeout(() => {
          if (document.hidden && chamadaRef.current.state.status === "idle") {
            client.deactivate();
            setConectado(false);
          }
        }, MINUTOS_ATE_DESCONECTAR * 60_000);
        return;
      }

      if (timer) clearTimeout(timer);
      timer = null;
      if (!client.active) client.activate();
    }

    document.addEventListener("visibilitychange", aoMudarVisibilidade);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", aoMudarVisibilidade);
    };
  }, []);

  // O "voltar" do navegador (e o do Android) fecha a conversa em vez de sair do app.
  useEffect(() => {
    function aoVoltarNoHistorico() {
      setActiveChatId(null);
      setMessages([]);
      setMostrarJogos(false);
      setJogoAbertoId(null);
    }

    window.addEventListener("popstate", aoVoltarNoHistorico);
    return () => window.removeEventListener("popstate", aoVoltarNoHistorico);
  }, []);

  useEffect(() => {
    function onEscKeyDown(e: KeyboardEvent) {
      // Ignorar se houver modais abertos, ou se o foco estiver num input (opcional)
      if (e.key === "Escape" && !mostrarParticipantes && !mostrarNovoGrupo && !desafio) {
        voltarParaLista();
      }
    }
    window.addEventListener("keydown", onEscKeyDown);
    return () => window.removeEventListener("keydown", onEscKeyDown);
  }, [mostrarParticipantes, mostrarNovoGrupo, desafio]);

  /** Fecha a conversa ou os jogos; se empilharam um estado no histórico, desfaz pelo próprio histórico. */
  function voltarParaLista() {
    if (window.history.state?.conversaAberta) {
      window.history.back();
      return;
    }
    setActiveChatId(null);
    setMessages([]);
    setMostrarJogos(false);
    setJogoAbertoId(null);
  }

  /** Abre a área de jogos no lugar da conversa; com `gameId`, já abre a partida. */
  function abrirJogos(gameId: number | null) {
    if (activeChatIdRef.current === null && !mostrarJogosRef.current) {
      window.history.pushState({ conversaAberta: true }, "");
    }
    setActiveChatId(null);
    activeChatIdRef.current = null;
    setMessages([]);
    setMostrarJogos(true);
    setJogoAbertoId(gameId);
  }

  async function abrirConversaPorId(chatId: number) {
    try {
      const chat = chats.find((item) => item.id === chatId) ?? (await chatsApi.byId(chatId));
      await abrirConversa(chat);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível abrir a conversa");
    }
  }

  /** Executa a ação na partida e já aplica a resposta, sem esperar o evento em tempo real. */
  async function naPartida(acao: () => Promise<Game>) {
    try {
      const game = stampGame(await acao());
      setGames((atual) => upsertGame(atual, game));
      return game;
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível concluir a jogada");
      throw falha;
    }
  }

  async function desafiar(tipo: GameType, adversarioId: number, chatId: number | null, minutos: number | null) {
    const game = await naPartida(() => gamesApi.challenge(tipo, adversarioId, chatId, minutos));
    abrirJogos(game.id);
  }

  const acoesDeJogo: GameActions = {
    move: async (game, move) => void (await naPartida(() => gamesApi.move(game.id, move))),
    accept: async (game) => void (await naPartida(() => gamesApi.accept(game.id))),
    decline: async (game) => void (await naPartida(() => gamesApi.decline(game.id))),
    cancel: async (game) => void (await naPartida(() => gamesApi.cancel(game.id))),
    resign: async (game) => void (await naPartida(() => gamesApi.resign(game.id))),
    offerDraw: async (game) => void (await naPartida(() => gamesApi.offerDraw(game.id))),
    acceptDraw: async (game) => void (await naPartida(() => gamesApi.acceptDraw(game.id))),
    declineDraw: async (game) => void (await naPartida(() => gamesApi.declineDraw(game.id))),
    rematch: (game) => desafiar(game.type, opponentOf(game, me!.id).id, game.chatId, timeControlMinutes(game)),
  };

  async function iniciarConversaDireta(user: User) {
    try {
      const chat = await chatsApi.openDirect(user.id);
      setChats((atual) =>
        atual.some((item) => item.id === chat.id) ? atual.map((item) => (item.id === chat.id ? chat : item)) : [...atual, chat],
      );
      await abrirConversa(chat);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível abrir a conversa");
    }
  }

  async function enviarMensagem(conteudo: string) {
    if (!activeChatId) return;

    if (sendOverWebSocket(clientRef.current, activeChatId, conteudo)) {
      return;
    }

    try {
      const message = await messagesApi.send(activeChatId, conteudo);
      setMessages((atual) => (atual.some((item) => item.id === message.id) ? atual : [...atual, message]));
      setChats((atual) =>
        atual.map((chat) =>
          chat.id === activeChatId ? { ...chat, lastMessage: message, updatedAt: message.createdAt } : chat,
        ),
      );
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível enviar a mensagem");
    }
  }

  async function carregarAnteriores() {
    if (!activeChatId || !nextBefore) return;

    setCarregando(true);
    try {
      const historico = await messagesApi.history(activeChatId, nextBefore);
      setMessages((atual) => [...historico.messages, ...atual]);
      setHasMore(historico.hasMore);
      setNextBefore(historico.nextBefore);
    } finally {
      setCarregando(false);
    }
  }

  /** Tira o grupo da tela depois de sair dele ou exclui-lo. */
  function fecharGrupo(chatId: number) {
    setChats((atual) => atual.filter((chat) => chat.id !== chatId));
    setActiveChatId(null);
    setMessages([]);
    setMostrarParticipantes(false);
  }

  async function executar(acao: () => Promise<unknown>) {
    try {
      await acao();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível concluir a ação");
      throw falha;
    }
  }

  const conviteVisivel = me
    ? games.find(
        (game) =>
          isInviteForMe(game, me.id) &&
          !convitesDispensados.includes(game.id) &&
          !(mostrarJogos && jogoAbertoId === game.id),
      )
    : undefined;

  const barraDaChamada =
    chamada.state.status !== "idle" && chamada.state.status !== "incoming" ? (
      <CallBar
        call={chamada.state}
        peer={contatoDaChamada}
        onOpenChat={() => chatDaChamada && abrirConversa(chatDaChamada)}
        onToggleMute={chamada.toggleMute}
        onHangUp={chamada.hangUp}
      />
    ) : null;

  if (!me) {
    return (
      <main className="flex h-full bg-slate-950">
        <div className="w-[320px] flex-shrink-0 border-r border-slate-800 bg-slate-950 flex flex-col">
          <div className="h-20 border-b border-slate-800 p-4 flex items-center gap-4">
            <div className="h-12 w-12 rounded-full bg-slate-800 animate-pulse"></div>
            <div className="flex-1 space-y-2">
              <div className="h-4 w-32 bg-slate-800 rounded animate-pulse"></div>
              <div className="h-3 w-16 bg-slate-800 rounded animate-pulse"></div>
            </div>
          </div>
          <div className="flex-1 p-4 space-y-6">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-full bg-slate-800 animate-pulse"></div>
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-3/4 bg-slate-800 rounded animate-pulse"></div>
                  <div className="h-3 w-1/2 bg-slate-800 rounded animate-pulse"></div>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="flex-1 flex flex-col bg-slate-950">
           <div className="h-20 border-b border-slate-800 p-4 flex items-center gap-4">
              <div className="h-12 w-12 rounded-full bg-slate-800 animate-pulse"></div>
              <div className="h-4 w-48 bg-slate-800 rounded animate-pulse"></div>
           </div>
           <div className="flex-1 p-8 space-y-8">
              <div className="flex gap-4">
                 <div className="h-24 w-72 bg-slate-800 rounded-2xl rounded-tl-none animate-pulse"></div>
              </div>
              <div className="flex justify-end gap-4">
                 <div className="h-16 w-64 bg-slate-800 rounded-2xl rounded-tr-none animate-pulse"></div>
              </div>
              <div className="flex gap-4">
                 <div className="h-32 w-96 bg-slate-800 rounded-2xl rounded-tl-none animate-pulse"></div>
              </div>
           </div>
           <div className="h-20 border-t border-slate-800 p-4 flex items-center">
              <div className="h-12 w-full bg-slate-800 rounded-lg animate-pulse"></div>
           </div>
        </div>
      </main>
    );
  }

  const bgStars = encodeURIComponent(`
<svg width="300" height="300" viewBox="0 0 300 300" xmlns="http://www.w3.org/2000/svg">
  <g fill="#ffffff" fill-opacity="0.15" font-family="monospace" font-weight="bold">
    <text x="25" y="35" font-size="14">*</text>
    <text x="150" y="50" font-size="10">.</text>
    <text x="260" y="80" font-size="12">+</text>
    <text x="85" y="130" font-size="14">;</text>
    <text x="200" y="160" font-size="12">:</text>
    <text x="45" y="190" font-size="10">.</text>
    <text x="125" y="90" font-size="16">*</text>
    <text x="280" y="190" font-size="12">~</text>
    <text x="230" y="250" font-size="14">;</text>
    <text x="75" y="275" font-size="12">+</text>
    <text x="160" y="280" font-size="10">.</text>
    <text x="285" y="40" font-size="14">*</text>
    <text x="25" y="230" font-size="12">:</text>
    
    <text x="110" y="210" font-size="14" fill-opacity="0.08">{ }</text>
    <text x="210" y="110" font-size="12" fill-opacity="0.08">&lt;/&gt;</text>
    <text x="50" y="100" font-size="10" fill-opacity="0.08">()</text>
    <text x="250" y="280" font-size="12" fill-opacity="0.08">[]</text>
  </g>
</svg>`.trim());

  return (
    <main className="flex h-dvh">
      <Sidebar
        escondidaNoCelular={Boolean(activeChat) || mostrarJogos}
        me={me}
        chats={chats}
        users={users}
        activeChatId={activeChatId}
        conectado={conectado}
        onSelectChat={abrirConversa}
        onStartDirect={iniciarConversaDireta}
        onNewGroup={() => setMostrarNovoGrupo(true)}
        onOpenGames={() => abrirJogos(null)}
        pendingGames={pendingGamesCount(games, me.id)}
        gamesOpen={mostrarJogos}
        onLogout={() => {
          chamada.hangUp();
          clientRef.current?.deactivate();
          authApi.logout();
          router.replace("/login");
        }}
        onUpdateMe={(updated) => setMe(updated)}
        onSearch={buscarConversas}
        footer={barraDaChamada}
      />

      {activeChat ? (
        <div className="flex min-w-0 flex-1 flex-col">
          {/* No celular a lista fica escondida com a conversa aberta; a barra vai para o topo. */}
          {barraDaChamada && <div className="md:hidden">{barraDaChamada}</div>}
          <ChatWindow
          chat={activeChat}
          me={me}
          messages={messages}
          hasMore={hasMore}
          carregando={carregando}
          onLoadOlder={carregarAnteriores}
          onSend={enviarMensagem}
          onEdit={(messageId, content) => executar(() => messagesApi.edit(activeChat.id, messageId, content))}
          onDelete={(messageId) => executar(() => messagesApi.remove(activeChat.id, messageId))}
          onOpenSettings={() => setMostrarParticipantes(true)}
          emChamada={chamada.state.status !== "idle"}
          onStartCall={() => {
            const contato = otherParticipant(activeChat, me.id);
            if (contato) chamada.start(activeChat.id, contato.id);
          }}
          onChallenge={() =>
            setDesafio({
              candidatos: activeChat.participants.filter((participante) => participante.id !== me.id),
              chatId: activeChat.id,
            })
          }
          onBack={voltarParaLista}
        />
        </div>
      ) : mostrarJogos ? (
        <div className="flex min-w-0 flex-1 flex-col">
          {barraDaChamada && <div className="md:hidden">{barraDaChamada}</div>}
          <GamesPanel
            me={me}
            games={games}
            openGameId={jogoAbertoId}
            actions={acoesDeJogo}
            onOpenGame={setJogoAbertoId}
            onNewChallenge={(tipo) =>
              setDesafio({ candidatos: users.filter((user) => user.id !== me.id), chatId: null, tipo })
            }
            onOpenChat={abrirConversaPorId}
            onBack={voltarParaLista}
            onError={setErro}
          />
        </div>
      ) : (
        <section 
          className="hidden flex-1 flex-col items-center justify-center border-l border-slate-800 bg-slate-950 text-center md:flex"
          style={{ backgroundImage: `url("data:image/svg+xml,${bgStars}")`, backgroundSize: '300px 300px' }}
        >
          <div className="mb-4 flex items-center justify-center">
            <div className="relative h-64 w-64 rounded-full overflow-hidden border-4 border-slate-800 shadow-[0_0_30px_rgba(16,185,129,0.2)] animate-bounce-slow" style={{ animationDuration: '3s' }}>
              <img 
                src="/mascote.jpg" 
                alt="Mascote Astronauta" 
                className="h-full w-full object-cover scale-110"
              />
              <div className="absolute inset-0 rounded-full shadow-[inset_0_0_20px_rgba(0,0,0,0.8)]"></div>
            </div>
          </div>
          <h1 className="text-3xl font-light text-slate-200">Web Chat Desktop</h1>
          <p className="mt-4 max-w-md text-sm text-slate-400">
            Envie e receba mensagens em tempo real. <br />
            Selecione um colaborador ao lado para começar a conversar.
          </p>
          <div className="mt-12 flex items-center gap-2 text-xs text-slate-500">

          </div>
        </section>
      )}

      {erro && (
        <div className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-red-500/90 px-4 py-2 text-sm text-white">
          {erro}
          <button type="button" className="ml-3 font-bold" onClick={() => setErro(null)}>
            ✕
          </button>
        </div>
      )}

      {desafio && (
        <ChallengeModal
          candidates={desafio.candidatos}
          initialType={desafio.tipo}
          onClose={() => setDesafio(null)}
          onChallenge={(tipo, adversarioId, minutos) => desafiar(tipo, adversarioId, desafio.chatId, minutos)}
        />
      )}

      {conviteVisivel && (
        <GameInvite
          game={conviteVisivel}
          onOpen={() => abrirJogos(conviteVisivel.id)}
          onDismiss={() => setConvitesDispensados((atual) => [...atual, conviteVisivel.id])}
        />
      )}

      {chamada.state.status === "incoming" && (
        <IncomingCall caller={contatoDaChamada} onAccept={chamada.accept} onDecline={chamada.hangUp} />
      )}

      {mostrarNovoGrupo && (
        <NewGroupModal
          me={me}
          users={users}
          onClose={() => setMostrarNovoGrupo(false)}
          onCreate={async (nome, participantes) => {
            const grupo = await chatsApi.createGroup(nome, participantes);
            setChats((atual) => [...atual, grupo]);
            await abrirConversa(grupo);
          }}
        />
      )}

      {mostrarParticipantes && activeChat?.type === "GROUP" && (
        <GroupSettingsModal
          chat={activeChat}
          me={me}
          users={users}
          onClose={() => setMostrarParticipantes(false)}
          onRename={(nome) => executar(() => chatsApi.rename(activeChat.id, nome)).then(() => recarregarConversa(activeChat.id))}
          onChangeAvatar={(foto) => chatsApi.uploadAvatar(activeChat.id, foto).then(() => recarregarConversa(activeChat.id))}
          onAdd={(userId) => executar(() => chatsApi.addParticipant(activeChat.id, userId)).then(() => recarregarConversa(activeChat.id))}
          onRemove={(userId) =>
            executar(() => chatsApi.removeParticipant(activeChat.id, userId)).then(() => recarregarConversa(activeChat.id))
          }
          onLeave={() =>
            executar(() => chatsApi.leave(activeChat.id)).then(() => fecharGrupo(activeChat.id))
          }
          onDelete={() =>
            executar(() => chatsApi.remove(activeChat.id)).then(() => fecharGrupo(activeChat.id))
          }
        />
      )}
    </main>
  );
}

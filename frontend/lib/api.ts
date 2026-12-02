import type { ApiError, Chat, Game, GameType, MessageHistory, Message, SoloGameType, SoloRanking, SoloResult, User } from './types';

// Sem NEXT_PUBLIC_API_URL, usa caminho relativo: em producao o proprio Spring Boot
// serve o front, entao API e front ficam na mesma origem. Em desenvolvimento, o
// .env.development aponta para o backend em outra porta.
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? '/api/v1';

export function getAssetUrl(path: string): string {
  if (!path) return path;
  if (path.startsWith('http')) return path;
  const baseUrl = API_URL.replace('/api/v1', '');
  return `${baseUrl}${path}`;
}

const TOKEN_KEY = 'webchat_token';

export const tokenStorage = {
  get: () => (typeof window === 'undefined' ? null : localStorage.getItem(TOKEN_KEY)),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class RequestError extends Error {
  readonly status: number;
  readonly fields?: Record<string, string>;

  constructor(error: ApiError) {
    super(describe(error));
    this.status = error.status;
    this.fields = error.fields;
  }
}

function describe(error: ApiError): string {
  const fields = error.fields ? Object.values(error.fields).join(', ') : '';
  return fields ? `${error.message} (${fields})` : error.message;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = tokenStorage.get();

  const isFormData = options.body instanceof FormData;
  const customHeaders = { ...options.headers } as Record<string, string>;
  
  if (!isFormData && !customHeaders['Content-Type']) {
    customHeaders['Content-Type'] = 'application/json';
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...customHeaders,
    },
  });

  if (response.status === 401) {
    tokenStorage.clear();
    if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
      window.location.href = '/login';
    }
    throw new RequestError({
      status: 401,
      error: 'Unauthorized',
      message: 'Sessão expirada. Entre novamente.',
      path,
    });
  }

  if (!response.ok) {
    let body: ApiError;
    try {
      body = (await response.json()) as ApiError;
    } catch {
      body = { status: response.status, error: '', message: 'Erro inesperado na requisição.', path };
    }
    throw new RequestError(body);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

const body = (data: unknown) => JSON.stringify(data);

export const authApi = {
  login: async (email: string, password: string) => {
    const data = await request<{ token: string }>('/auth/login', {
      method: 'POST',
      body: body({ email, password }),
    });
    tokenStorage.set(data.token);
    return data;
  },
  register: (name: string, email: string, password: string) =>
    request<User>('/auth/register', { method: 'POST', body: body({ name, email, password }) }),
  logout: () => tokenStorage.clear(),
};

export const usersApi = {
  me: () => request<User>('/users/me'),
  list: () => request<User[]>('/users'),
  update: (name: string) => request<User>('/users/me', { method: 'PUT', body: body({ name }) }),
  uploadAvatar: (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return request<User>('/users/me/avatar', { method: 'POST', body: formData });
  },
};

export const chatsApi = {
  list: (search?: string) => request<Chat[]>(`/chats${search ? `?search=${encodeURIComponent(search)}` : ''}`),
  byId: (chatId: number) => request<Chat>(`/chats/${chatId}`),
  openDirect: (participantId: number) =>
    request<Chat>('/chats', { method: 'POST', body: body({ participantId }) }),
  createGroup: (name: string, participantIds: number[]) =>
    request<Chat>('/chats/groups', { method: 'POST', body: body({ name, participantIds }) }),
  rename: (chatId: number, name: string) =>
    request<Chat>(`/chats/${chatId}`, { method: 'PATCH', body: body({ name }) }),
  uploadAvatar: (chatId: number, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    return request<Chat>(`/chats/${chatId}/avatar`, { method: 'POST', body: formData });
  },
  addParticipant: (chatId: number, userId: number) =>
    request<Chat>(`/chats/${chatId}/participants`, { method: 'POST', body: body({ userId }) }),
  removeParticipant: (chatId: number, userId: number) =>
    request<Chat>(`/chats/${chatId}/participants/${userId}`, { method: 'DELETE' }),
  remove: (chatId: number) => request<void>(`/chats/${chatId}`, { method: 'DELETE' }),
  leave: (chatId: number) => request<void>(`/chats/${chatId}/participants/me`, { method: 'DELETE' }),
};

export const messagesApi = {
  history: (chatId: number, before?: number | null, size = 50) => {
    const params = new URLSearchParams({ size: String(size) });
    if (before) params.set('before', String(before));
    return request<MessageHistory>(`/chats/${chatId}/messages?${params}`);
  },
  send: (chatId: number, content: string) =>
    request<Message>(`/chats/${chatId}/messages`, { method: 'POST', body: body({ content }) }),
  edit: (chatId: number, messageId: number, content: string) =>
    request<Message>(`/chats/${chatId}/messages/${messageId}`, { method: 'PATCH', body: body({ content }) }),
  remove: (chatId: number, messageId: number) =>
    request<Message>(`/chats/${chatId}/messages/${messageId}`, { method: 'DELETE' }),
  shared: (chatId: number) => request<Message[]>(`/chats/${chatId}/messages/shared`),
  markAsRead: (chatId: number) =>
    request<{ markedAsRead: number }>(`/chats/${chatId}/messages/read`, { method: 'PATCH' }),
};

export const callsApi = {
  iceServers: () => request<RTCIceServer[]>('/calls/ice-servers'),
};

export const filesApi = {
  upload: (file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return request<{ url: string }>('/files/upload', { method: 'POST', body: formData });
  },
};

export const gamesApi = {
  list: () => request<Game[]>('/games'),
  byId: (gameId: number) => request<Game>(`/games/${gameId}`),
  /** `timeControlMinutes`: ritmo (3, 5 ou 10) nos jogos com relógio; omitido no jogo da velha. */
  challenge: (type: GameType, opponentId: number, chatId?: number | null, timeControlMinutes?: number | null) =>
    request<Game>('/games', {
      method: 'POST',
      body: body({ type, opponentId, chatId: chatId ?? null, timeControlMinutes: timeControlMinutes ?? null }),
    }),
  accept: (gameId: number) => request<Game>(`/games/${gameId}/accept`, { method: 'POST' }),
  decline: (gameId: number) => request<Game>(`/games/${gameId}/decline`, { method: 'POST' }),
  cancel: (gameId: number) => request<Game>(`/games/${gameId}/cancel`, { method: 'POST' }),
  resign: (gameId: number) => request<Game>(`/games/${gameId}/resign`, { method: 'POST' }),
  /** Propõe empate; se o adversário já tinha proposto, a partida empata. */
  offerDraw: (gameId: number) => request<Game>(`/games/${gameId}/draw`, { method: 'POST' }),
  acceptDraw: (gameId: number) => request<Game>(`/games/${gameId}/draw/accept`, { method: 'POST' }),
  declineDraw: (gameId: number) => request<Game>(`/games/${gameId}/draw/decline`, { method: 'POST' }),
  /** A jogada vai no formato do jogo, por exemplo `{ cell: 4 }` no jogo da velha. */
  move: (gameId: number, move: unknown) => request<Game>(`/games/${gameId}/moves`, { method: 'POST', body: body(move) }),
};

export const soloApi = {
  ranking: (game: SoloGameType, mode: string) =>
    request<SoloRanking>(`/games/solo/${game}/ranking?mode=${encodeURIComponent(mode)}`),
  submit: (game: SoloGameType, mode: string, durationMs: number, moves?: number) =>
    request<SoloResult>(`/games/solo/${game}/results`, { method: 'POST', body: body({ mode, durationMs, moves: moves ?? null }) }),
};

import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { aplicarMensagem, urlDoCanal, type EstadoAoVivo } from './canal';
import type { LivePickChoice, LiveServerMessage } from '../../core/api/complementares';
import { apiConfig } from '../../core/api/config';
import { tokenStorage } from '../../core/api/tokenStorage';

type Status = 'conectando' | 'conectado' | 'desconectado';

/** Construtor do WebSocket do React Native, que aceita cabeçalhos no terceiro argumento. */
type RNWebSocket = new (
  url: string,
  protocols?: string | string[] | null,
  options?: { headers: Record<string, string> },
) => WebSocket;

/**
 * Canal ao vivo (RF51): um WebSocket só, autenticado no handshake.
 *
 * Demonstrativo, como a planilha prevê: sem reconexão sofisticada. Se o canal
 * cai, `status` vira 'desconectado' e a tela volta ao polling; uma nova
 * tentativa acontece quando o app volta do segundo plano.
 */
export function useCanalAoVivo(matchId: string) {
  const [status, setStatus] = useState<Status>('conectando');
  const [estado, setEstado] = useState<EstadoAoVivo>({ timeline: null, picks: null });
  const [erro, setErro] = useState<string | null>(null);
  const socket = useRef<WebSocket | null>(null);

  const conectar = useCallback(async () => {
    if (!matchId) return;
    socket.current?.close();
    setStatus('conectando');
    const tokens = await tokenStorage.load();
    if (!tokens) {
      setStatus('desconectado');
      return;
    }
    const Construtor = WebSocket as unknown as RNWebSocket;
    const ws = new Construtor(urlDoCanal(apiConfig.baseUrl), null, {
      headers: { Authorization: `Bearer ${tokens.accessToken}` },
    });
    socket.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: 'subscribe', matchId }));
    };
    ws.onmessage = (evento) => {
      let mensagem: LiveServerMessage;
      try {
        mensagem = JSON.parse(String(evento.data));
      } catch {
        return;
      }
      if (mensagem.type === 'error') {
        setErro(mensagem.code);
        return;
      }
      if (mensagem.type === 'snapshot') setStatus('conectado');
      setEstado((atual) => aplicarMensagem(atual, mensagem, matchId));
    };
    ws.onclose = () => {
      if (socket.current === ws) setStatus('desconectado');
    };
    ws.onerror = () => {
      if (socket.current === ws) setStatus('desconectado');
    };
  }, [matchId]);

  useEffect(() => {
    conectar();
    const assinatura = AppState.addEventListener('change', (estadoApp) => {
      if (estadoApp === 'active' && socket.current?.readyState !== WebSocket.OPEN) conectar();
    });
    return () => {
      assinatura.remove();
      const atual = socket.current;
      socket.current = null;
      atual?.close();
    };
  }, [conectar]);

  /** Manda o palpite ao vivo pelo canal. Devolve false se o canal não está aberto. */
  const palpitar = useCallback(
    (pick: LivePickChoice) => {
      const ws = socket.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      setErro(null);
      ws.send(JSON.stringify({ type: 'pick', matchId, pick }));
      return true;
    },
    [matchId],
  );

  return { status, ...estado, erro, palpitar, reconectar: conectar };
}

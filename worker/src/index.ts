import { generateRoomCode, isValidRoomCode } from '../../src/online/protocol'
import {
  generatePokerRoomCode,
  isValidPokerRoomCode,
} from '../../src/games/poker/online/protocol'
import { GameRoomDO } from './room'
import { PokerRoomDO } from './pokerRoom'

export { GameRoomDO, PokerRoomDO }

export interface Env {
  GAME_ROOM: DurableObjectNamespace
  POKER_ROOM: DurableObjectNamespace
  ALLOWED_ORIGINS: string
}

function parseAllowedOrigins(env: Env): string[] {
  return env.ALLOWED_ORIGINS.split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}

function isAllowedOrigin(origin: string | null, env: Env): origin is string {
  if (origin === null) return false
  return parseAllowedOrigins(env).includes(origin)
}

function corsHeaders(origin: string): HeadersInit {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const origin = request.headers.get('Origin')

    if (request.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
      if (!isAllowedOrigin(origin, env)) {
        return new Response('Forbidden', { status: 403 })
      }
      return new Response(null, { status: 204, headers: corsHeaders(origin) })
    }

    if (request.method === 'POST' && url.pathname === '/api/rooms') {
      if (!isAllowedOrigin(origin, env)) {
        return new Response('Forbidden', { status: 403 })
      }

      for (let attempt = 0; attempt < 5; attempt += 1) {
        const roomCode = generateRoomCode()
        const id = env.GAME_ROOM.idFromName(roomCode)
        const stub = env.GAME_ROOM.get(id)
        const initResponse = await stub.fetch('https://internal/init', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ roomCode }),
        })

        if (initResponse.status === 201) {
          return new Response(JSON.stringify({ roomCode }), {
            status: 201,
            headers: {
              'Content-Type': 'application/json',
              ...corsHeaders(origin),
            },
          })
        }
        if (initResponse.status !== 409) {
          return new Response(JSON.stringify({ error: 'Gagal membuat room.' }), {
            status: 500,
            headers: {
              'Content-Type': 'application/json',
              ...corsHeaders(origin),
            },
          })
        }
      }

      return new Response(JSON.stringify({ error: 'Room penuh, coba lagi.' }), {
        status: 503,
        headers: {
          'Content-Type': 'application/json',
          ...corsHeaders(origin),
        },
      })
    }

    if (request.method === 'POST' && url.pathname === '/api/poker/rooms') {
      if (!isAllowedOrigin(origin, env)) {
        return new Response('Forbidden', { status: 403 })
      }

      for (let attempt = 0; attempt < 5; attempt += 1) {
        const roomCode = generatePokerRoomCode()
        const id = env.POKER_ROOM.idFromName(roomCode)
        const stub = env.POKER_ROOM.get(id)
        const initResponse = await stub.fetch('https://internal/init', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ roomCode }),
        })

        if (initResponse.status === 201) {
          return new Response(JSON.stringify({ roomCode }), {
            status: 201,
            headers: {
              'Content-Type': 'application/json',
              ...corsHeaders(origin),
            },
          })
        }
        if (initResponse.status !== 409) {
          return new Response(JSON.stringify({ error: 'Gagal membuat meja.' }), {
            status: 500,
            headers: {
              'Content-Type': 'application/json',
              ...corsHeaders(origin),
            },
          })
        }
      }

      return new Response(JSON.stringify({ error: 'Meja penuh, coba lagi.' }), {
        status: 503,
        headers: {
          'Content-Type': 'application/json',
          ...corsHeaders(origin),
        },
      })
    }

    const wsMatch = /^\/api\/rooms\/([^/]+)\/ws$/.exec(url.pathname)
    if (request.method === 'GET' && wsMatch !== null) {
      if (!isAllowedOrigin(origin, env)) {
        return new Response('Forbidden', { status: 403 })
      }
      const upgradeHeader = request.headers.get('Upgrade')
      if (upgradeHeader !== 'websocket') {
        return new Response('Expected Upgrade: websocket', { status: 426 })
      }
      const rawCode = wsMatch[1] ?? ''
      const roomCode = rawCode.toUpperCase()
      if (!isValidRoomCode(roomCode)) {
        return new Response('Invalid room code', { status: 400 })
      }

      const id = env.GAME_ROOM.idFromName(roomCode)
      const stub = env.GAME_ROOM.get(id)
      return stub.fetch(request)
    }

    const pokerWsMatch = /^\/api\/poker\/rooms\/([^/]+)\/ws$/.exec(url.pathname)
    if (request.method === 'GET' && pokerWsMatch !== null) {
      if (!isAllowedOrigin(origin, env)) {
        return new Response('Forbidden', { status: 403 })
      }
      const upgradeHeader = request.headers.get('Upgrade')
      if (upgradeHeader !== 'websocket') {
        return new Response('Expected Upgrade: websocket', { status: 426 })
      }
      const rawCode = pokerWsMatch[1] ?? ''
      const roomCode = rawCode.toUpperCase()
      if (!isValidPokerRoomCode(roomCode)) {
        return new Response('Invalid room code', { status: 400 })
      }

      const id = env.POKER_ROOM.idFromName(roomCode)
      const stub = env.POKER_ROOM.get(id)
      return stub.fetch(request)
    }

    return new Response('Not found', { status: 404 })
  },
}

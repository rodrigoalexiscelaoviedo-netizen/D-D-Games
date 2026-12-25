import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

/** En desarrollo atiende /api/* con las mismas funciones que corren en Vercel. */
const api = (mode: string): Plugin => ({
  name: 'api-local',
  configureServer(server) {
    server.middlewares.use('/api', async (req, res) => {
      Object.assign(process.env, loadEnv(mode, process.cwd(), ''))
      const name = /^\/([a-z-]+)/.exec(req.url ?? '')?.[1]
      const chunks: Buffer[] = []
      for await (const c of req) chunks.push(c as Buffer)
      try {
        const handler = (await server.ssrLoadModule(`/api/${name}.ts`))[req.method ?? 'GET'] as ((r: Request) => Promise<Response>) | undefined
        const out = handler
          ? await handler(new Request(`http://localhost${req.originalUrl}`, { method: req.method, headers: req.headers as Record<string, string>, body: chunks.length ? Buffer.concat(chunks) : undefined }))
          : new Response(null, { status: 405 })
        res.writeHead(out.status, Object.fromEntries(out.headers)).end(await out.text())
      } catch (e) {
        server.config.logger.error(String(e))
        res.writeHead(500, { 'content-type': 'application/json' }).end('{"error":"ocupado"}')
      }
    })
  },
})

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), api(mode)],
  base: '/',
  server: { port: Number(process.env.PORT) || 5173 },
  // Las pruebas juegan partidas enteras: con la compu ocupada pasan de 5 s.
  test: { testTimeout: 30000 },
  build: {
    chunkSizeWarningLimit: 10000,
  },
}))

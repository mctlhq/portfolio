// The host bridge of /mcp-app/, served byte for byte from
// src/mcp-app/host.mjs. The only .js file allowed under dist/
// (scripts/check-dist.mjs).
import type { APIRoute } from 'astro';
// @ts-ignore Vite raw import
import source from '../../mcp-app/host.mjs?raw';

export const GET: APIRoute = () =>
  new Response(source as string, { headers: { 'content-type': 'text/javascript; charset=utf-8' } });

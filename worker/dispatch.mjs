// JSON-RPC dispatcher for the public MCP endpoint (issue #237, ADR-0007).
// It answers what the MCP SDK's stateless JSON-response transport answered in
// 0.1.63, without loading the SDK, zod or a JSON Schema validator: the
// `initialize` and `tools/list` results are strings recorded at build time
// (scripts/build-mcp-catalog.mjs -> generated/protocol.mjs) and spliced in.
// resources/* serves the MCP App view the same way (also in generated/protocol.mjs).

import {
  APP_URI,
  INIT_CAPABILITIES,
  RESOURCES_LIST_RESULT,
  RESOURCE_READ_ERRORS,
  RESOURCE_READ_RESULT,
  RESOURCE_TEMPLATES_LIST_RESULT,
  INSTRUCTIONS,
  LATEST_PROTOCOL_VERSION,
  SERVER_NAME,
  SUPPORTED_PROTOCOL_VERSIONS,
  TOOLS_LIST_RESULT,
} from './generated/protocol.mjs';
import { TOOLS } from './tools.mjs';

const MAX_BATCH_SIZE = 100;
const JSON_HEADERS = { 'Content-Type': 'application/json' };

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isId = (v) => typeof v === 'string' || Number.isInteger(v);
const onlyKeys = (o, keys) => Object.keys(o).every((k) => keys.includes(k));

/** Transport-level error: id null, key order as the SDK writes it. */
function transportError(status, code, message) {
  return new Response(JSON.stringify({ jsonrpc: '2.0', error: { code, message }, id: null }), {
    status,
    headers: JSON_HEADERS,
  });
}

/** @returns {'request' | 'notification' | 'response' | null} */
function classify(msg) {
  if (!isObject(msg) || msg.jsonrpc !== '2.0') return null;
  if (typeof msg.method === 'string') {
    if (has(msg, 'params') && !isObject(msg.params)) return null;
    if (has(msg, 'id')) return isId(msg.id) && onlyKeys(msg, ['jsonrpc', 'id', 'method', 'params']) ? 'request' : null;
    return onlyKeys(msg, ['jsonrpc', 'method', 'params']) ? 'notification' : null;
  }
  if (has(msg, 'result')) {
    return isId(msg.id) && isObject(msg.result) && onlyKeys(msg, ['jsonrpc', 'id', 'result']) ? 'response' : null;
  }
  if (has(msg, 'error')) {
    const e = msg.error;
    const ok = isObject(e) && Number.isInteger(e.code) && typeof e.message === 'string';
    return ok && (msg.id === undefined || isId(msg.id)) && onlyKeys(msg, ['jsonrpc', 'id', 'error']) ? 'response' : null;
  }
  return null;
}

function isJsonContentType(value) {
  return value !== null && value.split(';')[0].trim().toLowerCase() === 'application/json';
}

const success = (id, resultText) => `{"result":${resultText},"jsonrpc":"2.0","id":${JSON.stringify(id)}}`;
const failure = (id, code, message) =>
  `{"jsonrpc":"2.0","id":${JSON.stringify(id)},"error":${JSON.stringify({ code, message })}}`;

function toolError(message) {
  return JSON.stringify({ content: [{ type: 'text', text: `MCP error -32602: ${message}` }], isError: true });
}

function callTool(params, catalog, digest) {
  const { name } = params;
  const args = params.arguments;
  if (args !== undefined && !isObject(args)) return null;
  const tool = has(TOOLS, name) ? TOOLS[name] : undefined;
  if (!tool) return toolError(`Tool ${name} not found`);
  const problem = tool.validate(args);
  if (problem !== null) return toolError(`Input validation error: Invalid arguments for tool ${name}: ${problem}`);
  return JSON.stringify(tool.run(args ?? {}, catalog, digest));
}

function answer(msg, getCatalog, digest) {
  const { id, method } = msg;
  const params = msg.params;
  switch (method) {
    case 'initialize': {
      if (
        !params ||
        typeof params.protocolVersion !== 'string' ||
        !isObject(params.capabilities) ||
        !isObject(params.clientInfo) ||
        typeof params.clientInfo.name !== 'string' ||
        typeof params.clientInfo.version !== 'string'
      ) {
        return failure(id, -32603, 'Internal error');
      }
      const version = SUPPORTED_PROTOCOL_VERSIONS.includes(params.protocolVersion)
        ? params.protocolVersion
        : LATEST_PROTOCOL_VERSION;
      return success(
        id,
        `{"protocolVersion":${JSON.stringify(version)},"capabilities":${INIT_CAPABILITIES},"serverInfo":{"name":${JSON.stringify(SERVER_NAME)},"version":${JSON.stringify(getCatalog().release)}},"instructions":${JSON.stringify(INSTRUCTIONS)}}`,
      );
    }
    case 'tools/list':
      return success(id, TOOLS_LIST_RESULT);
    case 'tools/call': {
      if (!params || typeof params.name !== 'string') return failure(id, -32603, 'Internal error');
      const text = callTool(params, getCatalog(), digest);
      return text === null ? failure(id, -32603, 'Internal error') : success(id, text);
    }
    case 'resources/list':
      return success(id, RESOURCES_LIST_RESULT);
    case 'resources/templates/list':
      return success(id, RESOURCE_TEMPLATES_LIST_RESULT);
    case 'resources/read': {
      // String splices only (ADR-0008): no catalog parse, no client capability read.
      if (!params || typeof params.uri !== 'string') {
        const e = RESOURCE_READ_ERRORS.invalid;
        return failure(id, e.code, e.message);
      }
      if (params.uri === APP_URI) return success(id, RESOURCE_READ_RESULT);
      const e = RESOURCE_READ_ERRORS.unknown;
      return failure(id, e.code, `${e.before}${params.uri}${e.after}`);
    }
    case 'ping':
      return success(id, '{}');
    default:
      return failure(id, -32601, 'Method not found');
  }
}

/**
 * @param {Request} request
 * @param {unknown} body already-parsed JSON body
 * @param {() => { release: string }} getCatalog parses the catalog lazily, once
 * @param {string} digest
 * @returns {Response}
 */
export function dispatch(request, body, getCatalog, digest) {
  const accept = request.headers.get('accept');
  if (!accept?.includes('application/json') || !accept.includes('text/event-stream')) {
    return transportError(406, -32000, 'Not Acceptable: Client must accept both application/json and text/event-stream');
  }
  if (!isJsonContentType(request.headers.get('content-type'))) {
    return transportError(415, -32000, 'Unsupported Media Type: Content-Type must be application/json');
  }
  if (Array.isArray(body) && body.length > MAX_BATCH_SIZE) {
    return transportError(400, -32600, `Invalid Request: Batch must not exceed ${MAX_BATCH_SIZE} messages`);
  }
  const messages = Array.isArray(body) ? body : [body];
  const kinds = messages.map(classify);
  if (kinds.includes(null)) return transportError(400, -32700, 'Parse error: Invalid JSON-RPC message');

  const init = messages.some((m, i) => kinds[i] === 'request' && m.method === 'initialize');
  if (init) {
    if (messages.length > 1) {
      return transportError(400, -32600, 'Invalid Request: Only one initialization request is allowed');
    }
  } else {
    const version = request.headers.get('mcp-protocol-version');
    if (version !== null && !SUPPORTED_PROTOCOL_VERSIONS.includes(version)) {
      return transportError(
        400,
        -32000,
        `Bad Request: Unsupported protocol version: ${version} (supported versions: ${SUPPORTED_PROTOCOL_VERSIONS.join(', ')})`,
      );
    }
  }
  if (!kinds.includes('request')) return new Response(null, { status: 202 });

  const replies = [];
  messages.forEach((msg, i) => {
    if (kinds[i] === 'request') replies.push(answer(msg, getCatalog, digest));
  });
  const text = Array.isArray(body) ? `[${replies.join(',')}]` : replies[0];
  return new Response(text, { status: 200, headers: JSON_HEADERS });
}

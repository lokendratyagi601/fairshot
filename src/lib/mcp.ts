import "server-only";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";

/**
 * Thin client for the hirist MCP server (Streamable HTTP).
 * One shared connection per server process; reconnects automatically on failure.
 */
let clientPromise: Promise<Client> | null = null;
const cache = new Map<string, { at: number; value: unknown }>();
const CACHE_MS = 10 * 60 * 1000;

function connect(): Promise<Client> {
  if (clientPromise) return clientPromise;
  clientPromise = (async () => {
    const url = process.env.HIRIST_MCP_URL;
    const token = process.env.HIRIST_MCP_TOKEN;
    if (!url || !token) throw new Error("HIRIST_MCP_URL / HIRIST_MCP_TOKEN missing in .env.local");
    const client = new Client({ name: "fairshot", version: "1.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(url), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }),
    );
    return client;
  })().catch((e) => {
    clientPromise = null;
    throw e;
  });
  return clientPromise;
}

export class McpToolError extends Error {}

/** Calls a hirist MCP tool and returns its parsed JSON payload. */
export async function callTool<T = unknown>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const key = name + JSON.stringify(args);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value as T;

  let result;
  try {
    const client = await connect();
    result = await client.callTool({ name, arguments: args });
  } catch (e) {
    // connection may have dropped — retry once with a fresh session
    clientPromise = null;
    const client = await connect();
    result = await client.callTool({ name, arguments: args }).catch((err) => {
      throw new McpToolError(`Job data service (${name}) failed: ${(err as Error).message ?? e}`);
    });
  }
  const content = (result.content ?? []) as { type: string; text?: string }[];
  const text = content.filter((c) => c.type === "text").map((c) => c.text).join("\n");
  if (result.isError) throw new McpToolError(`Job data service (${name}): ${text}`);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    value = text;
  }
  cache.set(key, { at: Date.now(), value });
  return value as T;
}

/** Raw text variant used by the agent (it feeds tool output straight to the LLM). */
export async function callToolText(name: string, args: Record<string, unknown>): Promise<string> {
  const v = await callTool(name, args);
  return typeof v === "string" ? v : JSON.stringify(v);
}

let toolsPromise: Promise<Tool[]> | null = null;
export function listTools(): Promise<Tool[]> {
  if (!toolsPromise) {
    toolsPromise = connect()
      .then((c) => c.listTools())
      .then((r) => r.tools)
      .catch((e) => {
        toolsPromise = null;
        throw e;
      });
  }
  return toolsPromise;
}

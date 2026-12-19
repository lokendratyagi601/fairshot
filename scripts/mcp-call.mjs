// Usage: node --env-file=.env.local scripts/mcp-call.mjs <tool> '<json args>'
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
const c = new Client({ name: "cli", version: "0.1.0" });
await c.connect(new StreamableHTTPClientTransport(new URL(process.env.HIRIST_MCP_URL), { requestInit: { headers: { Authorization: `Bearer ${process.env.HIRIST_MCP_TOKEN}` } } }));
const r = await c.callTool({ name: process.argv[2], arguments: JSON.parse(process.argv[3] ?? "{}") });
for (const p of r.content) console.log(p.type === "text" ? p.text : JSON.stringify(p));
await c.close();

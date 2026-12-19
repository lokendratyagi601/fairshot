// Verifies Divyam + hirist MCP without printing secrets. Run: node --env-file=.env.local scripts/check-integrations.mjs
import OpenAI from "openai";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";

const e = process.env;
if (!e.DIVYAM_API_KEY) console.log("Divyam: SKIPPED (DIVYAM_API_KEY empty)");
else {
  try {
    const r = await new OpenAI({ apiKey: e.DIVYAM_API_KEY, baseURL: e.DIVYAM_BASE_URL })
      .chat.completions.create({ model: e.DIVYAM_MODEL, messages: [{ role: "user", content: "Reply with exactly: pong" }] });
    console.log("Divyam: OK ->", JSON.stringify(r.choices[0].message.content), "| model:", r.model);
  } catch (err) { console.log("Divyam: FAILED ->", err.status ?? "", err.message); }
}

if (!e.HIRIST_MCP_URL) console.log("hirist MCP: SKIPPED (HIRIST_MCP_URL empty)");
else {
  const requestInit = e.HIRIST_MCP_TOKEN ? { headers: { Authorization: `Bearer ${e.HIRIST_MCP_TOKEN}` } } : undefined;
  let client = new Client({ name: "check", version: "0.1.0" });
  try {
    try { await client.connect(new StreamableHTTPClientTransport(new URL(e.HIRIST_MCP_URL), { requestInit })); }
    catch { client = new Client({ name: "check", version: "0.1.0" }); await client.connect(new SSEClientTransport(new URL(e.HIRIST_MCP_URL), { requestInit })); }
    const { tools } = await client.listTools();
    console.log(`hirist MCP: OK -> ${tools.length} tools`);
    for (const t of tools) console.log(`\n### ${t.name}\n${t.description ?? ""}\ninput: ${JSON.stringify(t.inputSchema)}`);
    await client.close();
  } catch (err) { console.log("hirist MCP: FAILED ->", err.message); }
}

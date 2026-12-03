import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { NotizApi } from './apiClient.js';
import { loadMcpConfig } from './config.js';
import { closeRenderer } from './diagramRenderer.js';
import { createNotizMcpServer } from './server.js';

const { apiUrl } = loadMcpConfig();
const server = createNotizMcpServer(new NotizApi(apiUrl));
const transport = new StdioServerTransport();
// The diagram renderer keeps a headless Edge open; close it together with the server.
transport.onclose = () => {
  void closeRenderer().finally(() => process.exit(0));
};
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void server.close());
}
// Claude closes stdin when it shuts the server down.
process.stdin.once('end', () => void server.close());
await server.connect(transport);
// stdout carries the MCP protocol, so diagnostics go to stderr.
process.stderr.write(`notiz-mcp: connected, API at ${apiUrl}\n`);

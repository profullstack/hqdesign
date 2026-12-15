import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ops, call } from './ops.ts';
import { VERSION } from './version.ts';

export function buildMcp(): McpServer {
  const server = new McpServer({ name: 'hqdesign', version: VERSION }, {
    instructions: 'hqdesign designs web pages in code on the Profullstack stylesheets (@profullstack/css looks plus @profullstack/modern-css). Pick a direction from styles (style_get shows its prompt; style_save keeps a changed one), then project_create with a brief. Two ways to design: (1) you are the designer: call prompt for the full brief and stylesheet contract, write the HTML yourself, save it with write; or (2) generate / auto has a model write it (c0mpute first). Either way, run lint (measured in real Chrome) and shoot (look at the screenshot at 375 and 1280) and fix what you find before calling it done. project_remove deletes for good: confirm with the user first.',
  });
  for (const [name, o] of Object.entries(ops)) {
    server.registerTool(name, { description: o.description, inputSchema: o.schema.shape, annotations: { readOnlyHint: !o.write, destructiveHint: name === 'project_remove' || name === 'style_remove' } }, async (args: any) => {
      try {
        const r: any = await call(name, args);
        if (name === 'shoot') return { content: [{ type: 'image' as const, data: r.base64, mimeType: r.mime }, { type: 'text' as const, text: JSON.stringify({ name: r.name, width: r.width, height: r.height, path: r.path }) }] };
        return { content: [{ type: 'text' as const, text: typeof r === 'string' ? r : JSON.stringify(r, null, 2) }] };
      } catch (e: any) {
        return { isError: true, content: [{ type: 'text' as const, text: e.message || String(e) }] };
      }
    });
  }
  return server;
}

export async function runStdioMcp() {
  await buildMcp().connect(new StdioServerTransport());
}

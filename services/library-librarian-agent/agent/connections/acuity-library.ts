import { defineMcpClientConnection } from 'eve/connections';

export default defineMcpClientConnection({
  url: process.env.LIBRARY_MCP_URL || 'https://library-mcp.acuity.institute/mcp',
  description:
    'Public Acuity Open Library MCP: search catalogue, read rights-cleared verbatim passages, inspect document outlines, follow edition links and presentations, and build attributed citations.',
});

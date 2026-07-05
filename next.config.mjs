/** @type {import('next').NextConfig} */
const nextConfig = {
  // The MCP + Anthropic SDKs run only in server code (route handlers / lib).
  // Keep them out of the client bundle.
  serverExternalPackages: ["@modelcontextprotocol/sdk", "@anthropic-ai/sdk"],
};

export default nextConfig;

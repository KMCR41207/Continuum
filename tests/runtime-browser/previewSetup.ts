import { preview } from "vite";

export default async function setupPreview() {
  // Keep the preview in this runner process so Windows does not need to terminate a shell tree.
  const server = await preview({
    configFile: false,
    preview: { host: "127.0.0.1", port: 5177, strictPort: true },
  });
  return async () => {
    const close = server.close();
    if ("closeAllConnections" in server.httpServer) server.httpServer.closeAllConnections();
    await close;
  };
}

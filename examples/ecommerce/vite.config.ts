import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** A stand-in backend, so that the example makes real requests you can watch in DevTools. */
function api(): Plugin {
  const names: Record<string, string[]> = {
    recommendations: ["Trail Runner 3", "Merino Crew", "Daypack 18L", "Wool Beanie"],
    "recently-viewed": ["Canvas Tote", "Steel Bottle", "Field Notebook"],
    related: ["Trail Runner 2", "Road Racer", "Gaiters", "Running Cap"],
    reviews: ["Light and grippy.", "Runs half a size small.", "Survived 600 km."],
    banners: ["Free returns until January"],
  };
  const serve: Plugin["configureServer"] = (server) => {
    server.middlewares.use("/api", (request, response) => {
      const name = new URL(request.url ?? "/", "http://localhost").pathname.slice(1);
      const items = names[name]?.map((label, id) => ({ id, label }));
      setTimeout(() => {
        response.statusCode = items ? 200 : 404;
        response.setHeader("content-type", "application/json");
        response.end(JSON.stringify(items ?? []));
      }, 150);
    });
  };
  return {
    name: "example-api",
    configureServer: serve,
    configurePreviewServer: (server) => void serve.call({} as never, server as never),
  };
}

export default defineConfig({ plugins: [react(), api()] });

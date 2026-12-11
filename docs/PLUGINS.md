# Regular Pad Plugin Architecture

Regular Pad discovers plugins automatically from:
- `<app>/plugins/<plugin-id>/`
- `<userData>/plugins/<plugin-id>/`

## Required Files

1. `manifest.json`
2. `index.mjs` (or `index.js`) exporting `async function execute(actionId, params, ctx)`

## `manifest.json` Schema

```json
{
  "id": "my-plugin",
  "name": "My Plugin",
  "version": "1.0.0",
  "description": "What this plugin does.",
  "author": "Your Name",
  "permissions": ["network", "system"],
  "configSchema": {
    "endpoint": { "type": "string", "label": "API URL", "default": "http://localhost:8080" }
  },
  "actions": [
    {
      "id": "ping",
      "name": "Ping Service",
      "description": "Checks service health",
      "paramsSchema": {}
    }
  ]
}
```

## Permissions & Isolation

Allowed permissions:
- `network`: Grants `ctx.fetch(url, init)` access. Without this permission, calling `ctx.fetch` rejects with a permission error.
- `filesystem`: Declared capability for local file operations.
- `system`: Declared capability for host diagnostics.
- `hotkey`: Declared capability for hotkey integration.
- `ui`: Declared capability for UI helpers.

See [plugins/system-stats/](../plugins/system-stats/) for a complete working example.

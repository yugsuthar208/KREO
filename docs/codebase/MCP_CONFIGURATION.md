# Configured MCP servers

KREO loads its own `mcp/servers.json` files during `HarnessEngine` startup: first under Electron's `app.getPath('userData')`, then under the current working directory. Missing files are allowed. Servers with conflicting names across files are rejected; there is no implicit override order. Antigravity discovery continues to read tool metadata and does not start that host's configured executables.

Use a JSON object with an `mcpServers` object. Each entry name identifies a server; each value contains `command`, optional `args`, `env`, `cwd`, `disabled`, and `startupTimeoutMs`. `command` identifies an executable and `args` is an array of literal arguments. The SDK starts the process using structured arguments; shell command strings are not split. Explicitly configured executables run on startup, so these files belong to the owner of the KREO installation.

For a development checkout, this example uses the actual owned file-server fixture. Save it as the checkout's `mcp/servers.json` only when intentionally testing that fixture. Tool calls increment `mock_data/local-mcp-counter.txt`; connecting alone does not increment it. The fixture is not distributed as a production integration.

```json
{
  "mcpServers": {
    "localfiles": {
      "command": "node",
      "args": [
        "tests/fixtures/mcp-file-server.cjs",
        "mock_data/local-mcp-counter.txt"
      ],
      "cwd": "..",
      "disabled": false
    }
  }
}
```

Relative executable paths and `cwd` resolve from the configuration file's directory. If `cwd` is omitted, that directory is used. Arguments remain literal, including relative paths resolved by the server in its working directory. The SDK inherits its restricted default environment plus explicit string values in `env`. Command arguments and environment values are omitted from `mcp-list-servers`; its metadata reports `name`, `configured`, `disabled`, and actual negotiated `connected` status.

Limits: eight configuration files, 1 MiB per file, 32 declared entries, 128 arguments and 128 environment variables per entry. Names are 1–64 ASCII letters/digits/dots/hyphens/underscores, beginning with a letter or digit. Argument/environment strings are bounded to 65,536 characters and reject NUL. Connections start in groups of at most four, with default five-second negotiation deadlines. A server may set integer `startupTimeoutMs` from 100 to 30,000 ms for startup only; tool calls and inventory refresh keep their independent default five-second deadlines. Slow or uncooperative processes can add SDK teardown time; the whole startup batch has no separate wall-clock deadline.

Streamable HTTP entries use `url` and optionally `authTokenEnv`, the name of an existing main-process environment variable containing a bearer token. Do not place the token in configuration or documentation. HTTPS is accepted; plaintext HTTP is restricted to localhost/127.0.0.1/[::1]. Embedded credentials, URL fragments and mixed stdio/HTTP configuration are rejected. Credentials are read for each request, allowing rotation; missing or invalid configured credentials fail before a request. Redirects and automatic authorization retry/reconnection are disabled. Each HTTP response, including an SSE stream's cumulative bytes, has a 1 MiB limit; large continuous streams require a future bounded per-message implementation. Interactive OAuth is not implemented.

`MCPEngine.loadConfiguredServers()` reloads the full configured snapshot. Removed, disabled, duplicate or invalid replacements retire previous configured sessions and availability. A malformed file can therefore take its previously configured servers offline. Reloads and replacements for a single server are serialized. Cleanup invalidates queued work. Unchanged configurations reuse their negotiated process. Reload is a main-process API; this slice adds no renderer reload control or new IPC channel.

Live tools are discovered through negotiated `tools/list`, then registered with server/tool identity attached. Cached registry closures are not needed for routing; the provider dispatcher uses that identity and cannot be redirected with caller routing fields. Simple existing capability IDs remain stable; names that would normalize ambiguously receive a tuple-derived hash suffix. Registered capability collisions fail instead of replacing a different identity.

Tool responses remain accepted and unverified. A crash or deadline after dispatch is unknown and receives no automatic mutation replay. Dynamic `notifications/tools/list_changed` invalidates old availability immediately. Every call also refreshes inventory before dispatch, catching unannounced removal; overlapping refreshes coalesce. Refreshes validate bounded pages into a fresh map and publish only a current generation. Duplicate tools, discovery limits, unstable generations or refresh failure close the session instead of restoring stale availability. Up to eight generation attempts share a five-second refresh budget. Changes between refresh and dispatch remain an unavoidable protocol race. Expired authorization during inventory refresh fails before mutation dispatch. Third-party application postconditions, OAuth and packaged Electron startup remain acceptance gates.

Owned HTTP verification: `tests/mcp-http-live.test.ts` checks actual effects, wrong/missing/expired credentials, redirect rejection and oversized responses. Host loopback permission is required in this sandbox; a sandbox connection denial is not a product test pass. These are owned fixtures, not authenticated third-party account evidence.

Verification: `npx vitest run tests/mcp-configuration-live.test.ts tests/mcp-session-live.test.ts tests/mcp-outcome-truth.test.ts`. These launch real owned processes and read actual file effects; Electron IPC/storage are isolated by the shared test setup. See [implementation ledger](KREO_IMPLEMENTATION.md) for counts, measured performance and remaining risks.

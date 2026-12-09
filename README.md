# @nexos-ai-dev/n8n-nodes-nexos-ai

n8n community node for [nexos.ai](https://nexos.ai): a **nexos.ai Chat Model** sub-node for AI Agent and AI
Chain workflows. Paste your nexos.ai API key and pick a model. The base URL is built in.

## Setup

1. **Credential** (`nexos.ai API`): paste your nexos.ai API key. Generate one in the nexos.ai Gateway under
   **API Keys**, or from your personal / team settings. Nothing else to fill in.
2. **Node**: add _nexos.ai Chat Model_ to an AI Agent / Basic LLM Chain. The **Model** dropdown is loaded live
   from `GET /v1/models`, so you only see the models your key can use. You can also type a model name or ID
   using an expression.

### Using a nexos.ai agent

nexos.ai agents (formerly assistants) are not in the **Model** dropdown, and they only work with a **personal**
API key. To use one, get its ID from the Gateway API and enter it in **Model** with an expression:

```bash
curl -s "https://api.nexos.ai/v1/agents?include_shared=true" \
  -H "Authorization: Bearer $NEXOS_API_KEY"
```

Each returned agent has an `id` and a `name`. Leave out `include_shared=true` to list only your own agents.
See [Agent management](https://docs.nexos.ai/gateway-api/agent-management).

## Options

Only the options you add are sent. The Gateway rejects parameters a model does not support, for example
`temperature` on reasoning models, with a `400`, so nothing is injected by default.

| Option                                                                        | Sent as                                                         |
| ----------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Reasoning Effort (`none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`) | `reasoning_effort`                                              |
| Verbosity (`low`, `medium`, `high`)                                           | `verbosity`                                                     |
| Maximum Number of Tokens (`-1` = no limit)                                    | `max_completion_tokens`                                         |
| Response Format (Text / JSON)                                                 | `response_format`                                               |
| Sampling Temperature, Top P, Frequency / Presence Penalty                     | `temperature`, `top_p`, `frequency_penalty`, `presence_penalty` |
| Timeout (ms), Max Retries                                                     | client-side                                                     |

The Gateway has no provider-routing options: routing is decided server-side by nexos.

## Base URL

The credential carries a hidden `url` field defaulting to `https://api.nexos.ai/v1`. It is not shown in the UI.
To point at another endpoint, set `url` when creating the credential through the n8n API or CLI, or change the
default in `credentials/NexosAiApi.credentials.ts`.

## Known limitation

A tool that takes no parameters can come back with `arguments: ""` instead of `"{}"`. This node cannot normalise
that in non-streaming responses: `@n8n/ai-node-sdk` exposes no fetch hook, and the model is rebuilt when an
agent binds tools. Streaming is unaffected. A test in `tests/integration` (`it.fails`) pins this and will flag
when the SDK handles it.

## Documentation

- [n8n integration guide](https://docs.nexos.ai/gateway-api/integrations/n8n)
- [API keys](https://docs.nexos.ai/gateway-api/api-keys)
- [Available models](https://docs.nexos.ai/gateway-api/models-list)

## Development

```bash
npm install
npm run lint        # n8n-node lint (strict, n8n Cloud rules)
npm run typecheck   # src + tests
npm test            # unit + integration (vitest)
npm run build       # n8n-node build -> dist/
npm run dev         # n8n-node dev (needs Docker)
```

Tests: `tests/unit` covers the credential, node description and option mapping. `tests/integration` runs the
real node through `@n8n/ai-node-sdk` `supplyModel` against an in-process mock of the Gateway API (global
`fetch` stubbed) and asserts on the requests it receives: auth header, body fields, streaming, tool calls and
error handling.

Requires an n8n release that bundles `@n8n/ai-node-sdk` (`aiNodeSdkVersion: 1`).

## License

[MIT](LICENSE.md) © Nexos B.V.

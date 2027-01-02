// Code and protocol identifiers must be identical in every locale.
const auth = '-H "Authorization: Bearer <ROUTER_API_KEY>"';
const admin = '-H "Authorization: Bearer <ADMIN_SESSION_TOKEN>"';
const jsonHeader = '-H "Content-Type: application/json"';

const chat = (model: string, options: Record<string, unknown> = {}) =>
  `curl --fail-with-body "{{origin}}/v1/chat/completions" \\
  ${auth} \\
  ${jsonHeader} \\
  -d '${JSON.stringify({ model, messages: [{ role: "user", content: "Hello!" }], ...options }, null, 2)}'`;

export const examples = {
  chat: chat("<MODEL_ID>"),
  python: `from openai import OpenAI

client = OpenAI(base_url="{{origin}}/v1", api_key="<ROUTER_API_KEY>")
stream = client.chat.completions.create(
    model="<MODEL_ID>",
    messages=[{"role": "user", "content": "Hello!"}],
    stream=True,
)
for chunk in stream:
    if chunk.choices and chunk.choices[0].delta.content:
        print(chunk.choices[0].delta.content, end="", flush=True)`,
  typescript: `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "{{origin}}/v1",
  apiKey: "<ROUTER_API_KEY>",
});
const completion = await client.chat.completions.create({
  model: "<MODEL_ID>",
  messages: [{role: "user", content: "Hello!"}],
});
console.log(completion.choices[0].message.content);`,
  ollama: `curl "{{origin}}/api/tags" ${auth}

curl "{{origin}}/api/show" \\
  ${auth} \\
  ${jsonHeader} \\
  -d '{"model":"<MODEL_ID>"}'`,
  reasoning: chat("<MODEL_ID>", { reasoning_effort: "high" }),
  direct: chat("<PROVIDER_SLUG>/<PROVIDER_MODEL_ID>"),
  fusion: chat("fusion/<PROFILE_SLUG>", { stream: true }),
  jev: `curl --fail-with-body "{{origin}}/v1/systemone" \\
  ${auth} \\
  ${jsonHeader} \\
  -d '{
    "model": "<MODEL_ID>",
    "state": "The monthly report is ready to review.",
    "questions": {
      "category": {
        "type": "choice",
        "instructions": "Classify the message.",
        "criteria": {"update": "Status update", "request": "Action requested"}
      },
      "urgent": {"type": "noul", "instructions": "Is immediate action required?"}
    }
  }'`,
  providers: `curl "{{origin}}/api/admin/providers" ${admin}`,
  credentials: `curl "{{origin}}/api/admin/credentials" ${admin}`,
  proxies: `http://proxy.example:8080
http://user:<PROXY_PASSWORD>@proxy.example:3128
socks5://user:<PROXY_PASSWORD>@proxy.example:1080`,
  backup: `curl --fail "{{origin}}/api/admin/backup/export" \\
  ${admin} \\
  ${jsonHeader} \\
  -d '{"passphrase":"<PASSPHRASE_MIN_12_CHARACTERS>"}' \\
  -o myairouter-backup.json`,
};

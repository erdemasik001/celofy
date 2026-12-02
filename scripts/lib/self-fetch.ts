import type { SelfAgent } from "@selfxyz/agent-sdk";

/**
 * A fetch that signs EVERY call with fresh Self Agent ID headers.
 *
 * Why: SelfAgentVerifier keeps a replay cache. x402 clients pay by re-sending
 * the same request with a payment header; if the Self headers were signed once
 * up front, the paid retry carries the same signature and is rejected as a
 * replay (401) before the paywall ever sees the payment. Wrapping x402 around
 * this fetch re-signs each attempt.
 *
 * It also bridges a shape mismatch: @x402/fetch calls its inner fetch with a
 * single Request object, while SelfAgent.fetch takes (url: string, init).
 */
export function selfSignedFetch(agent: SelfAgent, base: typeof fetch = fetch): typeof fetch {
  return async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const request = new Request(input, init);
    const hasBody = request.method !== "GET" && request.method !== "HEAD";
    const body = hasBody ? await request.clone().text() : undefined;
    const selfHeaders = await agent.signRequest(request.method, request.url, body || undefined);
    const headers = new Headers(request.headers);
    for (const [k, v] of Object.entries(selfHeaders)) headers.set(k, v);
    return base(new Request(request, { headers }));
  };
}

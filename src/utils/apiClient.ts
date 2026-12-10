export interface HealthResponse {
  ok: boolean;
  runtimeMode: 'node-server' | 'standalone-exe';
  apiKeyRequired: boolean;
  localAiStack: {
    handTracking: string;
    llmDefault: string;
    vlmDefault: string;
    videoEngine: string;
  };
}

export async function fetchApiHealth(): Promise<HealthResponse | null> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return null;
    return (await res.json()) as HealthResponse;
  } catch {
    return null;
  }
}

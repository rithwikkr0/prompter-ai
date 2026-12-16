import type { EnhancementResult, UserMemory } from '../src/types';

type Availability = 'available' | 'downloadable' | 'downloading' | 'unavailable';
type Request = {
  prompt: string;
  conversationContext?: string;
  action?: string;
  skipInterview?: boolean;
  enhancementStyle?: 'concise' | 'balanced' | 'detailed';
  memory?: UserMemory;
  signal?: AbortSignal;
  mode?: 'rules' | 'auto';
  language?: string;
  targetProfile?: string;
};
declare global {
  var PrompterLocalEngine: {
    availability(language?: string): Promise<Availability>;
    prepare(options?: { signal?: AbortSignal; onProgress?: (progress: number) => void; language?: string }): Promise<void>;
    containsSensitiveData(input: string): boolean;
    selectContext(context?: string, prompt?: string): string;
    buildCloudInput(options: Request): { system: string; input: string };
    normalizeResult(raw: string | object, fallback: EnhancementResult): EnhancementResult;
    ruleBasedEnhancement(options: Request): EnhancementResult;
    enhance(options: Request): Promise<EnhancementResult>;
  };
}
export {};

// Type declarations for dailyAutoPublisher.mjs
export declare function runDailyAutomation(retry?: {
  target: number;
  published: number;
  previousSourceUrls: string[];
}): Promise<any>;
export declare function runCandidateWaves(options: any): Promise<{ processed: any[]; summary: any }>;
export declare function buildRewritePrompt(source: any, previousError?: string): string;
export declare function buildStory(source: any, rewrite: any, image: any): { story: any; validationError: string | null };
export declare function computePipelineRunOutcome(input: {
  mode?: string;
  published?: number;
  drafts?: number;
  failed?: number;
  target?: number;
}): 'success' | 'partial' | 'failed';

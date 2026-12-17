export interface TrendSource { title: string; url: string; signal: string; publishedAt: string }
export interface DailyIdea {
  day: string; createdAt: number; title: string; opportunity: string; whyNow: string;
  briefing?: string; audience: string; mvp: string[]; validation: string; caution: string; sources: TrendSource[];
}
export interface IdeasInfo {
  enabled: boolean; time: string; timezone: string; status: 'idle' | 'researching' | 'waiting' | 'error';
  ideas: DailyIdea[]; lastError?: string; token?: string;
}

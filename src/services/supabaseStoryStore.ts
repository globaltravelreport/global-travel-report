import { Story } from '@/types/Story';
import { isThinOrFormulaCopy } from '@/src/utils/publisherQuality';
import { revalidateStoryCache, STORY_CACHE_REVALIDATE_SECONDS, STORY_CACHE_TAG } from '@/lib/story-cache';

/** Card/list columns — excludes the full article HTML body. */
export const STORY_LIST_SELECT = [
  'id',
  'slug',
  'title',
  'excerpt',
  'published_at',
  'updated_at',
  'original_published_at',
  'first_seen_at',
  'author',
  'category',
  'country',
  'tags',
  'featured',
  'editors_pick',
  'image_url',
  'image_alt',
  'image_credit',
  'image_credit_url',
  'photographer',
  'source',
  'source_url',
  'ingestion_source',
  'content_hash',
  'word_count',
  'rewritten',
  'processed_at',
  'status'
].join(',');

/** Single-story pages may also load the article body. */
export const STORY_DETAIL_SELECT = `${STORY_LIST_SELECT},content`;

/**
 * Safety ceiling for public list/sitemap/RSS queries. List reads page through the
 * table (STORY_LIST_PAGE_SIZE rows at a time) until this many rows or the end.
 * It used to be a hard 500-row cap, which silently hid every story beyond the
 * newest 500 from the story lists, category pages, search and the sitemap.
 */
export const STORY_LIST_LIMIT = 5000;

/** Rows per request. Supabase/PostgREST returns at most 1000 rows per request by default. */
export const STORY_LIST_PAGE_SIZE = 1000;

export type StoryReadCache = 'public' | 'none';

export type GetPublishedStoriesOptions = {
  includeContent?: boolean;
  limit?: number;
  publishedAfter?: string;
  cache?: StoryReadCache;
};

type SupabaseStoryRow = {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  published_at: string;
  updated_at?: string | null;
  original_published_at?: string | null;
  first_seen_at?: string | null;
  author: string;
  category: string;
  country: string;
  tags: string[];
  featured: boolean;
  editors_pick: boolean;
  image_url?: string | null;
  image_alt?: string | null;
  image_credit?: string | null;
  image_credit_url?: string | null;
  photographer?: Story['photographer'] | null;
  source?: string | null;
  source_url?: string | null;
  ingestion_source?: string | null;
  content_hash?: string | null;
  word_count?: number | null;
  rewritten: boolean;
  processed_at?: string | null;
  status?: string;
  metadata?: Record<string, unknown>;
};

export type ContactMessageInput = {
  name: string;
  email: string;
  subject?: string | null;
  message: string;
  ipHash?: string | null;
  userAgent?: string | null;
};

export type StoryDraft = {
  id: string;
  story_id?: string | null;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  original_published_at?: string | null;
  source?: string | null;
  source_url?: string | null;
  ingestion_source?: string | null;
  content_hash?: string | null;
  category: string;
  country: string;
  tags: string[];
  image_url?: string | null;
  image_alt?: string | null;
  image_credit?: string | null;
  image_credit_url?: string | null;
  photographer?: Story['photographer'] | null;
  status: 'pending_review' | 'approved' | 'rejected' | 'published';
  rejection_reason?: string | null;
  story: Story;
  created_at: string;
  updated_at: string;
};

export type StoryPipelineRun = {
  id: string;
  mode: string;
  success: boolean;
  started_at: string;
  finished_at?: string | null;
  feeds_checked: number;
  candidates_found: number;
  summary: Record<string, unknown>;
  feed_failures: unknown[];
  processed: unknown[];
  created_at: string;
};

type SupabaseRequestOptions = {
  method?: string;
  query?: Record<string, string>;
  body?: unknown;
  prefer?: string;
  cache?: StoryReadCache;
};

export type StoryGenerationJob = {
  id: string;
  job_type: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'retry';
  attempts: number;
  max_attempts: number;
  payload: Record<string, unknown>;
  result?: unknown;
  last_error?: string | null;
  locked_by?: string | null;
  locked_at?: string | null;
  requested_at: string;
  started_at?: string | null;
  finished_at?: string | null;
  created_at: string;
  updated_at: string;
};

function getSupabaseUrl(): string | null {
  return process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || null;
}

function getSupabaseServiceKey(): string | null {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || null;
}

function cleanDate(value: unknown): string | null {
  if (!value) {
    return null;
  }

  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function toArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String).filter(Boolean) : [];
}

export class SupabaseStoryStore {
  public static isConfigured(): boolean {
    if (typeof window !== 'undefined') {
      return false;
    }

    return Boolean(getSupabaseUrl() && getSupabaseServiceKey());
  }

  private static async request<T>(table: string, options: SupabaseRequestOptions = {}): Promise<T> {
    const supabaseUrl = getSupabaseUrl();
    const serviceKey = getSupabaseServiceKey();

    if (!supabaseUrl || !serviceKey) {
      throw new Error('Supabase is not configured');
    }

    const url = new URL(`/rest/v1/${table}`, supabaseUrl);
    Object.entries(options.query || {}).forEach(([key, value]) => {
      url.searchParams.set(key, value);
    });

    const method = options.method || 'GET';
    const usePublicCache = method === 'GET' && options.cache === 'public';

    const response = await fetch(url.toString(), {
      method,
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        ...(options.prefer ? { Prefer: options.prefer } : {})
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      ...(usePublicCache
        ? { next: { revalidate: STORY_CACHE_REVALIDATE_SECONDS, tags: [STORY_CACHE_TAG] } }
        : { cache: 'no-store' as const })
    });

    if (!response.ok) {
      const message = await response.text();
      throw new Error(`Supabase ${table} request failed: ${response.status} ${message}`);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const text = await response.text();
    if (!text) {
      return undefined as T;
    }

    return JSON.parse(text) as T;
  }

  private static toStory(row: SupabaseStoryRow): Story {
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      excerpt: row.excerpt || '',
      content: row.content || '',
      publishedAt: row.published_at,
      updatedAt: row.updated_at || undefined,
      originalPublishedAt: row.original_published_at || undefined,
      firstSeenAt: row.first_seen_at || undefined,
      author: row.author || '',
      category: row.category || 'Travel News',
      country: row.country || 'Global',
      tags: toArray(row.tags),
      featured: Boolean(row.featured),
      editorsPick: Boolean(row.editors_pick),
      imageUrl: row.image_url || undefined,
      image: row.image_url || undefined,
      imageAlt: row.image_alt || undefined,
      imageCredit: row.image_credit || undefined,
      imageCreditUrl: row.image_credit_url || undefined,
      photographer: row.photographer || undefined,
      source: row.source || undefined,
      sourceUrl: row.source_url || undefined,
      ingestionSource: row.ingestion_source || undefined,
      contentHash: row.content_hash || undefined,
      wordCount: row.word_count || undefined,
      rewritten: Boolean(row.rewritten),
      processedAt: row.processed_at || undefined,
      date: row.published_at,
      summary: row.excerpt || '',
      keywords: toArray(row.tags),
      type: row.category || 'Travel News'
    };
  }

  private static toStoryRow(story: Story, status: 'published' | 'archived' = 'published'): SupabaseStoryRow {
    const publishedAt = cleanDate(story.publishedAt) || cleanDate(story.originalPublishedAt) || '2025-04-24T09:00:00.000Z';

    return {
      id: story.id,
      slug: story.slug,
      title: story.title,
      excerpt: story.excerpt || story.summary || '',
      content: story.content || '',
      published_at: publishedAt,
      updated_at: cleanDate(story.updatedAt),
      original_published_at: cleanDate(story.originalPublishedAt),
      first_seen_at: cleanDate(story.firstSeenAt),
      author: story.author || '',
      category: story.category || 'Travel News',
      country: story.country || 'Global',
      tags: toArray(story.tags || story.keywords),
      featured: Boolean(story.featured),
      editors_pick: Boolean(story.editorsPick),
      image_url: story.imageUrl || story.image || null,
      image_alt: story.imageAlt || null,
      image_credit: story.imageCredit || null,
      image_credit_url: story.imageCreditUrl || null,
      photographer: story.photographer || null,
      source: story.source || null,
      source_url: story.sourceUrl || null,
      ingestion_source: story.ingestionSource || null,
      content_hash: story.contentHash || null,
      word_count: story.wordCount || null,
      rewritten: Boolean(story.rewritten),
      processed_at: cleanDate(story.processedAt),
      status,
      metadata: {}
    };
  }

  public static async getPublishedStories(options: GetPublishedStoriesOptions = {}): Promise<Story[]> {
    const includeContent = Boolean(options.includeContent);
    const cache: StoryReadCache = options.cache ?? (includeContent ? 'none' : 'public');
    const select = includeContent ? STORY_DETAIL_SELECT : STORY_LIST_SELECT;
    const ceiling = options.limit ?? STORY_LIST_LIMIT;
    const rows: SupabaseStoryRow[] = [];

    // Page through the table so lists are not truncated at one request's row limit.
    while (rows.length < ceiling) {
      const pageSize = Math.min(STORY_LIST_PAGE_SIZE, ceiling - rows.length);
      const query: Record<string, string> = {
        select,
        status: 'eq.published',
        order: 'published_at.desc.nullslast,id.asc',
        limit: String(pageSize)
      };

      if (rows.length > 0) {
        query.offset = String(rows.length);
      }

      if (options.publishedAfter) {
        query.published_at = `gte.${options.publishedAfter}`;
      }

      const page = (await this.request<SupabaseStoryRow[]>('stories', { query, cache })) || [];
      rows.push(...page);

      if (page.length < pageSize) {
        break;
      }
    }

    return rows.map((row) => this.toStory(row));
  }

  /**
   * Category of every published story, nothing else (no titles, bodies or images),
   * so navigation can hide categories with no stories without loading full stories.
   * Cached like the other public reads.
   */
  public static async getPublishedCategories(limit = STORY_LIST_LIMIT): Promise<string[]> {
    const categories: string[] = [];

    while (categories.length < limit) {
      const pageSize = Math.min(STORY_LIST_PAGE_SIZE, limit - categories.length);
      const query: Record<string, string> = {
        select: 'category',
        status: 'eq.published',
        order: 'id.asc',
        limit: String(pageSize)
      };

      if (categories.length > 0) {
        query.offset = String(categories.length);
      }

      const rows = await this.request<Array<{ category: string | null }>>('stories', {
        query,
        cache: 'public'
      });
      const page = rows || [];
      categories.push(...page.map((row) => row.category || ''));

      if (page.length < pageSize) {
        break;
      }
    }

    return categories;
  }

  public static async getStoryById(id: string): Promise<Story | null> {
    const rows = await this.request<SupabaseStoryRow[]>('stories', {
      query: {
        select: STORY_DETAIL_SELECT,
        id: `eq.${id}`,
        status: 'eq.published',
        limit: '1'
      },
      cache: 'public'
    });

    return rows?.[0] ? this.toStory(rows[0]) : null;
  }

  public static async getStoryBySlug(slug: string): Promise<Story | null> {
    const rows = await this.request<SupabaseStoryRow[]>('stories', {
      query: {
        select: STORY_DETAIL_SELECT,
        slug: `eq.${slug}`,
        status: 'eq.published',
        limit: '1'
      },
      cache: 'public'
    });

    return rows?.[0] ? this.toStory(rows[0]) : null;
  }

  public static async upsertStory(story: Story): Promise<Story> {
    const rows = await this.request<SupabaseStoryRow[]>('stories', {
      method: 'POST',
      body: this.toStoryRow(story),
      query: {
        on_conflict: 'id',
        select: STORY_DETAIL_SELECT
      },
      prefer: 'resolution=merge-duplicates,return=representation',
      cache: 'none'
    });

    const saved = rows?.[0] ? this.toStory(rows[0]) : story;
    await revalidateStoryCache(saved.slug ? [`/stories/${saved.slug}`] : []);
    return saved;
  }

  /**
   * Store a contact form message in public.contact_messages (service role only).
   * Throws if Supabase is not configured or the insert fails.
   */
  /**
   * Shared (cross-instance) rate limit via public.check_form_rate_limit.
   * @returns 'ok' (attempt recorded), 'ip_limit' or 'global_limit'
   */
  public static async checkFormRateLimit(params: {
    form: string;
    ipHash: string;
    ipMax: number;
    globalMax: number;
    windowSeconds: number;
  }): Promise<'ok' | 'ip_limit' | 'global_limit'> {
    const result = await this.request<string>('rpc/check_form_rate_limit', {
      method: 'POST',
      body: {
        p_form: params.form,
        p_ip_hash: params.ipHash,
        p_ip_max: params.ipMax,
        p_global_max: params.globalMax,
        p_window_seconds: params.windowSeconds
      }
    });

    if (result === 'ip_limit' || result === 'global_limit') {
      return result;
    }
    return 'ok';
  }

  public static async saveContactMessage(message: ContactMessageInput): Promise<void> {
    await this.request('contact_messages', {
      method: 'POST',
      body: {
        name: message.name,
        email: message.email,
        subject: message.subject || null,
        message: message.message,
        ip_hash: message.ipHash || null,
        user_agent: message.userAgent ? message.userAgent.slice(0, 300) : null
      },
      prefer: 'return=minimal'
    });
  }

  public static async saveDraft(story: Story): Promise<void> {
    const row = this.toStoryRow(story);
    await this.request('story_drafts', {
      method: 'POST',
      body: {
        id: `draft-${story.id}`,
        story_id: story.id,
        slug: row.slug,
        title: row.title,
        excerpt: row.excerpt,
        content: row.content,
        original_published_at: row.original_published_at,
        source: row.source,
        source_url: row.source_url,
        ingestion_source: row.ingestion_source,
        content_hash: row.content_hash,
        category: row.category,
        country: row.country,
        tags: row.tags,
        image_url: row.image_url,
        image_alt: row.image_alt,
        image_credit: row.image_credit,
        image_credit_url: row.image_credit_url,
        photographer: row.photographer,
        status: 'pending_review',
        story
      },
      query: {
        on_conflict: 'id'
      },
      prefer: 'resolution=merge-duplicates'
    });
  }

  public static async getStoryDrafts(limit = 50): Promise<StoryDraft[]> {
    return this.request<StoryDraft[]>('story_drafts', {
      query: {
        select: '*',
        order: 'created_at.desc',
        limit: String(limit)
      }
    });
  }

  public static async getStoryDraftById(id: string): Promise<StoryDraft | null> {
    const rows = await this.request<StoryDraft[]>('story_drafts', {
      query: {
        select: '*',
        id: `eq.${id}`,
        limit: '1'
      }
    });

    return rows[0] || null;
  }

  public static async publishDraft(id: string): Promise<Story> {
    const draft = await this.getStoryDraftById(id);

    if (!draft) {
      throw new Error('Story draft not found');
    }

    const publishedAt = new Date().toISOString();
    const originalPublishedAt = draft.original_published_at || draft.story?.originalPublishedAt || draft.story?.publishedAt;

    const story: Story = {
      ...draft.story,
      id: draft.story_id || draft.story?.id || id.replace(/^draft-/, ''),
      slug: draft.slug,
      title: draft.title,
      excerpt: draft.excerpt,
      content: draft.content,
      publishedAt,
      updatedAt: publishedAt,
      date: publishedAt,
      originalPublishedAt,
      category: draft.category,
      country: draft.country,
      tags: toArray(draft.tags),
      imageUrl: draft.image_url || draft.story?.imageUrl,
      imageAlt: draft.image_alt || draft.story?.imageAlt,
      imageCredit: draft.image_credit || draft.story?.imageCredit,
      imageCreditUrl: draft.image_credit_url || draft.story?.imageCreditUrl,
      photographer: draft.photographer || draft.story?.photographer,
      featured: Boolean(draft.story?.featured),
      editorsPick: Boolean(draft.story?.editorsPick),
      author: '',
      status: undefined
    } as Story;

    const published = await this.upsertStory(story);

    await this.request('story_drafts', {
      method: 'PATCH',
      body: {
        status: 'published',
        story: published,
        updated_at: new Date().toISOString()
      },
      query: {
        id: `eq.${id}`
      }
    });

    return published;
  }

  public static async rejectDraft(id: string, reason: string): Promise<void> {
    await this.request('story_drafts', {
      method: 'PATCH',
      body: {
        status: 'rejected',
        rejection_reason: reason || null,
        updated_at: new Date().toISOString()
      },
      query: {
        id: `eq.${id}`
      }
    });
  }

  public static async hasStoryOrDraft(sourceUrl: string, contentHash: string, slug: string): Promise<boolean> {
    const [stories, drafts] = await Promise.all([
      this.request<Array<{ id: string }>>('stories', {
        query: {
          select: 'id',
          or: `(source_url.eq.${sourceUrl},content_hash.eq.${contentHash},slug.eq.${slug})`,
          limit: '1'
        }
      }),
      this.request<Array<{ id: string }>>('story_drafts', {
        query: {
          select: 'id',
          or: `(source_url.eq.${sourceUrl},content_hash.eq.${contentHash},slug.eq.${slug})`,
          limit: '1'
        }
      })
    ]);

    return stories.length > 0 || drafts.length > 0;
  }

  public static async getEnabledFeedUrls(): Promise<string[]> {
    const rows = await this.request<Array<{ feed_url: string }>>('rss_sources', {
      query: {
        select: 'feed_url',
        enabled: 'eq.true',
        order: 'created_at.asc'
      }
    });

    return rows.map((row) => row.feed_url).filter(Boolean);
  }

  public static async recordFeedCheck(feedUrl: string, error?: string | null): Promise<void> {
    const checkedAt = new Date().toISOString();
    await this.request('rss_sources', {
      method: 'PATCH',
      query: {
        feed_url: `eq.${feedUrl}`
      },
      body: {
        last_checked_at: checkedAt,
        last_success_at: error ? undefined : checkedAt,
        last_error: error || null,
        updated_at: checkedAt
      }
    });
  }

  public static async recordPipelineRun(result: {
    mode: string;
    success: boolean;
    startedAt: string;
    finishedAt: string | null;
    feedsChecked: number;
    candidatesFound: number;
    summary: unknown;
    feedFailures: unknown;
    processed: unknown;
  }): Promise<void> {
    await this.request('story_pipeline_runs', {
      method: 'POST',
      body: {
        mode: result.mode,
        success: result.success,
        started_at: result.startedAt,
        finished_at: result.finishedAt,
        feeds_checked: result.feedsChecked,
        candidates_found: result.candidatesFound,
        summary: result.summary,
        feed_failures: result.feedFailures,
        processed: result.processed
      }
    });
  }

  public static async getLatestPipelineRuns(limit = 10): Promise<StoryPipelineRun[]> {
    return this.request<StoryPipelineRun[]>('story_pipeline_runs', {
      query: {
        select: '*',
        order: 'started_at.desc',
        limit: String(limit)
      }
    });
  }

  public static async enqueueStoryGenerationJob(payload: Record<string, unknown> = {}): Promise<StoryGenerationJob> {
    const rows = await this.request<StoryGenerationJob[]>('story_generation_jobs', {
      method: 'POST',
      body: {
        job_type: 'daily_auto_publisher',
        status: 'queued',
        payload
      },
      query: {
        select: '*'
      },
      prefer: 'return=representation'
    });

    if (!rows[0]) {
      throw new Error('Supabase did not return the queued story generation job');
    }

    return rows[0];
  }

  public static async getLatestStoryGenerationJobs(limit = 5): Promise<StoryGenerationJob[]> {
    return this.request<StoryGenerationJob[]>('story_generation_jobs', {
      query: {
        select: '*',
        order: 'created_at.desc',
        limit: String(limit)
      }
    });
  }

  public static async claimStoryGenerationJob(workerId: string): Promise<StoryGenerationJob | null> {
    await this.resetStaleStoryGenerationJobs();

    const queued = await this.request<StoryGenerationJob[]>('story_generation_jobs', {
      query: {
        select: '*',
        status: 'in.(queued,retry)',
        order: 'requested_at.asc',
        limit: '1'
      }
    });

    const job = queued[0];
    if (!job) {
      return null;
    }

    const rows = await this.request<StoryGenerationJob[]>('story_generation_jobs', {
      method: 'PATCH',
      body: {
        status: 'running',
        attempts: job.attempts + 1,
        locked_by: workerId,
        locked_at: new Date().toISOString(),
        started_at: new Date().toISOString(),
        last_error: null
      },
      query: {
        id: `eq.${job.id}`,
        status: `eq.${job.status}`,
        select: '*'
      },
      prefer: 'return=representation'
    });

    return rows[0] || null;
  }

  public static async resetStaleStoryGenerationJobs(maxAgeMinutes = 15): Promise<void> {
    const staleBefore = new Date(Date.now() - maxAgeMinutes * 60 * 1000).toISOString();

    await this.request('story_generation_jobs', {
      method: 'PATCH',
      body: {
        status: 'retry',
        locked_by: null,
        locked_at: null,
        last_error: `Worker timed out or stopped before completion; retrying after ${maxAgeMinutes} minutes`
      },
      query: {
        status: 'eq.running',
        locked_at: `lt.${staleBefore}`
      }
    });
  }

  public static async completeStoryGenerationJob(jobId: string, result: unknown): Promise<void> {
    await this.request('story_generation_jobs', {
      method: 'PATCH',
      body: {
        status: 'completed',
        result,
        finished_at: new Date().toISOString(),
        locked_by: null,
        locked_at: null
      },
      query: {
        id: `eq.${jobId}`
      }
    });
  }

  public static async queuePartialPublishingRetry(jobId: string, result: unknown): Promise<void> {
    await this.request('story_generation_jobs', {
      method: 'PATCH',
      body: {
        status: 'retry',
        result,
        finished_at: new Date().toISOString(),
        locked_by: null,
        locked_at: null
      },
      query: {
        id: `eq.${jobId}`,
        status: 'eq.running'
      }
    });
  }

  public static async failStoryGenerationJob(job: StoryGenerationJob, error: unknown): Promise<void> {
    const message = error instanceof Error ? error.message : String(error);
    const shouldRetry = job.attempts < job.max_attempts;

    await this.request('story_generation_jobs', {
      method: 'PATCH',
      body: {
        status: shouldRetry ? 'retry' : 'failed',
        last_error: message,
        finished_at: new Date().toISOString(),
        locked_by: null,
        locked_at: null
      },
      query: {
        id: `eq.${job.id}`
      }
    });
  }

    public static async getRelatedStories(
          story: { slug: string; category: string; country: string },
          limit = 3
        ): Promise<Story[]> {
          // Only fetch the columns needed to filter and display related stories.
          const relatedSelect = 'id,slug,title,excerpt,category,country,image_url,image_alt,word_count,published_at,status';
          const qualityFilter = {
            status: 'eq.published',
            word_count: 'gte.180',
            excerpt: 'not.ilike.*planning note for Australian travellers as details firm up*',
            content: 'not.ilike.*Early reporting points to key supplier moves*',
            slug: `neq.${story.slug}`,
            order: 'published_at.desc.nullslast',
          };

          const collectClean = (rows: SupabaseStoryRow[], acc: Story[], seen: Set<string>) => {
            for (const row of rows) {
              if (!row.slug || seen.has(row.slug)) continue;
              if (isThinOrFormulaCopy({ title: row.title, excerpt: row.excerpt || '', content: row.content || '' }, { forExistingLinks: true })) {
                continue;
              }
              seen.add(row.slug);
              acc.push(this.toStory(row));
              if (acc.length >= limit) break;
            }
          };

          const collected: Story[] = [];
          const seen = new Set<string>([story.slug]);

          const rows = await this.request<SupabaseStoryRow[]>('stories', {
            query: {
              select: relatedSelect,
              ...qualityFilter,
              limit: String(limit + 3),
              category: `eq.${story.category}`,
              country: `eq.${story.country}`,
            },
            cache: 'public',
          });
          collectClean(rows, collected, seen);
          if (collected.length >= limit) return collected;

          const byCat = await this.request<SupabaseStoryRow[]>('stories', {
            query: {
              select: relatedSelect,
              ...qualityFilter,
              limit: String(limit + 6),
              category: `eq.${story.category}`,
            },
            cache: 'public',
          });
          collectClean(byCat, collected, seen);
          if (collected.length >= limit) return collected;

          const recent = await this.request<SupabaseStoryRow[]>('stories', {
            query: {
              select: relatedSelect,
              ...qualityFilter,
              limit: String(limit + 6),
            },
            cache: 'public',
          });
          collectClean(recent, collected, seen);
          return collected;
        }
}

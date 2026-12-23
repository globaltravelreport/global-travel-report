import { NextRequest, NextResponse } from 'next/server';
import { StoryDatabase } from '@/src/services/storyDatabase';

export const revalidate = 3600;

export async function GET(request: NextRequest) {
  try {
    // Get the database instance
    const db = StoryDatabase.getInstance();

    // Get query parameters
    const { searchParams } = new URL(request.url);
    const category = searchParams.get('category');
    const slug = searchParams.get('slug');
    const id = searchParams.get('id');
    // Clamp pagination so one request cannot pull the whole archive.
    const rawLimit = parseInt(searchParams.get('limit') || '10', 10);
    const rawPage = parseInt(searchParams.get('page') || '1', 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 100) : 10;
    const page = Number.isFinite(rawPage) ? Math.min(Math.max(rawPage, 1), 10000) : 1;

    let stories = [];

    // Get stories based on query parameters
    if (slug) {
      // Get a specific story by slug
      const story = await db.getStoryBySlug(slug);
      stories = story ? [story] : [];
    } else if (id) {
      // Get a specific story by ID
      const story = await db.getStoryById(id);
      stories = story ? [story] : [];
    } else if (category) {
      // Get stories by category
      stories = await db.getStoriesByCategory(category);
    } else {
      // Get all stories
      stories = await db.getAllStories();
    }

    // Sort stories by publishedAt (newest first)
    stories.sort((a, b) => {
      const dateA = a.publishedAt instanceof Date ? a.publishedAt : new Date(a.publishedAt);
      const dateB = b.publishedAt instanceof Date ? b.publishedAt : new Date(b.publishedAt);
      return dateB.getTime() - dateA.getTime();
    });

    // Apply pagination
    const startIndex = (page - 1) * limit;
    const endIndex = page * limit;
    const paginatedStories = stories.slice(startIndex, endIndex);

    // Return the stories
    return NextResponse.json({
      success: true,
      total: stories.length,
      page,
      limit,
      totalPages: Math.ceil(stories.length / limit),
      stories: paginatedStories
    }, {
      headers: {
        // Let Vercel's CDN serve repeat API reads instead of invoking the function each time.
        'Cache-Control': 'public, max-age=120',
        'CDN-Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
      },
    });
  } catch (_error) {
    console.error(_error);
    return NextResponse.json(
      {
        success: false,
        message: 'Error fetching stories'
      },
      { status: 500 }
    );
  }
}

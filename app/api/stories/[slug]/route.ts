import { NextRequest, NextResponse } from 'next/server';
import { StoryDatabase } from '@/src/services/storyDatabase';

export const revalidate = 3600;
export const runtime = 'edge';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;

    if (!slug) {
      return NextResponse.json(
        {
          success: false,
          message: 'Slug is required'
        },
        { status: 400 }
      );
    }

    // Get the database instance
    const db = StoryDatabase.getInstance();

    // Get the story by slug
    const story = await db.getStoryBySlug(slug);

    if (!story) {
      return NextResponse.json(
        {
          success: false,
          message: `Story with slug "${slug}" not found`
        },
        { status: 404 }
      );
    }

    // Return the story
    return NextResponse.json({
      success: true,
      story
    }, {
      headers: {
        'Cache-Control': 'public, max-age=120',
        'CDN-Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
      },
    });
  } catch (_error) {
    console.error(_error);
    return NextResponse.json(
      {
        success: false,
        message: 'Error fetching story',
        error: _error instanceof Error ? _error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}

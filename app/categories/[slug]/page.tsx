import { Metadata } from 'next';
import Link from 'next/link';
import { CATEGORIES, getCategoryBySlug, normalizeCategorySlug } from '@/src/config/categories';
import { notFound } from 'next/navigation';
import { getAllStories, getStoriesByCategory } from '@/src/utils/stories';
import type { Story } from '@/types/Story';
import InterlineSponsorPlacement from '@/src/components/sponsorship/InterlineSponsorPlacement';
import { CategoryStructuredData } from '@/src/components/seo/CategoryStructuredData';
import { categoryHasStories, filterCategoriesWithStories, getCategoriesWithStories } from '@/src/utils/categoryAvailability';
import CategoryStoriesClient from './CategoryStoriesClient';
import { toStoryCards } from '@/src/utils/storyCards';

export const revalidate = 3600;

type CategoryPageProps = {
  params: Promise<{
    slug: string;
  }>;
};

async function getCategoryStories(categorySlug: string): Promise<Story[]> {
  try {
    const allStories = await getAllStories();
    // Up to 500 stories per category (was capped at 100, which cut off Cruise and
    // Destinations). The client component paginates them 24 at a time.
    const categoryResult = getStoriesByCategory(allStories, categorySlug, { page: 1, limit: 500 });
    return categoryResult.data;
  } catch (_error) {
    console.error(_error);
    return [];
  }
}

export async function generateMetadata({ params }: CategoryPageProps): Promise<Metadata> {
  const { slug } = await params;
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://www.globaltravelreport.com';

  // Find the category in the config
  const categoryData = getCategoryBySlug(slug);

  if (!categoryData) {
    return {
      title: 'Category Not Found - Global Travel Report',
      description: 'The requested category could not be found.',
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const categoryUrl = `${baseUrl}/categories/${categoryData.slug}`;
  const categoryImage = `https://images.unsplash.com/photo-1488646953014-85cb44e25828?auto=format&q=80&w=1200&h=600`;

  return {
    title: categoryData.name,
    description: categoryData.description || `Explore travel stories about ${categoryData.name}. Find the latest news, tips, and insights.`,
    alternates: {
      canonical: categoryUrl,
    },
    openGraph: {
      title: `${categoryData.name} - Global Travel Report`,
      description: categoryData.description || `Explore travel stories about ${categoryData.name}. Find the latest news, tips, and insights.`,
      url: categoryUrl,
      siteName: 'Global Travel Report',
      images: [
        {
          url: categoryImage,
          width: 1200,
          height: 630,
          alt: `${categoryData.name} - Travel Stories and Guides`,
        },
      ],
      type: 'website',
      locale: 'en_AU',
    },
    twitter: {
      card: 'summary_large_image',
      title: `${categoryData.name} - Global Travel Report`,
      description: categoryData.description || `Explore travel stories about ${categoryData.name}. Find the latest news, tips, and insights.`,
      images: [categoryImage],
      site: '@globaltravelreport',
      creator: '@globaltravelreport',
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        'max-video-preview': -1,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },
    category: 'travel',
    keywords: [...categoryData.keywords, 'travel', 'tourism', categoryData.name.toLowerCase()],
  };
}

export default async function CategoryPage({ params }: CategoryPageProps) {
  const { slug } = await params;

  // Find the category in the config
  const categoryData = getCategoryBySlug(slug);

  // If category not found, return 404
  if (!categoryData) {
    notFound();
  }

  // A category with no published stories is a 404. If the database can't be read
  // we can't tell, so we never 404 in that case (an outage must not hide real categories).
  const availability = await getCategoriesWithStories();
  if (!categoryHasStories(availability, categoryData.slug)) {
    notFound();
  }

  // Get parent category if this is a subcategory
  const parentCategory = categoryData.parent
    ? getCategoryBySlug(categoryData.parent)
    : null;

  // Get subcategories if this is a parent category
  const categorySlug = normalizeCategorySlug(slug);
  const subcategories = filterCategoriesWithStories(CATEGORIES.filter(cat => cat.parent === categorySlug), availability);

  // Get related categories (siblings if this is a subcategory, or other main categories if this is a parent)
  const relatedCategories = filterCategoriesWithStories(
    categoryData.parent
      ? CATEGORIES.filter(cat => cat.parent === categoryData.parent && cat.slug !== categoryData.slug)
      : CATEGORIES.filter(cat => !cat.parent && cat.slug !== categoryData.slug),
    availability
  ).slice(0, 4);

  // Fetch stories for this category
  const categoryStories = await getCategoryStories(categoryData.slug);

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const recentCount = categoryStories.filter(story => {
    const storyDate = new Date(story.publishedAt || '');
    return storyDate >= thirtyDaysAgo;
  }).length;

  // Slim card fields only, so the client payload stays small.
  const storyCards = toStoryCards(categoryStories);

  return (
    <div className="bg-gradient-to-b from-gray-50 to-white">
      <CategoryStructuredData category={categoryData} subcategories={subcategories} storyCount={categoryStories.length} />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Breadcrumb Navigation */}
        <nav aria-label="Breadcrumb" className="flex items-center text-sm text-gray-600 mb-8">
          <ol className="flex items-center">
            <li>
              <a href="/" className="hover:text-[#C9A14A] transition-colors">Home</a>
            </li>
            <li className="flex items-center mx-2">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </li>
            <li>
              <a href="/categories" className="hover:text-[#C9A14A] transition-colors">Categories</a>
            </li>
            {parentCategory && (
              <>
                <li className="flex items-center mx-2">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </li>
                <li>
                  <a href={`/categories/${parentCategory.slug}`} className="hover:text-[#C9A14A] transition-colors">
                    {parentCategory.name}
                  </a>
                </li>
              </>
            )}
            <li className="flex items-center mx-2">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </li>
            <li>
              <span className="text-gray-900 font-medium">{categoryData.name}</span>
            </li>
          </ol>
        </nav>

        {/* Page Header */}
        <div className="text-center mb-12">
          <div className="flex justify-center items-center mb-4">
            <span className="text-6xl mb-4">{categoryData.icon}</span>
          </div>
          <h1 className="text-4xl font-bold text-gray-900 mb-4 relative inline-block">
            <span className="relative z-10">{categoryData.name}</span>
            <span className="absolute bottom-0 left-0 w-full h-3 bg-[#C9A14A]/20 -z-10 transform -rotate-1"></span>
          </h1>
          {categoryData.description && (
            <p className="text-gray-600 max-w-2xl mx-auto">
              {categoryData.description}
            </p>
          )}
          <div className="mt-4 text-sm text-gray-500">
            {categoryStories.length} {categoryStories.length === 1 ? 'story' : 'stories'} • {recentCount} from the last 30 days
          </div>
        </div>

        <InterlineSponsorPlacement variant="compact" className="mb-10" />

        {/* Parent Category Link (if this is a subcategory) */}
        {parentCategory && (
          <div className="mb-8 text-center">
            <Link
              href={`/categories/${parentCategory.slug}`}
              className="inline-flex items-center gap-2 text-[#C9A14A] hover:underline"
            >
              <span className="text-xl">{parentCategory.icon}</span>
              <span>Back to {parentCategory.name}</span>
            </Link>
          </div>
        )}

        {/* Every story in this category, with working filters and pagination */}
        <CategoryStoriesClient stories={storyCards} categoryName={categoryData.name} />

        {/* Subcategories (if this is a parent category) */}
        {subcategories.length > 0 && (
          <div className="mb-12">
            <h2 className="text-2xl font-bold text-gray-900 mb-6 text-center">Subcategories</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {subcategories.map((subcat) => (
                <Link
                  key={subcat.slug}
                  href={`/categories/${subcat.slug}`}
                  className="bg-white rounded-lg shadow-sm p-4 hover:shadow-md transition-all duration-300 flex items-center gap-3 border border-gray-100"
                >
                  <span className="text-2xl">{subcat.icon}</span>
                  <div>
                    <h3 className="font-medium text-gray-900">{subcat.name}</h3>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Related Categories */}
        {relatedCategories.length > 0 && (
          <div className="mb-12">
            <h2 className="text-2xl font-bold text-gray-900 mb-6 text-center">Related Categories</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {relatedCategories.map((relCat) => (
                <Link
                  key={relCat.slug}
                  href={`/categories/${relCat.slug}`}
                  className="bg-white rounded-lg shadow-sm p-4 hover:shadow-md transition-all duration-300 flex items-center gap-3 border border-gray-100"
                >
                  <span className="text-2xl">{relCat.icon}</span>
                  <div>
                    <h3 className="font-medium text-gray-900">{relCat.name}</h3>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Navigation Links */}
        <div className="text-center space-y-4">
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href="/categories"
              className="inline-flex items-center px-6 py-3 bg-[#C9A14A] hover:bg-[#B89038] text-white font-medium rounded-lg transition-colors duration-200"
            >
              View All Categories
            </Link>
            <Link
              href="/archive"
              className="inline-flex items-center px-6 py-3 border border-gray-300 hover:bg-gray-50 text-gray-700 font-medium rounded-lg transition-colors duration-200"
            >
              Browse Full Archive
            </Link>
          </div>
          <p className="text-sm text-gray-500">
            
          </p>
        </div>
      </div>
    </div>
  );
}

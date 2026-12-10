import type { Story } from '../../types/Story';

/** The story shown in the homepage hero. Shared so the grid below can leave it out. */
export function getFeaturedStory(stories: Story[]): Story | null {
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const recentStories = stories.filter((story) => {
    const storyDate = new Date(story.publishedAt || '');
    return !Number.isNaN(storyDate.getTime()) && storyDate >= thirtyDaysAgo;
  });

  const sortedStories = [...stories].sort((a, b) => {
    const dateA = new Date(a.publishedAt || '').getTime();
    const dateB = new Date(b.publishedAt || '').getTime();
    return (Number.isNaN(dateB) ? 0 : dateB) - (Number.isNaN(dateA) ? 0 : dateA);
  });

  return recentStories.find((story) => story.featured) ||
    recentStories[0] ||
    sortedStories.find((story) => story.featured) ||
    sortedStories[0] ||
    null;
}

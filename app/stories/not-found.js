import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] px-4 text-center">
      <h1 className="text-4xl font-bold mb-4">Story Not Found</h1>
      <p className="text-lg text-gray-600 mb-6">
        We couldn&apos;t find the story you&apos;re looking for.
      </p>
      <div className="flex gap-4">
        <Link
          href="/stories"
          className="px-6 py-3 bg-[#19273A] text-white rounded-md hover:bg-[#2a3b52] transition-colors"
        >
          Browse All Stories
        </Link>
        <Link
          href="/categories"
          className="px-6 py-3 bg-[#C9A14A] text-white rounded-md hover:bg-[#B8923A] transition-colors"
        >
          Explore Categories
        </Link>
      </div>
    </div>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

interface ContentType {
  id: string;
  slug: string;
  name: string;
  description: string;
}

export default function ContentPage() {
  const [contentTypes, setContentTypes] = useState<ContentType[]>([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const token = localStorage.getItem('access_token');
    if (!token) {
      router.push('/');
      return;
    }

    fetch('/api/content-types', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => {
        setContentTypes(data.items || []);
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [router]);

  const handleLogout = () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    router.push('/');
  };

  return (
    <div className="flex min-h-screen">
      <aside className="sidebar">
        <div className="p-6 border-b border-gray-200">
          <h2 className="text-xl font-bold text-blue-600">CommerceCMS</h2>
        </div>
        <nav className="flex-1 p-4 space-y-1">
          <a href="/dashboard" className="flex items-center px-4 py-2 text-gray-600 hover:bg-gray-50 rounded-lg">
            <svg className="w-5 h-5 mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6z" />
            </svg>
            Dashboard
          </a>
          <a href="/dashboard/content" className="flex items-center px-4 py-2 text-gray-700 bg-blue-50 rounded-lg font-medium">
            <svg className="w-5 h-5 mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            Content
          </a>
          <a href="/dashboard/media" className="flex items-center px-4 py-2 text-gray-600 hover:bg-gray-50 rounded-lg">
            <svg className="w-5 h-5 mr-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
            Media
          </a>
        </nav>
        <div className="p-4 border-t border-gray-200">
          <button onClick={handleLogout} className="flex items-center px-4 py-2 text-gray-600 hover:bg-gray-50 rounded-lg w-full">
            Logout
          </button>
        </div>
      </aside>

      <main className="main-content flex-1">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Content</h1>
            <p className="text-gray-500 mt-1">Manage your content types and entries</p>
          </div>
          <a href="/dashboard/content/new" className="btn-primary w-auto px-6">
            New Content Type
          </a>
        </div>

        {loading ? (
          <div className="text-center py-12 text-gray-500">Loading...</div>
        ) : contentTypes.length === 0 ? (
          <div className="card text-center py-12">
            <p className="text-gray-500 mb-4">No content types yet</p>
            <a href="/dashboard/content/new" className="btn-primary w-auto px-6">
              Create your first content type
            </a>
          </div>
        ) : (
          <div className="grid gap-4">
            {contentTypes.map((ct) => (
              <a
                key={ct.id}
                href={`/dashboard/content/${ct.id}`}
                className="card hover:shadow-md transition-shadow block"
              >
                <h3 className="text-lg font-semibold text-gray-900">{ct.name}</h3>
                <p className="text-sm text-gray-500 mt-1">{ct.description}</p>
                <p className="text-xs text-gray-400 mt-2 font-mono">{ct.slug}</p>
              </a>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

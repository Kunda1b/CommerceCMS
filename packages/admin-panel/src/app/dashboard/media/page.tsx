'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

interface MediaItem {
  id: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  cdn_url?: string;
  created_at: string;
}

export default function MediaPage() {
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const token = localStorage.getItem('access_token');
    if (!token) {
      router.push('/');
      return;
    }

    fetch('/api/media?limit=50', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => setMedia(data.items || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [router]);

  const handleLogout = () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    router.push('/');
  };

  function formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  }

  function formatDate(dateStr: string): string {
    return new Date(dateStr).toLocaleDateString();
  }

  return (
    <div className="flex min-h-screen">
      <aside className="sidebar">
        <div className="p-6 border-b border-gray-200">
          <h2 className="text-xl font-bold text-blue-600">CommerceCMS</h2>
        </div>
        <nav className="flex-1 p-4 space-y-1">
          <a href="/dashboard" className="flex items-center px-4 py-2 text-gray-600 hover:bg-gray-50 rounded-lg">Dashboard</a>
          <a href="/dashboard/content" className="flex items-center px-4 py-2 text-gray-600 hover:bg-gray-50 rounded-lg">Content</a>
          <a href="/dashboard/media" className="flex items-center px-4 py-2 text-gray-700 bg-blue-50 rounded-lg font-medium">Media</a>
        </nav>
        <div className="p-4 border-t border-gray-200">
          <button onClick={handleLogout} className="flex items-center px-4 py-2 text-gray-600 hover:bg-gray-50 rounded-lg w-full">Logout</button>
        </div>
      </aside>

      <main className="main-content flex-1">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Media</h1>
            <p className="text-gray-500 mt-1">Manage your media assets</p>
          </div>
          <button className="btn-primary w-auto px-6" disabled>
            Upload Media
          </button>
        </div>

        {loading ? (
          <div className="text-center py-12 text-gray-500">Loading...</div>
        ) : media.length === 0 ? (
          <div className="card text-center py-12">
            <p className="text-gray-500">No media assets yet</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
            {media.map((item) => (
              <div key={item.id} className="card p-3">
                <div className="aspect-square bg-gray-100 rounded-lg mb-2 flex items-center justify-center text-gray-400">
                  {item.mime_type.startsWith('image/') ? (
                    <img
                      src={item.cdn_url || ''}
                      alt={item.original_name}
                      className="w-full h-full object-cover rounded-lg"
                      loading="lazy"
                    />
                  ) : (
                    <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                    </svg>
                  )}
                </div>
                <p className="text-sm font-medium text-gray-800 truncate">{item.original_name}</p>
                <p className="text-xs text-gray-500">{formatBytes(item.size_bytes)}</p>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

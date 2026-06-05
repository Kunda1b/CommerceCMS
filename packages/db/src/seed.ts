import { pool } from './client.js';

async function seed() {
  console.log('Seeding database...\n');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Create demo tenant
    const tenant = await client.query(
      `INSERT INTO tenants (slug, name, plan, settings)
       VALUES ('demo', 'Demo Company', 'growth', '{"theme": "light"}')
       ON CONFLICT (slug) DO UPDATE SET name = 'Demo Company'
       RETURNING id`,
    );
    const tenantId = tenant.rows[0]!.id as string;
    console.log(`Tenant: ${tenantId}`);

    // Create admin user
    const bcrypt = await import('bcrypt');
    const passwordHash = await bcrypt.hash('admin123', 12);

    const user = await client.query(
      `INSERT INTO users (email, password_hash, name, is_superadmin)
       VALUES ('admin@demo.com', $1, 'Admin User', TRUE)
       ON CONFLICT (email) DO UPDATE SET name = 'Admin User'
       RETURNING id`,
      [passwordHash],
    );
    const userId = user.rows[0]!.id as string;
    console.log(`Admin user: ${userId} (admin@demo.com / admin123)`);

    // Get admin role
    const adminRole = await client.query(
      "SELECT id FROM roles WHERE name = 'admin' AND is_system = TRUE LIMIT 1",
    );
    const adminRoleId = adminRole.rows[0]!.id as string;

    // Add user to tenant
    await client.query(
      `INSERT INTO tenant_users (tenant_id, user_id, role_id, status, joined_at)
       VALUES ($1, $2, $3, 'active', NOW())
       ON CONFLICT DO NOTHING`,
      [tenantId, userId, adminRoleId],
    );
    console.log('User added to tenant\n');

    // Create content types
    const blogPost = await client.query(
      `INSERT INTO content_types (tenant_id, slug, name, description, schema)
       VALUES ($1, 'blog_post', 'Blog Post', 'A blog post content type', $2)
       ON CONFLICT (tenant_id, slug) DO UPDATE SET name = 'Blog Post'
       RETURNING id`,
      [tenantId, JSON.stringify([
        { name: 'title', type: 'text', required: true, searchable: true },
        { name: 'slug', type: 'slug', required: true },
        { name: 'body', type: 'rich_text', required: true, searchable: true },
        { name: 'excerpt', type: 'text', required: false, searchable: true },
        { name: 'featured_image', type: 'media', required: false },
        { name: 'tags', type: 'text', required: false, searchable: true },
        { name: 'author', type: 'text', required: false },
        { name: 'published_date', type: 'date', required: false },
      ])],
    );
    console.log(`Content type: Blog Post (${blogPost.rows[0]!.id})`);

    const product = await client.query(
      `INSERT INTO content_types (tenant_id, slug, name, description, schema)
       VALUES ($1, 'product', 'Product', 'A product content type', $2)
       ON CONFLICT (tenant_id, slug) DO UPDATE SET name = 'Product'
       RETURNING id`,
      [tenantId, JSON.stringify([
        { name: 'title', type: 'text', required: true, searchable: true },
        { name: 'slug', type: 'slug', required: true },
        { name: 'description', type: 'rich_text', required: true, searchable: true },
        { name: 'price', type: 'number', required: true, searchable: false },
        { name: 'images', type: 'media', required: false, multiple: true },
        { name: 'category', type: 'text', required: true, searchable: true },
        { name: 'brand', type: 'text', required: false, searchable: true },
        { name: 'in_stock', type: 'boolean', required: false, default_value: true },
        { name: 'rating', type: 'number', required: false },
      ])],
    );
    console.log(`Content type: Product (${product.rows[0]!.id})`);

    const page = await client.query(
      `INSERT INTO content_types (tenant_id, slug, name, description, schema)
       VALUES ($1, 'page', 'Page', 'A page content type', $2)
       ON CONFLICT (tenant_id, slug) DO UPDATE SET name = 'Page'
       RETURNING id`,
      [tenantId, JSON.stringify([
        { name: 'title', type: 'text', required: true, searchable: true },
        { name: 'slug', type: 'slug', required: true },
        { name: 'body', type: 'rich_text', required: true, searchable: true },
        { name: 'meta_description', type: 'text', required: false },
      ])],
    );
    console.log(`Content type: Page (${page.rows[0]!.id})`);

    // Create sample content entries
    await client.query(
      `INSERT INTO content_entries (tenant_id, content_type_id, locale, slug, title, fields, status, created_by, updated_by)
       VALUES
         ($1, $2, 'en', 'welcome-to-commercecms', 'Welcome to CommerceCMS',
          $3, 'published', $4, $4),
         ($1, $2, 'en', 'getting-started-with-content', 'Getting Started with Content Management',
          $4, 'draft', $4, $4)`,
      [
        tenantId, blogPost.rows[0]!.id,
        JSON.stringify({ body: '<p>Welcome to CommerceCMS — your headless CMS, media CDN, and hosted search platform.</p>', excerpt: 'Welcome post', tags: ['cms', 'welcome'], author: 'Admin', published_date: '2026-06-05' }),
        JSON.stringify({ body: '<p>Learn how to create and manage content in CommerceCMS.</p>', excerpt: 'Getting started guide', tags: ['guide', 'content'], author: 'Admin' }),
        userId,
      ],
    );
    console.log('Sample entries created\n');

    // Create search index
    await client.query(
      `INSERT INTO search_indexes (tenant_id, name, source_type, source_config, settings)
       VALUES ($1, 'products', 'content_type', $2, $3)
       ON CONFLICT DO NOTHING`,
      [tenantId, JSON.stringify({ content_type: 'product' }), JSON.stringify({
        searchableAttributes: ['title', 'description', 'brand', 'category'],
        filterableAttributes: ['price', 'category', 'brand', 'in_stock', 'rating'],
        sortableAttributes: ['price', 'created_at', 'rating'],
      })],
    );
    console.log('Search index created');

    // Set up tenant billing
    await client.query(
      `INSERT INTO tenant_billing (tenant_id, plan, status, current_period_start, current_period_end)
       VALUES ($1, 'growth', 'active', NOW(), NOW() + INTERVAL '30 days')
       ON CONFLICT DO NOTHING`,
      [tenantId],
    );
    console.log('Billing record created\n');

    await client.query('COMMIT');
    console.log('Seed completed successfully!');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Seed failed:', error);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});

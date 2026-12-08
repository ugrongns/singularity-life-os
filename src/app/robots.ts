import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: ['/welcome'],
      disallow: [
        '/api/',
        '/auth/',
        '/analytics',
        '/boost',
        '/budget',
        '/calendar',
        '/habits',
        '/health',
        '/library',
        '/notes',
        '/okr',
        '/settings',
        '/shopping',
        '/tasks',
        '/vault',
        '/vehicles',
        '/wellness',
      ],
    },
  };
}

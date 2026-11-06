import { loadInstagramGallery } from "../../lib/instagram";

export async function GET() {
  const gallery = await loadInstagramGallery();
  return Response.json({
    source: gallery.source,
    reason: gallery.reason ?? null,
    posts: gallery.posts.map((post) => ({
      id: post.id,
      permalink: post.permalink,
      imageUrl: post.imageUrl,
      alt: post.alt,
      mediaType: post.mediaType,
    })),
  });
}

import { documents } from '../lib/documents.mjs';
export const prerender = true;
export async function GET() {
  const index = documents.filter(doc => !doc.legacy).map(doc => {
    const html = doc.raw.replace(/^---[\s\S]*?---/, '').replace(/```[\s\S]*?```/g, ' ');
    const text = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    return { lang: doc.lang, href: doc.href, title: doc.title, description: doc.description, legacy: false, text };
  });
  return new Response(JSON.stringify(index), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}

-- SEO landing pages: written content (owner request 2026-12-19). A buying guide in a simple markup
-- ("## heading", "- item", paragraphs; lib/seo/content.ts) and questions with answers, both
-- written by the admin and rendered under the page's products as H2 sections. Nullable: a page
-- without them shows only what is built from its data.

alter table public.seo_pages
  add column if not exists guide_he text,
  add column if not exists faq_he text;

alter table public.seo_pages drop constraint if exists seo_pages_guide_length;
alter table public.seo_pages
  add constraint seo_pages_guide_length check (guide_he is null or char_length(guide_he) <= 6000);
alter table public.seo_pages drop constraint if exists seo_pages_faq_length;
alter table public.seo_pages
  add constraint seo_pages_faq_length check (faq_he is null or char_length(faq_he) <= 5000);

-- Public pages read through anon with column privileges (20260929010000_seo_snapshots.sql).
grant select (guide_he, faq_he) on public.seo_pages to anon, authenticated;

alter table public.article_media
  add column credit_text text not null default ''
  constraint article_media_credit_text_length check (char_length(credit_text) <= 200);

import type { ReactNode } from "react";
import { normalizeArticleImageCredit, type ArticleImageCredit } from "@/lib/articles/image-credit";

export function ArticleImageFrame({ children, credit }: { children: ReactNode; credit?: ArticleImageCredit }) {
  const { text, placement } = normalizeArticleImageCredit(credit);
  if (!text) return <>{children}</>;
  return (
    <div data-article-image-frame="">
      {children}
      <span data-article-image-credit={placement}>{text}</span>
    </div>
  );
}

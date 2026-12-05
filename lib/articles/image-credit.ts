import type { DOMOutputSpec } from "@tiptap/pm/model";

export type ArticleImageCredit = { text: string; placement: "below" | "overlay" };

export const articleImageCreditMaxLength = 200;
export const emptyArticleImageCredit: ArticleImageCredit = { text: "", placement: "below" };

export function normalizeArticleImageCredit(value: unknown): ArticleImageCredit {
  if (!value || typeof value !== "object" || !("text" in value) || typeof value.text !== "string") {
    return emptyArticleImageCredit;
  }
  return {
    text: value.text.trim().slice(0, articleImageCreditMaxLength),
    placement: "placement" in value && value.placement === "overlay" ? "overlay" : "below",
  };
}

export function withArticleCoverCredit(content: Record<string, unknown>, value: unknown) {
  const doc = { ...content };
  const credit = normalizeArticleImageCredit(value);
  if (credit.text) doc.coverImageCredit = credit;
  else delete doc.coverImageCredit;
  return doc;
}

export function readArticleImageCredit(element: HTMLElement) {
  const credit = element.querySelector("[data-article-image-credit]");
  if (!credit) return null;
  return normalizeArticleImageCredit({
    text: credit.textContent,
    placement: credit.getAttribute("data-article-image-credit"),
  });
}

export function renderArticleImageFrame(image: DOMOutputSpec, value: unknown): DOMOutputSpec {
  const credit = normalizeArticleImageCredit(value);
  if (!credit.text) return image;
  return ["div", { "data-article-image-frame": "" }, image,
    ["span", { "data-article-image-credit": credit.placement }, credit.text]];
}

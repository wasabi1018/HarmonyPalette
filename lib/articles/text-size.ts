import { Mark } from "@tiptap/react";

export const articleTextSizes = ["large", "note"] as const;

export const ArticleTextSize = Mark.create({
  name: "articleTextSize",
  addAttributes() {
    return {
      size: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-article-text-size"),
        renderHTML: ({ size }) => articleTextSizes.some((value) => value === size)
          ? { "data-article-text-size": size }
          : {},
      },
    };
  },
  parseHTML() {
    return articleTextSizes.map((size) => ({ tag: `span[data-article-text-size="${size}"]` }));
  },
  renderHTML({ HTMLAttributes }) { return ["span", HTMLAttributes, 0]; },
});

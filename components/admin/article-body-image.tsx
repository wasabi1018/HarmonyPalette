"use client";

import { Image } from "@tiptap/extension-image";
import { mergeAttributes, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from "@tiptap/react";
import { ArticleImageCreditFields } from "@/components/admin/article-image-credit-fields";
import { ArticleImageFrame } from "@/components/article-image-frame";
import { emptyArticleImageCredit, readArticleImageCredit, renderArticleImageFrame } from "@/lib/articles/image-credit";

function BodyImageView({ node, updateAttributes }: NodeViewProps) {
  const { src, alt, title, width, height, credit = null } = node.attrs;
  return (
    <NodeViewWrapper as="figure" data-article-standalone-image="" contentEditable={false}>
      <ArticleImageFrame credit={credit ?? undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt ?? ""} title={title ?? undefined} width={width ?? undefined} height={height ?? undefined} className="article-body-image" />
      </ArticleImageFrame>
      <details className="mt-1 rounded-lg bg-pink/[0.03] px-2 py-1 text-[10px] text-ink/60">
        <summary className="min-h-9 cursor-pointer py-2 font-bold">画像のクレジット</summary>
        <ArticleImageCreditFields value={credit ?? emptyArticleImageCredit} onChange={(value) => updateAttributes({ credit: value })} />
      </details>
    </NodeViewWrapper>
  );
}

export const ArticleBodyImage = Image.extend({
  addAttributes() {
    return { ...this.parent?.(), credit: { default: null, rendered: false } };
  },
  parseHTML() {
    return [
      {
        tag: "figure[data-article-standalone-image]",
        getAttrs: (element) => {
          const image = element.querySelector("img");
          const src = image?.getAttribute("src");
          if (!image || !src || (!this.options.allowBase64 && src.startsWith("data:"))) return false;
          return {
            src,
            alt: image.getAttribute("alt"),
            title: image.getAttribute("title"),
            width: image.getAttribute("width"),
            height: image.getAttribute("height"),
            credit: readArticleImageCredit(element),
          };
        },
      },
      ...(this.parent?.() ?? []),
    ];
  },
  renderHTML({ node, HTMLAttributes }) {
    const image = this.parent?.({ node, HTMLAttributes }) ?? ["img", mergeAttributes(this.options.HTMLAttributes, HTMLAttributes)];
    if (!node.attrs.credit?.text?.trim()) return image;
    return ["figure", { "data-article-standalone-image": "" }, renderArticleImageFrame(image, node.attrs.credit)];
  },
  addNodeView() { return ReactNodeViewRenderer(BodyImageView); },
});

import Markdown from "react-markdown";

/** Provider text stays text/Markdown: never execute HTML or load remote images. */
export function AnswerMarkdown({ children }: { children: string }) {
  return (
    <div className="prose prose-sm max-w-none break-words text-foreground dark:prose-invert prose-headings:mb-2 prose-headings:mt-4 prose-headings:font-semibold prose-p:my-3 prose-p:leading-7 prose-a:text-primary prose-a:underline prose-strong:text-inherit prose-ul:my-3 prose-ul:list-disc prose-ol:my-3 prose-ol:list-decimal prose-li:my-1 prose-pre:overflow-x-auto">
      <Markdown
        skipHtml
        disallowedElements={["img"]}
        components={{
          a: ({ children, href }) => href
            ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
            : <span>{children}</span>,
        }}
      >
        {children}
      </Markdown>
    </div>
  );
}

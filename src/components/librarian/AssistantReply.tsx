import { memo } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

// Assistant output is untrusted. Keep the default URL filter, disable raw HTML
// and never load images or embeds referenced by a model response.
export const AssistantReply = memo(function AssistantReply({ text }: { text: string }) {
  return (
    <div className="librarian-markdown">
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        components={{
          img: ({ alt }) => <span>{alt}</span>,
          a: ({ href, children }) => href
            ? <a href={href} target="_blank" rel="noopener noreferrer">{children}</a>
            : <span>{children}</span>,
        }}
      >{text}</Markdown>
    </div>
  );
});

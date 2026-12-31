'use client';
import { useRef, type RefObject } from 'react';
import { useFlip } from '@/components/motion';

import { Highlight, type Language, type PrismTheme } from 'prism-react-renderer';
import { HighlightedText } from '@/components/highlighted-text';

// The same colours as the JSON editor. They follow light and dark on their own.
const theme: PrismTheme = {
  plain: { color: 'var(--foreground)' },
  styles: [
    { types: ['comment', 'prolog', 'cdata'], style: { color: 'var(--muted-foreground)' } },
    { types: ['property', 'tag', 'attr-name', 'function', 'class-name', 'selector'], style: { color: 'var(--chart-1)' } },
    { types: ['string', 'attr-value', 'char', 'inserted'], style: { color: 'var(--chart-4)' } },
    { types: ['number', 'regex', 'variable', 'deleted'], style: { color: 'var(--chart-3)' } },
    { types: ['keyword', 'boolean', 'constant', 'builtin', 'atrule'], style: { color: 'var(--chart-5)' } },
  ],
};

interface CodeHighlightProps {
  paneRef?: RefObject<HTMLPreElement | null>;
  moveWords?: string;
  code: string;
  language: Language;
  searchQuery?: string;
  showLineNumbers?: boolean;
  wrapLongLines?: boolean;
  className?: string;
}

export function CodeHighlight({
  paneRef,
  moveWords,
  code,
  language,
  searchQuery = '',
  showLineNumbers = true,
  wrapLongLines = false,
  className = '',
}: CodeHighlightProps) {
  const pane = useRef<HTMLPreElement>(null);
  useFlip(pane, moveWords);

  return (
    <Highlight theme={theme} code={code} language={language}>
      {({ className: prismClassName, style, tokens, getLineProps, getTokenProps }) => {
        const moves = moveWords && code.length <= 8000 && tokens.flat().length <= 150 &&
          (code.match(/[\w$]+|[^\w$\s]+/g)?.length ?? 0) <= 150;
        const seen = new Map<string, number>();
        function wordId(word: string) {
          const occurrence = seen.get(word) ?? 0;
          seen.set(word, occurrence + 1);
          return word + ':' + occurrence;
        }
        return <pre
          ref={moveWords ? pane : paneRef}
          className={`${prismClassName} overflow-auto font-mono text-[13px] leading-7 ${className}`}
          style={{ ...style, backgroundColor: 'transparent' }}
        >
          {tokens.map((line, lineIndex) => {
            const lineProps = getLineProps({ line });
            return (
              <div
                key={lineIndex}
                {...lineProps}
                className={`${lineProps.className ?? ''} flex ${wrapLongLines ? 'min-w-0' : 'min-w-max'}`}
              >
                {showLineNumbers && (
                  <span className="mr-4 w-8 shrink-0 select-none text-right text-muted-foreground/45">
                    {lineIndex + 1}
                  </span>
                )}
                <span className={wrapLongLines ? 'min-w-0 whitespace-pre-wrap break-words' : 'whitespace-pre'}>
                  {line.map((token, tokenIndex) => {
                    const tokenProps = getTokenProps({ token });
                    return (
                      <span key={tokenIndex} {...tokenProps}>
                        {moves && token.content.trim() ? token.content.split(/([\w$]+)/).map((part, i) =>
                          !part.trim() ? part : <span key={i} className="inline-block" data-flip={
                            /^[\w$]+$/.test(part) ? wordId(part) : `${moveWords}-${lineIndex}-${tokenIndex}-${i}`
                          }>{part}</span>
                        ) : <HighlightedText text={token.content} query={searchQuery} />}
                      </span>
                    );
                  })}
                </span>
              </div>
            );
          })}
        </pre>;
      }}
    </Highlight>
  );
}
